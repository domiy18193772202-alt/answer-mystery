import type { NextRequest } from 'next/server';
import { HttpBoundaryError, parseExactJsonObject } from '../../../../_server/http';
import { requestCorrelationId, safeErrorCategory } from '../../../../_server/production-logging';
import { routeErrorResponse } from '../../../../_server/route-support';
import { getServerRuntime } from '../../../../_server/runtime';
import { miniappJson, miniappWeChatToken, requireMiniappClient } from '../../_server';

export async function POST(request: NextRequest) {
  const correlationId = requestCorrelationId(request);
  const runtime = getServerRuntime();
  runtime.logger.record('info', 'user_data_export_requested', {
    correlationId,
    channel: 'wechat-miniapp',
  });
  try {
    requireMiniappClient(request);
    await parseExactJsonObject(request, [], 64);
    const principal = await runtime.wechatIdentity.resolveSession(miniappWeChatToken(request));
    if (!principal) throw new HttpBoundaryError(401, 'authentication_required');
    await runtime.rateLimiter.consume('data_export', `user:${principal.userId}`);
    const receipt = await runtime.dataExport.exportFor(principal);
    runtime.logger.record('info', 'user_data_export_completed', {
      correlationId,
      channel: 'wechat-miniapp',
      byteLength: receipt.byteLength,
      counts: receipt.counts,
      schemaVersion: receipt.document.schemaVersion,
    });
    const response = miniappJson(receipt.document);
    response.headers.set('X-Request-Id', correlationId);
    return response;
  } catch (error) {
    runtime.logger.record('warn', 'user_data_export_failed', {
      correlationId,
      channel: 'wechat-miniapp',
      category: safeErrorCategory(error),
    });
    const response = routeErrorResponse(error);
    response.headers.set('X-Request-Id', correlationId);
    return response;
  }
}
