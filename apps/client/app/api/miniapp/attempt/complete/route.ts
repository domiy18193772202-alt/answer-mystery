import type { NextRequest } from 'next/server';
import { attemptRecordDto, readOwnedAttempt } from '../../../../_server/attempt-record';
import { HttpBoundaryError, parseExactJsonObject } from '../../../../_server/http';
import { routeErrorResponse } from '../../../../_server/route-support';
import { miniappJson, requireMiniappClient, resolveMiniappAuthority } from '../../_server';

export async function POST(request: NextRequest) {
  try {
    requireMiniappClient(request);
    const body = await parseExactJsonObject(request, ['attemptId']);
    if (typeof body.attemptId !== 'string') throw new HttpBoundaryError(400, 'invalid_body');
    const authority = await resolveMiniappAuthority(request);
    await authority.runtime.attempts.completeAttempt({
      principal: authority.principal,
      attemptId: body.attemptId,
    });
    const record = await readOwnedAttempt(
      authority.runtime,
      { kind: 'guest', id: authority.owner.id },
      body.attemptId,
    );
    if (!record) throw new Error('Completed miniapp attempt was not readable');
    await authority.runtime.growth?.lifecycle.recordAttempt(authority.owner, body.attemptId);
    return miniappJson({ attempt: attemptRecordDto(record) });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
