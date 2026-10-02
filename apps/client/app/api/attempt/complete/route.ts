import { type NextRequest } from 'next/server';
import { attemptRecordDto, readOwnedAttempt } from '../../../_server/attempt-record';
import {
  HttpBoundaryError,
  parseExactJsonObject,
  requireSameOriginJsonMutation,
} from '../../../_server/http';
import {
  jsonNoStore,
  resolveAttemptAuthority,
  routeErrorResponse,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    const body = await parseExactJsonObject(request, ['attemptId']);
    if (typeof body.attemptId !== 'string') {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    const authority = await resolveAttemptAuthority(request, runtime);
    await runtime.attempts.completeAttempt({
      principal: authority.principal,
      attemptId: body.attemptId,
    });
    const record = await readOwnedAttempt(runtime, authority.owner, body.attemptId);
    if (!record) throw new Error('Completed attempt was not readable');
    await runtime.growth?.lifecycle.recordAttempt(
      { kind: authority.owner.kind === 'guest' ? 'anonymous' : 'user', id: authority.owner.id },
      body.attemptId,
    );
    return jsonNoStore({ attempt: attemptRecordDto(record) });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
