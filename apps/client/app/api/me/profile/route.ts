import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson } from '../../../_server/growth-http';
import { routeErrorResponse } from '../../../_server/route-support';
import { GUEST_SESSION_COOKIE, MOCK_AUTH_SESSION_COOKIE } from '../../../_server/http';
export async function GET(request: NextRequest) {
  try {
    if (
      !request.cookies.has(GUEST_SESSION_COOKIE) &&
      !request.cookies.has(MOCK_AUTH_SESSION_COOKIE)
    )
      return growthJson({ profile: null, authenticated: false });
    const { growth, owner } = await growthAuthority(request);
    if (owner.kind === 'user') await growth.lifecycle.reconcileUser(owner.id);
    return growthJson({
      profile: await growth.profiles.get(owner),
      authenticated: owner.kind === 'user',
    });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
