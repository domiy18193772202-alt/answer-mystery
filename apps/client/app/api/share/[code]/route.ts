import type { NextRequest } from 'next/server';
import { growthJson, requireGrowthRuntime } from '../../../_server/growth-http';
import { requestRateSubject } from '../../../_server/http';
import { routeErrorResponse } from '../../../_server/route-support';
export async function GET(request: NextRequest, context: { params: Promise<{ code: string }> }) {
  try {
    const { growth, runtime } = requireGrowthRuntime();
    await runtime.rateLimiter.consume(
      'answer_mutation',
      `share-read:${requestRateSubject(request, runtime.config)}`,
    );
    return growthJson(await growth.sharing.publicSnapshot((await context.params).code));
  } catch (error) {
    return routeErrorResponse(error);
  }
}
