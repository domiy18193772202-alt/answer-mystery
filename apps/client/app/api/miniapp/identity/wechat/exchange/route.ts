import type { NextRequest } from 'next/server';
import { HttpBoundaryError, parseExactJsonObject } from '../../../../../_server/http';
import { routeErrorResponse } from '../../../../../_server/route-support';
import { miniappJson, requireMiniappClient, resolveMiniappAuthority } from '../../../_server';

export async function POST(request: NextRequest) {
  try {
    requireMiniappClient(request);
    const body = await parseExactJsonObject(request, ['code']);
    if (typeof body.code !== 'string' || !/^[A-Za-z0-9_-]{8,256}$/.test(body.code)) {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    await resolveMiniappAuthority(request);
    // AppID/AppSecret and a verified code2Session exchange are deliberately absent in Gate 9.
    return miniappJson({ state: 'NOT_CONFIGURED', claimedAttemptCount: 0 });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
