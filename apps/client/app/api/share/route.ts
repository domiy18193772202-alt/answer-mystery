import { shareCreateSchema } from '@answer-mystery/schemas';
import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson } from '../../_server/growth-http';
import { parseExactJsonObject } from '../../_server/http';
import { routeErrorResponse } from '../../_server/route-support';
export async function POST(request: NextRequest) {
  try {
    const { growth, owner } = await growthAuthority(request, true);
    const input = shareCreateSchema.safeParse(
      await parseExactJsonObject(request, ['kind', 'worldSlug', 'attemptId', 'requestId']),
    );
    if (!input.success) throw new GrowthApplicationError('VALIDATION');
    const result = await growth.sharing.create(owner, input.data);
    return growthJson({ ...result, path: `/s/${result.code}` }, 201);
  } catch (error) {
    return routeErrorResponse(error);
  }
}
