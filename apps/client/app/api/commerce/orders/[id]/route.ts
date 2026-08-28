import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson } from '../../../../_server/growth-http';
import { routeErrorResponse } from '../../../../_server/route-support';
export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { growth, owner } = await growthAuthority(request);
    return growthJson(await growth.commerce.getOrder(owner, (await context.params).id));
  } catch (error) {
    return routeErrorResponse(error);
  }
}
