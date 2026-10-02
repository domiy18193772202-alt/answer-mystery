import type { NextRequest } from 'next/server';
import {
  HttpBoundaryError,
  parseExactJsonObject,
  requestRateSubject,
  requireSameOriginJsonMutation,
  WEB_AUTH_SESSION_COOKIE,
} from '../../../_server/http';
import { requestCorrelationId, safeErrorCategory } from '../../../_server/production-logging';
import {
  jsonNoStore,
  routeErrorResponse,
  setProtectedCookie,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';
import { webCredentialErrorCode } from '../../../_server/web-credential-http';

const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  const correlationId = requestCorrelationId(request);
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    const body = await parseExactJsonObject(request, ['loginName', 'password'], 1024);
    if (typeof body.loginName !== 'string' || typeof body.password !== 'string') {
      throw new HttpBoundaryError(400, 'invalid_account_input');
    }
    if (!runtime.webCredentialAuth) {
      throw new HttpBoundaryError(503, 'web_credential_auth_unavailable');
    }
    await runtime.rateLimiter.consume(
      'web_credential_login',
      requestRateSubject(request, runtime.config),
    );
    const authentication = await runtime.webCredentialAuth.login({
      loginName: body.loginName,
      password: body.password,
    });
    const account = await runtime.webCredentialAuth.account(authentication.principal);
    const response = jsonNoStore({ authenticated: true, account });
    setProtectedCookie(
      response,
      request,
      runtime,
      WEB_AUTH_SESSION_COOKIE,
      authentication.rawSessionToken,
      SESSION_MAX_AGE_SECONDS,
    );
    runtime.logger.record('info', 'login_succeeded', { correlationId, channel: 'web' });
    return response;
  } catch (error) {
    const code = webCredentialErrorCode(error);
    runtime.logger.record('warn', 'login_failed', {
      correlationId,
      channel: 'web',
      failureClass: code ?? safeErrorCategory(error),
    });
    if (code === 'INVALID_CREDENTIALS') {
      return jsonNoStore({ error: 'invalid_credentials' }, { status: 401 });
    }
    return routeErrorResponse(error);
  }
}
