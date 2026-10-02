import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson } from '../../../_server/growth-http';
import {
  GUEST_SESSION_COOKIE,
  MOCK_AUTH_SESSION_COOKIE,
  WEB_AUTH_SESSION_COOKIE,
} from '../../../_server/http';
import { routeErrorResponse } from '../../../_server/route-support';
export async function GET(request: NextRequest) {
  try {
    if (
      !request.cookies.has(GUEST_SESSION_COOKIE) &&
      !request.cookies.has(WEB_AUTH_SESSION_COOKIE) &&
      !request.cookies.has(MOCK_AUTH_SESSION_COOKIE)
    )
      return growthJson({ authenticated: false, totalIdentities: 0, entries: [] });
    const { growth, owner } = await growthAuthority(request);
    return growthJson(await growth.profiles.collection(owner));
  } catch (error) {
    return routeErrorResponse(error);
  }
}
