import type { NextRequest } from 'next/server';
import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import { shareCreateSchema } from '@answer-mystery/schemas';
import { parseExactJsonObject } from '../../../_server/http';
import { routeErrorResponse } from '../../../_server/route-support';
import { miniappJson, requireMiniappClient, resolveMiniappAuthority } from '../_server';

export async function POST(request: NextRequest) {
  try {
    requireMiniappClient(request);
    const input = shareCreateSchema.safeParse(
      await parseExactJsonObject(request, ['kind', 'worldSlug', 'attemptId', 'requestId']),
    );
    if (!input.success) throw new GrowthApplicationError('VALIDATION');
    const authority = await resolveMiniappAuthority(request);
    await authority.runtime.rateLimiter.consume('share_create', authority.rateSubject);
    if (!authority.runtime.growth) throw new GrowthApplicationError('PERSISTENCE_UNAVAILABLE');
    const result = await authority.runtime.growth.sharing.create(authority.owner, input.data);
    return miniappJson({ ...result, path: `/s/${result.code}` }, 201);
  } catch (error) {
    return routeErrorResponse(error);
  }
}
