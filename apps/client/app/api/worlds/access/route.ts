import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson, requireGrowthRuntime } from '../../../_server/growth-http';
import {
  GUEST_SESSION_COOKIE,
  MOCK_AUTH_SESSION_COOKIE,
  requestRateSubject,
  WEB_AUTH_SESSION_COOKIE,
} from '../../../_server/http';
import { routeErrorResponse } from '../../../_server/route-support';

export async function GET(request: NextRequest) {
  try {
    const { runtime, growth } = requireGrowthRuntime();
    const owner =
      request.cookies.has(GUEST_SESSION_COOKIE) ||
      request.cookies.has(WEB_AUTH_SESSION_COOKIE) ||
      request.cookies.has(MOCK_AUTH_SESSION_COOKIE)
        ? (await growthAuthority(request)).owner
        : null;
    if (!owner)
      await runtime.rateLimiter.consume(
        'answer_mutation',
        `world-access:${requestRateSubject(request, runtime.config)}`,
      );
    const catalog = await runtime.published!.catalog();
    const entries = await Promise.all(
      catalog.map(async (entry) => ({
        worldId: entry.world.id,
        ...(await growth.access.resolve(owner, 'TEST_ACCESS', entry.test.id)),
      })),
    );
    return growthJson({ entries });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
