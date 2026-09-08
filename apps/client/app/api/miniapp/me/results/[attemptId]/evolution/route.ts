import type { NextRequest } from 'next/server';
import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import { resultProfileEvolutionSchema } from '@answer-mystery/schemas';
import { readOwnedAttempt } from '../../../../../../_server/attempt-record';
import { routeErrorResponse } from '../../../../../../_server/route-support';
import { miniappAttemptOwner, miniappJson, resolveMiniappAuthority } from '../../../../_server';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ attemptId: string }> },
) {
  try {
    const authority = await resolveMiniappAuthority(request);
    const attemptId = (await context.params).attemptId;
    const record = await readOwnedAttempt(
      authority.runtime,
      miniappAttemptOwner(authority),
      attemptId,
    );
    if (!record) throw new GrowthApplicationError('NOT_FOUND');
    if (!authority.runtime.growth) throw new GrowthApplicationError('PERSISTENCE_UNAVAILABLE');
    return miniappJson(
      resultProfileEvolutionSchema.parse(
        await authority.runtime.growth.profiles.resultEvolution(authority.owner, attemptId),
      ),
    );
  } catch (error) {
    return routeErrorResponse(error);
  }
}
