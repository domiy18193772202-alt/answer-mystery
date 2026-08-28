import type { NextRequest } from 'next/server';
import { emptyGrowthMutation, growthJson } from '../../../../_server/growth-http';
import { routeErrorResponse } from '../../../../_server/route-support';
export async function POST(request: NextRequest, context: { params: Promise<{ code: string }> }) {
  try {
    const { growth, owner } = await emptyGrowthMutation(request);
    return growthJson(await growth.sharing.open(owner, (await context.params).code));
  } catch (error) {
    return routeErrorResponse(error);
  }
}
