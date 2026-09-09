import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import type { NextRequest } from 'next/server';
import {
  growthJson,
  isGrowthJsonContentType,
  requireGrowthRuntime,
} from '../../../../_server/growth-http';
import { requestRateSubject } from '../../../../_server/http';
import { routeErrorResponse } from '../../../../_server/route-support';
export async function POST(request: NextRequest) {
  try {
    const { growth, runtime } = requireGrowthRuntime();
    if (runtime.config.environment === 'production') throw new GrowthApplicationError('NOT_FOUND');
    await runtime.rateLimiter.consume(
      'answer_mutation',
      `payment-callback:${requestRateSubject(request, runtime.config)}`,
    );
    if (
      !isGrowthJsonContentType(request.headers.get('content-type')) ||
      Number(request.headers.get('content-length') ?? 0) > 4096
    )
      throw new GrowthApplicationError('VALIDATION');
    const body = await request.text();
    if (Buffer.byteLength(body) > 4096) throw new GrowthApplicationError('VALIDATION');
    await growth.commerce.acceptCallback(body, request.headers.get('x-payment-signature') ?? '');
    return growthJson({ received: true });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
