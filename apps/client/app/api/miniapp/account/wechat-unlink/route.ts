import type { NextRequest } from 'next/server';
import { parseExactJsonObject, requestRateSubject } from '../../../../_server/http';
import { routeErrorResponse } from '../../../../_server/route-support';
import { getServerRuntime } from '../../../../_server/runtime';
import { miniappWeChatToken, requireMiniappClient } from '../../_server';

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    requireMiniappClient(request);
    await runtime.rateLimiter.consume(
      'identity_unlink',
      requestRateSubject(request, runtime.config),
    );
    const body = await parseExactJsonObject(request, ['idempotencyKey'], 512);
    return await runtime.accountLifecycle.requestWeChatUnlink({
      rawSessionToken: miniappWeChatToken(request),
      idempotencyKey: typeof body.idempotencyKey === 'string' ? body.idempotencyKey : '',
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
