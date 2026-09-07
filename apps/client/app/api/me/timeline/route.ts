import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import { profileTimelinePageSchema, profileTimelineQuerySchema } from '@answer-mystery/schemas';
import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson } from '../../../_server/growth-http';
import { routeErrorResponse } from '../../../_server/route-support';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  try {
    const entries = [...request.nextUrl.searchParams.entries()];
    if (new Set(entries.map(([key]) => key)).size !== entries.length)
      throw new GrowthApplicationError('VALIDATION');
    const query = profileTimelineQuerySchema.safeParse(Object.fromEntries(entries));
    if (!query.success) throw new GrowthApplicationError('VALIDATION');
    const { growth, owner } = await growthAuthority(request);
    return growthJson(
      profileTimelinePageSchema.parse(await growth.profiles.timeline(owner, query.data)),
    );
  } catch (error) {
    return routeErrorResponse(error);
  }
}
