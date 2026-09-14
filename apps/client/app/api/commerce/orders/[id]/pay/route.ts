import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import type { NextRequest } from 'next/server';
import { emptyGrowthMutation, growthJson } from '../../../../../_server/growth-http';
import { routeErrorResponse } from '../../../../../_server/route-support';
export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { growth, owner, runtime } = await emptyGrowthMutation(request);
    if (runtime.config.paymentProvider !== 'mock') {
      throw new GrowthApplicationError('NOT_FOUND');
    }
    return growthJson(await growth.commerce.mockPay(owner, (await context.params).id));
  } catch (error) {
    return routeErrorResponse(error);
  }
}
