import type { NextRequest } from 'next/server';
import {
  HttpBoundaryError,
  parseExactJsonObject,
  requestRateSubject,
  requireSameOriginJsonMutation,
} from '../../../_server/http';
import { requestCorrelationId, safeErrorCategory } from '../../../_server/production-logging';
import { jsonNoStore, routeErrorResponse } from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';
import { webCredentialErrorCode } from '../../../_server/web-credential-http';

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  const correlationId = requestCorrelationId(request);
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    const body = await parseExactJsonObject(
      request,
      ['loginName', 'recoveryKey', 'newPassword', 'passwordConfirmation'],
      2048,
    );
    if (
      typeof body.loginName !== 'string' ||
      typeof body.recoveryKey !== 'string' ||
      typeof body.newPassword !== 'string' ||
      typeof body.passwordConfirmation !== 'string' ||
      body.newPassword !== body.passwordConfirmation
    ) {
      throw new HttpBoundaryError(400, 'invalid_recovery_input');
    }
    if (!runtime.webCredentialAuth) {
      throw new HttpBoundaryError(503, 'web_credential_auth_unavailable');
    }
    await runtime.rateLimiter.consume(
      'web_credential_recovery',
      requestRateSubject(request, runtime.config),
    );
    const recovery = await runtime.webCredentialAuth.recover({
      loginName: body.loginName,
      recoveryKey: body.recoveryKey,
      newPassword: body.newPassword,
    });
    runtime.logger.record('info', 'web_recovery_succeeded', { correlationId });
    return jsonNoStore({
      recovered: true,
      recoveryKey: recovery.recoveryKey,
      recoveryKeyShownOnce: true,
      sessionsRevoked: true,
    });
  } catch (error) {
    const code = webCredentialErrorCode(error);
    runtime.logger.record('warn', 'web_recovery_failed', {
      correlationId,
      category: code ?? safeErrorCategory(error),
    });
    if (code === 'INVALID_RECOVERY') {
      return jsonNoStore({ error: 'invalid_recovery' }, { status: 401 });
    }
    return routeErrorResponse(error);
  }
}
