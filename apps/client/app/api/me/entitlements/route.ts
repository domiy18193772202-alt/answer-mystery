import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson } from '../../../_server/growth-http';
import { routeErrorResponse } from '../../../_server/route-support';
export async function GET(request: NextRequest) {
  try {
    const { growth, owner } = await growthAuthority(request);
    return growthJson(await growth.commerce.account(owner));
  } catch (error) {
    return routeErrorResponse(error);
  }
}
