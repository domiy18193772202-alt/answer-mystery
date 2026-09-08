import type { NextRequest } from 'next/server';
import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import { stageProfileResponseSchema } from '@answer-mystery/schemas';
import { routeErrorResponse } from '../../../../_server/route-support';
import { miniappJson, resolveMiniappAuthority } from '../../_server';

export async function GET(request: NextRequest) {
  try {
    if ([...request.nextUrl.searchParams].length) {
      return miniappJson({ error: 'unexpected_query_parameter' }, 400);
    }
    const authority = await resolveMiniappAuthority(request);
    if (!authority.runtime.growth) throw new GrowthApplicationError('PERSISTENCE_UNAVAILABLE');
    return miniappJson(
      stageProfileResponseSchema.parse({
        profile: await authority.runtime.growth.profiles.get(authority.owner),
        authenticated: authority.owner.kind === 'user',
      }),
    );
  } catch (error) {
    return routeErrorResponse(error);
  }
}
