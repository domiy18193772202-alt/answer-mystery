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
  routeErrorResponse,
  setProtectedCookie,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

function isInvalidCredentials(error: unknown): boolean {
  if (!(error instanceof Error) || error.name !== 'LocalMockAuthError' || !('code' in error)) {
    return false;
  }
  return (error.code as LocalMockAuthErrorCode) === 'INVALID_CREDENTIALS';
}

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    const body = await parseExactJsonObject(request, ['loginName', 'password']);
    if (typeof body.loginName !== 'string' || typeof body.password !== 'string') {
      throw new HttpBoundaryError(400, 'invalid_account_input');
    }
    if (!runtime.mockAuth) throw new HttpBoundaryError(404, 'local_account_unavailable');
    await runtime.rateLimiter.consume(
      'local_auth_login',
      requestRateSubject(request, runtime.config),
    );

    const registration = await runtime.mockAuth.loginLocal({
      loginName: body.loginName,
      password: body.password,
    });
    const account = await runtime.mockAuth.account(registration.principal);
    const response = jsonNoStore({ authenticated: true, account, developmentOnly: true });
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
    if (isInvalidCredentials(error)) {
      return jsonNoStore({ error: 'invalid_credentials' }, { status: 401 });
    }
    return routeErrorResponse(error);
  }
}
