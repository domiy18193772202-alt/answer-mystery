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
  resolveWebPrincipal,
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
    const body = await parseExactJsonObject(
      request,
      ['displayName', 'loginName', 'password', 'passwordConfirmation'],
      2048,
    );
    if (
      typeof body.displayName !== 'string' ||
      typeof body.loginName !== 'string' ||
      typeof body.password !== 'string' ||
      typeof body.passwordConfirmation !== 'string' ||
      body.password !== body.passwordConfirmation
    ) {
      throw new HttpBoundaryError(400, 'invalid_account_input');
    }
    if (!runtime.webCredentialAuth) {
      throw new HttpBoundaryError(503, 'web_credential_auth_unavailable');
    }
    await runtime.rateLimiter.consume(
      'web_credential_register',
      requestRateSubject(request, runtime.config),
    );
    if (await resolveWebPrincipal(request, runtime)) {
      throw new HttpBoundaryError(409, 'already_authenticated');
    }

    const registration = await runtime.webCredentialAuth.register({
      displayName: body.displayName,
      loginName: body.loginName,
      password: body.password,
    });
    const account = await runtime.webCredentialAuth.account(registration.principal);
    const response = jsonNoStore(
      {
        authenticated: true,
        account,
        recoveryKey: registration.recoveryKey,
        recoveryKeyShownOnce: true,
      },
      { status: 201 },
    );
    setProtectedCookie(
      response,
      request,
      runtime,
      WEB_AUTH_SESSION_COOKIE,
      registration.rawSessionToken,
      SESSION_MAX_AGE_SECONDS,
    );
    runtime.logger.record('info', 'registration_succeeded', { correlationId, channel: 'web' });
    return response;
  } catch (error) {
    const code = webCredentialErrorCode(error);
    runtime.logger.record('warn', 'registration_failed', {
      correlationId,
      channel: 'web',
      failureClass: code ?? safeErrorCategory(error),
    });
    if (code === 'INVALID_REGISTRATION') {
      return jsonNoStore({ error: 'invalid_account_input' }, { status: 400 });
    }
    if (code === 'USERNAME_UNAVAILABLE') {
      return jsonNoStore({ error: 'registration_unavailable' }, { status: 409 });
    }
    return routeErrorResponse(error);
  }
}
