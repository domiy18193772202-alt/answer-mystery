import type { NextRequest } from 'next/server';
import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import { profileTimelinePageSchema, profileTimelineQuerySchema } from '@answer-mystery/schemas';
import { routeErrorResponse } from '../../../../_server/route-support';
import { miniappJson, resolveMiniappAuthority } from '../../_server';

export async function GET(request: NextRequest) {
  try {
    const entries = [...request.nextUrl.searchParams.entries()];
    if (new Set(entries.map(([key]) => key)).size !== entries.length) {
      throw new GrowthApplicationError('VALIDATION');
    }
    const query = profileTimelineQuerySchema.safeParse(Object.fromEntries(entries));
    if (!query.success) throw new GrowthApplicationError('VALIDATION');
    const authority = await resolveMiniappAuthority(request);
    if (!authority.runtime.growth) throw new GrowthApplicationError('PERSISTENCE_UNAVAILABLE');
    return miniappJson(
      profileTimelinePageSchema.parse(
        await authority.runtime.growth.profiles.timeline(authority.owner, query.data),
      ),
    );
  } catch (error) {
    return routeErrorResponse(error);
  }
}
