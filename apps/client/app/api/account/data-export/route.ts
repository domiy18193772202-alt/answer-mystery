import { NextResponse, type NextRequest } from 'next/server';
import {
  HttpBoundaryError,
  MOCK_AUTH_SESSION_COOKIE,
  WEB_AUTH_SESSION_COOKIE,
  parseExactJsonObject,
  requireSameOriginJsonMutation,
} from '../../../_server/http';
import { requestCorrelationId, safeErrorCategory } from '../../../_server/production-logging';
import { resolveBrowserPrincipal, routeErrorResponse } from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function POST(request: NextRequest) {
  const correlationId = requestCorrelationId(request);
  const runtime = getServerRuntime();
  runtime.logger.record('info', 'user_data_export_requested', { correlationId, channel: 'web' });
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    await parseExactJsonObject(request, [], 64);
    const principal = await resolveBrowserPrincipal(request, runtime);
    if (
      !principal ||
      (!request.cookies.has(WEB_AUTH_SESSION_COOKIE) &&
        !request.cookies.has(MOCK_AUTH_SESSION_COOKIE))
    ) {
      throw new HttpBoundaryError(401, 'authentication_required');
    }
    await runtime.rateLimiter.consume('data_export', `user:${principal.userId}`);
    const receipt = await runtime.dataExport.exportFor(principal);
    runtime.logger.record('info', 'user_data_export_completed', {
      correlationId,
      channel: 'web',
      byteLength: receipt.byteLength,
      counts: receipt.counts,
      schemaVersion: receipt.document.schemaVersion,
    });
    const response = new NextResponse(receipt.serialized, {
      status: 200,
      headers: {
        'Cache-Control': 'private, no-store, max-age=0',
        'Content-Disposition': `attachment; filename="${receipt.filename}"`,
        'Content-Length': String(receipt.byteLength),
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'X-Request-Id': correlationId,
      },
    });
    return response;
  } catch (error) {
    runtime.logger.record('warn', 'user_data_export_failed', {
      correlationId,
      channel: 'web',
      category: safeErrorCategory(error),
    });
    const response = routeErrorResponse(error);
    response.headers.set('X-Request-Id', correlationId);
    return response;
  }
}
