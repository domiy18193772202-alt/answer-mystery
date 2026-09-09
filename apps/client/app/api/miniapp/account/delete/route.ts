import type { NextRequest } from 'next/server';
import { parseExactJsonObject, requestRateSubject } from '../../../../_server/http';
import { requestCorrelationId, safeErrorCategory } from '../../../../_server/production-logging';
import { routeErrorResponse } from '../../../../_server/route-support';
import { getServerRuntime } from '../../../../_server/runtime';
import { miniappJson, miniappWeChatToken, requireMiniappClient } from '../../_server';

export async function POST(request: NextRequest) {
  const correlationId = requestCorrelationId(request);
  const runtime = getServerRuntime();
  runtime.logger.record('info', 'account_deletion_requested', { correlationId });
  try {
    requireMiniappClient(request);
    await runtime.rateLimiter.consume(
      'account_delete',
      requestRateSubject(request, runtime.config),
    );
    const body = await parseExactJsonObject(request, ['idempotencyKey'], 512);
    const receipt = await runtime.accountLifecycle.requestDeletion({
      rawSessionToken: miniappWeChatToken(request),
      idempotencyKey: typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '',
    });
    runtime.logger.record('info', 'account_deletion_completed', {
      correlationId,
      outcome: receipt.outcome,
      deletedAttemptCount: receipt.deletedAttemptCount,
      deletedResultSnapshotCount: receipt.deletedResultSnapshotCount,
      revokedSessionCount: receipt.revokedSessionCount,
    });
    const response = miniappJson({
      state: receipt.state,
      outcome: receipt.outcome,
      completedAt: receipt.completedAt,
    });
    response.headers.set('X-Request-Id', correlationId);
    return response;
  } catch (error) {
    runtime.logger.record('warn', 'account_deletion_failed', {
      correlationId,
      category: safeErrorCategory(error),
    });
    const response = routeErrorResponse(error);
    response.headers.set('X-Request-Id', correlationId);
    return response;
  }
}
