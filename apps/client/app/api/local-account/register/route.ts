import type { LocalMockAuthErrorCode } from '@answer-mystery/auth';
import { type NextRequest } from 'next/server';
import {
  HttpBoundaryError,
  MOCK_AUTH_SESSION_COOKIE,
  parseExactJsonObject,
  requestRateSubject,
  requireSameOriginJsonMutation,
} from '../../../_server/http';
import {
  jsonNoStore,
  resolveMockPrincipal,
  routeErrorResponse,
  setProtectedCookie,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

const LOCAL_AUTH_CODES = new Set<LocalMockAuthErrorCode>([
  'INVALID_REGISTRATION',
  'LOGIN_UNAVAILABLE',
  'INVALID_CREDENTIALS',
]);

function localAuthCode(error: unknown): LocalMockAuthErrorCode | null {
  if (!(error instanceof Error) || error.name !== 'LocalMockAuthError' || !('code' in error)) {
    return null;
  }
  const code = error.code;
  return typeof code === 'string' && LOCAL_AUTH_CODES.has(code as LocalMockAuthErrorCode)
    ? (code as LocalMockAuthErrorCode)
    : null;
}

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    const body = await parseExactJsonObject(request, ['displayName', 'loginName', 'password']);
    if (
      typeof body.displayName !== 'string' ||
      typeof body.loginName !== 'string' ||
      typeof body.password !== 'string'
    ) {
      throw new HttpBoundaryError(400, 'invalid_account_input');
    }
    if (!runtime.mockAuth) throw new HttpBoundaryError(404, 'local_account_unavailable');
    await runtime.rateLimiter.consume(
      'local_auth_register',
      requestRateSubject(request, runtime.config),
    );

    const existing = await resolveMockPrincipal(request, runtime);
    if (existing) {
      const account = await runtime.mockAuth.account(existing);
      return jsonNoStore({ authenticated: true, account, developmentOnly: true });
    }

    const registration = await runtime.mockAuth.registerLocal({
      displayName: body.displayName,
      loginName: body.loginName,
      password: body.password,
    });
    const account = await runtime.mockAuth.account(registration.principal);
    const response = jsonNoStore(
      { authenticated: true, account, developmentOnly: true },
      { status: 201 },
    );
    setProtectedCookie(
      response,
      request,
      runtime,
      MOCK_AUTH_SESSION_COOKIE,
      registration.rawSessionToken,
      24 * 60 * 60,
    );
    return response;
  } catch (error) {
    const code = localAuthCode(error);
    if (code === 'INVALID_REGISTRATION') {
      return jsonNoStore({ error: 'invalid_account_input' }, { status: 400 });
    }
    if (code === 'LOGIN_UNAVAILABLE') {
      return jsonNoStore({ error: 'login_name_unavailable' }, { status: 409 });
    }
    return routeErrorResponse(error);
  }
}
