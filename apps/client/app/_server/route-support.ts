import {
  AnonymousAttemptApplicationError,
  ApplicationRateLimitError,
  GuestSessionError,
  IdentityClaimApplicationError,
  UserArchiveApplicationError,
  type AttemptPrincipal,
} from '@answer-mystery/application';
import type { AuthPrincipal } from '@answer-mystery/auth';
import { CloudIdentityRepositoryError } from '@answer-mystery/domain/cloud-identity';
import { NextResponse, type NextRequest } from 'next/server';
import {
  cookieSecurityOptions,
  GUEST_SESSION_COOKIE,
  HttpBoundaryError,
  MOCK_AUTH_SESSION_COOKIE,
} from './http';
import type { ServerRuntime } from './runtime';

export function jsonNoStore(body: unknown, init?: ResponseInit): NextResponse {
  const response = NextResponse.json(body, init);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export function setProtectedCookie(
  response: NextResponse,
  request: NextRequest,
  runtime: ServerRuntime,
  name: string,
  value: string,
  maxAge: number,
): void {
  response.cookies.set(name, value, {
    ...cookieSecurityOptions(runtime.config.environment, request.nextUrl.hostname),
    maxAge,
  });
}

export function clearGuestCookie(
  response: NextResponse,
  request: NextRequest,
  runtime: ServerRuntime,
): void {
  response.cookies.set(GUEST_SESSION_COOKIE, '', {
    ...cookieSecurityOptions(runtime.config.environment, request.nextUrl.hostname),
    expires: new Date(0),
  });
}

export function clearMockAuthCookie(
  response: NextResponse,
  request: NextRequest,
  runtime: ServerRuntime,
): void {
  response.cookies.set(MOCK_AUTH_SESSION_COOKIE, '', {
    ...cookieSecurityOptions(runtime.config.environment, request.nextUrl.hostname),
    expires: new Date(0),
  });
}

export function routeErrorResponse(error: unknown): NextResponse {
  if (error instanceof HttpBoundaryError) {
    return jsonNoStore({ error: error.code }, { status: error.status });
  }
  if (error instanceof ApplicationRateLimitError) {
    return jsonNoStore({ error: 'rate_limited', retryable: true }, { status: 429 });
  }
  if (error instanceof GuestSessionError) {
    if (error.code === 'GUEST_SESSION_REPOSITORY_FAILURE') {
      return jsonNoStore({ error: 'persistence_unavailable', retryable: true }, { status: 503 });
    }
    return jsonNoStore({ error: 'guest_session_unavailable' }, { status: 401 });
  }
  if (error instanceof AnonymousAttemptApplicationError) {
    if (
      error.code === 'INVALID_QUESTION' ||
      error.code === 'INVALID_OPTION' ||
      error.code === 'PUBLISHED_VERSION_UNRESOLVABLE'
    ) {
      return jsonNoStore({ error: 'invalid_attempt_input' }, { status: 400 });
    }
    if (error.code === 'INCOMPLETE_ANSWERS' || error.code === 'ATTEMPT_NOT_IN_PROGRESS') {
      return jsonNoStore({ error: 'attempt_state_conflict' }, { status: 409 });
    }
    if (error.code === 'ATTEMPT_NOT_FOUND' || error.code === 'ATTEMPT_OWNERSHIP_MISMATCH') {
      return jsonNoStore({ error: 'attempt_unavailable' }, { status: 404 });
    }
    if (
      error.code === 'ANONYMOUS_IDENTITY_NOT_FOUND' ||
      error.code === 'ANONYMOUS_IDENTITY_INACTIVE' ||
      error.code === 'USER_NOT_FOUND' ||
      error.code === 'USER_INACTIVE'
    ) {
      return jsonNoStore({ error: 'identity_unavailable' }, { status: 401 });
    }
    if (error.code === 'PERSISTENCE_RETRYABLE' || error.code === 'PERSISTENCE_UNAVAILABLE') {
      return jsonNoStore({ error: 'persistence_unavailable', retryable: true }, { status: 503 });
    }
  }
  if (error instanceof UserArchiveApplicationError) {
    if (error.code === 'AUTH_REQUIRED') {
      return jsonNoStore({ error: 'authentication_required' }, { status: 401 });
    }
    return jsonNoStore(
      { error: 'archive_unavailable', retryable: error.retryable },
      { status: 503 },
    );
  }
  if (error instanceof CloudIdentityRepositoryError) {
    return jsonNoStore({ error: 'persistence_unavailable', retryable: true }, { status: 503 });
  }
  if (error instanceof IdentityClaimApplicationError) {
    if (error.code === 'AUTH_REQUIRED') {
      return jsonNoStore({ error: 'authentication_required' }, { status: 401 });
    }
    if (error.code === 'IDEMPOTENCY_KEY_INVALID') {
      return jsonNoStore({ error: 'invalid_claim_request' }, { status: 400 });
    }
    if (error.code === 'IDEMPOTENCY_KEY_REUSED' || error.code === 'CLAIM_CONFLICT') {
      return jsonNoStore({ error: 'claim_unavailable' }, { status: 409 });
    }
    if (error.code === 'GUEST_CREDENTIAL_INVALID') {
      return jsonNoStore({ error: 'guest_session_unavailable' }, { status: 401 });
    }
    return jsonNoStore({ error: 'claim_retryable', retryable: true }, { status: 503 });
  }
  return jsonNoStore({ error: 'server_error' }, { status: 500 });
}

export interface ResolvedAttemptAuthority {
  readonly principal: AttemptPrincipal;
  readonly owner: { readonly kind: 'guest' | 'user'; readonly id: string };
  readonly rateSubject: string;
}

export async function resolveAttemptAuthority(
  request: NextRequest,
  runtime: ServerRuntime,
): Promise<ResolvedAttemptAuthority> {
  const auth = await resolveMockPrincipal(request, runtime);
  if (auth) {
    return {
      principal: { kind: 'user', userId: auth.userId },
      owner: { kind: 'user', id: auth.userId },
      rateSubject: `user:${auth.userId}`,
    };
  }
  const guest = await runtime.guestSessions.resolve(
    request.cookies.get(GUEST_SESSION_COOKIE)?.value,
  );
  return {
    principal: {
      kind: 'anonymous',
      anonymousIdentityId: guest.anonymousIdentity.id,
    },
    owner: { kind: 'guest', id: guest.anonymousIdentity.id },
    rateSubject: `guest:${guest.credential.id}`,
  };
}

export async function resolveMockPrincipal(
  request: NextRequest,
  runtime: ServerRuntime,
): Promise<AuthPrincipal | null> {
  if (!runtime.mockAuth) return null;
  return runtime.mockAuth.resolve(request.cookies.get(MOCK_AUTH_SESSION_COOKIE)?.value);
}
