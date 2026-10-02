import {
  AccountLifecycleApplicationError,
  AnonymousAttemptApplicationError,
  ApplicationRateLimitError,
  GuestSessionError,
  IdentityClaimApplicationError,
  UserDataExportApplicationError,
  UserArchiveApplicationError,
  type AttemptPrincipal,
} from '@answer-mystery/application';
import type { AuthPrincipal } from '@answer-mystery/auth';
import { GROWTH_ERROR_CODES, type GrowthApplicationError } from '@answer-mystery/domain/growth';
import { CloudIdentityRepositoryError } from '@answer-mystery/domain/cloud-identity';
import { NextResponse, type NextRequest } from 'next/server';
import {
  cookieSecurityOptions,
  GUEST_SESSION_COOKIE,
  HttpBoundaryError,
  MOCK_AUTH_SESSION_COOKIE,
  WEB_AUTH_SESSION_COOKIE,
} from './http';
import type { ServerRuntime } from './runtime';
import { WeChatIdentityError } from './wechat-identity';

export function jsonNoStore(body: unknown, init?: ResponseInit): NextResponse {
  const response = NextResponse.json(body, init);
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

/**
 * Next.js dev-mode webpack compiles each page/route bundle with its own
 * instantiation of shared workspace packages (@answer-mystery/*), so an error
 * thrown by the global runtime singleton may be a different class identity
 * than the one imported by this bundle. `instanceof` therefore fails and the
 * HTTP contract must be derived from the STABLE application-error identity:
 * an Error-like object whose exact stable `name` AND a `code` from the
 * legitimate code set for that class. A bare `name` alone is never enough —
 * unknown/plain objects must stay fail-safe (server_error 500).
 *
 * The code sets below mirror the unions declared in packages/application and
 * packages/domain/cloud-identity; the cross-bundle unit tests pin them to the
 * real classes.
 */
const GUEST_SESSION_ERROR_CODES: ReadonlySet<string> = new Set([
  'GUEST_TOKEN_MISSING',
  'GUEST_TOKEN_MALFORMED',
  'GUEST_TOKEN_UNKNOWN',
  'GUEST_TOKEN_EXPIRED',
  'GUEST_TOKEN_REVOKED',
  'ANONYMOUS_IDENTITY_INACTIVE',
  'GUEST_SESSION_REPOSITORY_FAILURE',
]);

const APPLICATION_RATE_LIMIT_ERROR_CODES: ReadonlySet<string> = new Set([
  'RATE_LIMITED',
  'RATE_LIMIT_STORE_UNAVAILABLE',
]);

const ANONYMOUS_ATTEMPT_ERROR_CODES: ReadonlySet<string> = new Set([
  'ANONYMOUS_IDENTITY_NOT_FOUND',
  'ANONYMOUS_IDENTITY_INACTIVE',
  'USER_NOT_FOUND',
  'USER_INACTIVE',
  'ATTEMPT_NOT_FOUND',
  'ATTEMPT_OWNERSHIP_MISMATCH',
  'ATTEMPT_NOT_IN_PROGRESS',
  'INVALID_QUESTION',
  'INVALID_OPTION',
  'INCOMPLETE_ANSWERS',
  'TEST_NOT_AVAILABLE',
  'PUBLISHED_VERSION_UNRESOLVABLE',
  'INVALID_ENGINE_RESULT',
  'PERSISTENCE_RETRYABLE',
  'PERSISTENCE_UNAVAILABLE',
  'REPOSITORY_INVARIANT_FAILURE',
]);

const USER_ARCHIVE_ERROR_CODES: ReadonlySet<string> = new Set([
  'AUTH_REQUIRED',
  'ARCHIVE_INVARIANT_FAILURE',
  'PERSISTENCE_UNAVAILABLE',
]);

const CLOUD_IDENTITY_REPOSITORY_ERROR_CODES: ReadonlySet<string> = new Set([
  'PERSISTENCE_UNAVAILABLE',
  'TRANSACTION_RETRYABLE',
]);

const IDENTITY_CLAIM_ERROR_CODES: ReadonlySet<string> = new Set([
  'AUTH_REQUIRED',
  'GUEST_CREDENTIAL_INVALID',
  'IDEMPOTENCY_KEY_INVALID',
  'IDEMPOTENCY_KEY_REUSED',
  'CLAIM_CONFLICT',
  'TRANSIENT_FAILURE',
]);

const ACCOUNT_LIFECYCLE_ERROR_CODES: ReadonlySet<string> = new Set([
  'AUTH_REQUIRED',
  'IDEMPOTENCY_KEY_INVALID',
  'IDEMPOTENCY_KEY_REUSED',
  'UNLINK_REQUIRES_ACCOUNT_DELETION',
  'TRANSIENT_FAILURE',
]);

const USER_DATA_EXPORT_ERROR_CODES: ReadonlySet<string> = new Set([
  'AUTH_REQUIRED',
  'ACCOUNT_UNAVAILABLE',
  'PAYLOAD_LIMIT_EXCEEDED',
  'PERSISTENCE_UNAVAILABLE',
]);

const WECHAT_IDENTITY_ERROR_CODES: ReadonlySet<string> = new Set([
  'NOT_CONFIGURED',
  'INVALID_CODE',
  'EXCHANGE_TIMEOUT',
  'UPSTREAM_UNAVAILABLE',
  'UPSTREAM_REJECTED',
  'INVALID_RESPONSE',
  'MISSING_OPENID',
  'IDENTITY_UNAVAILABLE',
  'PERSISTENCE_UNAVAILABLE',
]);

interface CrossBundleErrorLike {
  readonly name: string;
  readonly message: string;
  readonly code?: unknown;
  readonly retryable?: unknown;
}

/** A credible cross-bundle shape is still a real Error with string name/message. */
function isErrorLike(error: unknown): error is CrossBundleErrorLike {
  return (
    error instanceof Error &&
    typeof (error as { readonly name?: unknown }).name === 'string' &&
    typeof (error as { readonly message?: unknown }).message === 'string'
  );
}

/**
 * Cross-bundle discriminant: Error-like + exact stable name + a code string
 * from the legitimate code set for that exact class. Anything else is unknown.
 */
function isCrossBundleErrorWithCode(
  error: unknown,
  stableName: string,
  validCodes: ReadonlySet<string>,
): error is CrossBundleErrorLike & { readonly code: string } {
  if (!isErrorLike(error) || error.name !== stableName) return false;
  const code = error.code;
  return typeof code === 'string' && validCodes.has(code);
}

/**
 * Like {@link isCrossBundleErrorWithCode} but additionally requires the
 * `retryable` stable field to be a real boolean (it is consumed in the
 * archive-unavailable response body).
 */
function isCrossBundleErrorWithBooleanRetryable(
  error: unknown,
  stableName: string,
  validCodes: ReadonlySet<string>,
): error is CrossBundleErrorLike & { readonly code: string; readonly retryable: boolean } {
  if (!isCrossBundleErrorWithCode(error, stableName, validCodes)) return false;
  return typeof error.retryable === 'boolean';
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

export function clearWebAuthCookie(
  response: NextResponse,
  request: NextRequest,
  runtime: ServerRuntime,
): void {
  response.cookies.set(WEB_AUTH_SESSION_COOKIE, '', {
    ...cookieSecurityOptions(runtime.config.environment, request.nextUrl.hostname),
    expires: new Date(0),
  });
}

/**
 * The workspace error classes may arrive as a different module identity in
 * Next.js dev bundles, so `instanceof` alone is not enough. Every predicate
 * below uses the hardened cross-bundle discriminant (real Error + exact stable
 * name + legitimate code), never a bare name.
 */
function isApplicationRateLimitError(error: unknown): error is ApplicationRateLimitError {
  return isCrossBundleErrorWithCode(
    error,
    'ApplicationRateLimitError',
    APPLICATION_RATE_LIMIT_ERROR_CODES,
  );
}

export function isGuestSessionError(error: unknown): error is GuestSessionError {
  return isCrossBundleErrorWithCode(error, 'GuestSessionError', GUEST_SESSION_ERROR_CODES);
}

function isAnonymousAttemptApplicationError(
  error: unknown,
): error is AnonymousAttemptApplicationError {
  return isCrossBundleErrorWithCode(
    error,
    'AnonymousAttemptApplicationError',
    ANONYMOUS_ATTEMPT_ERROR_CODES,
  );
}

function isUserArchiveApplicationError(error: unknown): error is UserArchiveApplicationError {
  return isCrossBundleErrorWithBooleanRetryable(
    error,
    'UserArchiveApplicationError',
    USER_ARCHIVE_ERROR_CODES,
  );
}

function isCloudIdentityRepositoryError(error: unknown): error is CloudIdentityRepositoryError {
  return isCrossBundleErrorWithBooleanRetryable(
    error,
    'CloudIdentityRepositoryError',
    CLOUD_IDENTITY_REPOSITORY_ERROR_CODES,
  );
}

function isIdentityClaimApplicationError(error: unknown): error is IdentityClaimApplicationError {
  return isCrossBundleErrorWithBooleanRetryable(
    error,
    'IdentityClaimApplicationError',
    IDENTITY_CLAIM_ERROR_CODES,
  );
}

function isAccountLifecycleApplicationError(
  error: unknown,
): error is AccountLifecycleApplicationError {
  return isCrossBundleErrorWithBooleanRetryable(
    error,
    'AccountLifecycleApplicationError',
    ACCOUNT_LIFECYCLE_ERROR_CODES,
  );
}

function isUserDataExportApplicationError(error: unknown): error is UserDataExportApplicationError {
  return isCrossBundleErrorWithBooleanRetryable(
    error,
    'UserDataExportApplicationError',
    USER_DATA_EXPORT_ERROR_CODES,
  );
}

function isWeChatIdentityError(error: unknown): error is WeChatIdentityError {
  return isCrossBundleErrorWithBooleanRetryable(
    error,
    'WeChatIdentityError',
    WECHAT_IDENTITY_ERROR_CODES,
  );
}

export function routeErrorResponse(error: unknown): NextResponse {
  if (isCrossBundleErrorWithCode(error, 'GrowthApplicationError', new Set(GROWTH_ERROR_CODES))) {
    const code = (error as GrowthApplicationError).code;
    const status =
      code === 'AUTH_REQUIRED'
        ? 401
        : ['FORBIDDEN', 'ENTITLEMENT_REQUIRED'].includes(code)
          ? 403
          : code === 'NOT_FOUND'
            ? 404
            : code === 'RATE_LIMITED'
              ? 429
              : ['PROVIDER_UNAVAILABLE', 'PERSISTENCE_UNAVAILABLE'].includes(code)
                ? 503
                : code === 'INVARIANT_FAILURE'
                  ? 500
                  : ['VALIDATION', 'PAYMENT_INVALID'].includes(code)
                    ? 400
                    : 409;
    const response = jsonNoStore(
      {
        error: code === 'AUTH_REQUIRED' ? 'authentication_required' : code.toLowerCase(),
        retryable: status === 503 || status === 429,
      },
      { status },
    );
    response.headers.set('Cache-Control', 'private, no-store, max-age=0');
    return response;
  }
  if (error instanceof HttpBoundaryError) {
    return jsonNoStore({ error: error.code }, { status: error.status });
  }
  if (isApplicationRateLimitError(error)) {
    if (error.code === 'RATE_LIMIT_STORE_UNAVAILABLE') {
      return jsonNoStore(
        { error: 'rate_limit_store_unavailable', retryable: true },
        { status: 503 },
      );
    }
    return jsonNoStore({ error: 'rate_limited', retryable: true }, { status: 429 });
  }
  if (isGuestSessionError(error)) {
    if (error.code === 'GUEST_SESSION_REPOSITORY_FAILURE') {
      return jsonNoStore({ error: 'persistence_unavailable', retryable: true }, { status: 503 });
    }
    return jsonNoStore({ error: 'guest_session_unavailable' }, { status: 401 });
  }
  if (isAnonymousAttemptApplicationError(error)) {
    if (
      error.code === 'INVALID_QUESTION' ||
      error.code === 'INVALID_OPTION' ||
      error.code === 'PUBLISHED_VERSION_UNRESOLVABLE'
    ) {
      return jsonNoStore({ error: 'invalid_attempt_input' }, { status: 400 });
    }
    if (error.code === 'TEST_NOT_AVAILABLE') {
      return jsonNoStore({ error: 'test_not_available' }, { status: 409 });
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
  if (isUserArchiveApplicationError(error)) {
    if (error.code === 'AUTH_REQUIRED') {
      return jsonNoStore({ error: 'authentication_required' }, { status: 401 });
    }
    return jsonNoStore(
      { error: 'archive_unavailable', retryable: error.retryable },
      { status: 503 },
    );
  }
  if (isCloudIdentityRepositoryError(error)) {
    return jsonNoStore({ error: 'persistence_unavailable', retryable: true }, { status: 503 });
  }
  if (isIdentityClaimApplicationError(error)) {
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
  if (isAccountLifecycleApplicationError(error)) {
    if (error.code === 'AUTH_REQUIRED') {
      return jsonNoStore({ error: 'authentication_required', retryable: false }, { status: 401 });
    }
    if (error.code === 'IDEMPOTENCY_KEY_INVALID') {
      return jsonNoStore({ error: 'invalid_account_request', retryable: false }, { status: 400 });
    }
    if (error.code === 'IDEMPOTENCY_KEY_REUSED') {
      return jsonNoStore({ error: 'account_request_conflict', retryable: false }, { status: 409 });
    }
    if (error.code === 'UNLINK_REQUIRES_ACCOUNT_DELETION') {
      return jsonNoStore(
        { error: 'wechat_unlink_requires_account_deletion', retryable: false },
        { status: 409 },
      );
    }
    return jsonNoStore({ error: 'account_operation_retryable', retryable: true }, { status: 503 });
  }
  if (isUserDataExportApplicationError(error)) {
    if (error.code === 'AUTH_REQUIRED' || error.code === 'ACCOUNT_UNAVAILABLE') {
      return jsonNoStore({ error: 'authentication_required', retryable: false }, { status: 401 });
    }
    if (error.code === 'PAYLOAD_LIMIT_EXCEEDED') {
      return jsonNoStore({ error: 'data_export_too_large', retryable: false }, { status: 413 });
    }
    return jsonNoStore({ error: 'data_export_unavailable', retryable: true }, { status: 503 });
  }
  if (isWeChatIdentityError(error)) {
    if (error.code === 'INVALID_CODE') {
      return jsonNoStore({ error: 'invalid_wechat_code' }, { status: 400 });
    }
    if (error.code === 'UPSTREAM_REJECTED' || error.code === 'IDENTITY_UNAVAILABLE') {
      return jsonNoStore({ error: 'wechat_identity_rejected', retryable: false }, { status: 401 });
    }
    if (error.code === 'NOT_CONFIGURED') {
      return jsonNoStore(
        { error: 'wechat_identity_not_configured', retryable: false },
        { status: 503 },
      );
    }
    return jsonNoStore(
      {
        error:
          error.code === 'INVALID_RESPONSE' || error.code === 'MISSING_OPENID'
            ? 'wechat_provider_invalid_response'
            : 'wechat_identity_unavailable',
        retryable: error.retryable,
      },
      { status: error.code === 'INVALID_RESPONSE' || error.code === 'MISSING_OPENID' ? 502 : 503 },
    );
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
  const auth = await resolveBrowserPrincipal(request, runtime);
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

export async function resolveWebPrincipal(
  request: NextRequest,
  runtime: ServerRuntime,
): Promise<AuthPrincipal | null> {
  if (!runtime.webCredentialAuth) return null;
  return runtime.webCredentialAuth.resolve(request.cookies.get(WEB_AUTH_SESSION_COOKIE)?.value);
}

export async function resolveBrowserPrincipal(
  request: NextRequest,
  runtime: ServerRuntime,
): Promise<AuthPrincipal | null> {
  return (await resolveWebPrincipal(request, runtime)) ?? resolveMockPrincipal(request, runtime);
}
