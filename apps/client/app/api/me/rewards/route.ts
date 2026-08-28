import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson } from '../../../_server/growth-http';
import { routeErrorResponse } from '../../../_server/route-support';
export async function GET(request: NextRequest) {
  try {
    const { growth, owner } = await growthAuthority(request);
    if (owner.kind === 'user') await growth.lifecycle.reconcileUser(owner.id);
    return growthJson(await growth.rewards.summary(owner));
  } catch (error) {
    return routeErrorResponse(error);
  }
}
