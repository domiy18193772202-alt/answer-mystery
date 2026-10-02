import type { NextRequest } from 'next/server';
import {
  HttpBoundaryError,
  parseExactJsonObject,
  requireSameOriginJsonMutation,
  WEB_AUTH_SESSION_COOKIE,
} from '../../../_server/http';
import { requestCorrelationId, safeErrorCategory } from '../../../_server/production-logging';
import {
  clearWebAuthCookie,
  jsonNoStore,
  resolveWebPrincipal,
  routeErrorResponse,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  const correlationId = requestCorrelationId(request);
  runtime.logger.record('info', 'account_delete_started', {
    correlationId,
    channel: 'web',
  });
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    const body = await parseExactJsonObject(
      request,
      ['idempotencyKey', 'loginName', 'confirmation'],
      1024,
    );
    if (
      typeof body.idempotencyKey !== 'string' ||
      typeof body.loginName !== 'string' ||
      body.confirmation !== 'DELETE'
    ) {
      throw new HttpBoundaryError(400, 'account_deletion_confirmation_required');
    }
    if (!runtime.webCredentialAuth || !runtime.webAccountLifecycle) {
      throw new HttpBoundaryError(503, 'web_credential_auth_unavailable');
    }
    const principal = await resolveWebPrincipal(request, runtime);
    const account = principal ? await runtime.webCredentialAuth.account(principal) : null;
    if (!principal || !account || account.loginName !== body.loginName.trim().toLowerCase()) {
      throw new HttpBoundaryError(401, 'authentication_required');
    }
    await runtime.rateLimiter.consume('account_delete', `user:${principal.userId}`);
    const receipt = await runtime.webAccountLifecycle.requestDeletion({
      rawSessionToken: request.cookies.get(WEB_AUTH_SESSION_COOKIE)?.value,
      idempotencyKey: body.idempotencyKey,
    });
    const response = jsonNoStore({
      state: receipt.state,
      outcome: receipt.outcome,
      completedAt: receipt.completedAt,
    });
    clearWebAuthCookie(response, request, runtime);
    runtime.logger.record('info', 'account_delete_succeeded', {
      correlationId,
      channel: 'web',
      outcome: receipt.outcome,
      deletedAttemptCount: receipt.deletedAttemptCount,
      deletedResultSnapshotCount: receipt.deletedResultSnapshotCount,
      revokedSessionCount: receipt.revokedSessionCount,
    });
    return response;
  } catch (error) {
    runtime.logger.record('warn', 'account_delete_failed', {
      correlationId,
      channel: 'web',
      failureClass: safeErrorCategory(error),
    });
    return routeErrorResponse(error);
  }
}
