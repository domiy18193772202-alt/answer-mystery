import { resultProfileEvolutionSchema } from '@answer-mystery/schemas';
import type { NextRequest } from 'next/server';
import { growthAuthority, growthJson } from '../../../../../_server/growth-http';
import { routeErrorResponse } from '../../../../../_server/route-support';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ attemptId: string }> },
) {
  try {
    const { growth, owner } = await growthAuthority(request);
    const evolution = await growth.profiles.resultEvolution(
      owner,
      (await context.params).attemptId,
    );
    return growthJson(resultProfileEvolutionSchema.parse(evolution));
  } catch (error) {
    return routeErrorResponse(error);
  }
}
