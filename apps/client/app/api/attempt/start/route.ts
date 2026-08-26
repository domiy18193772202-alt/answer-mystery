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
    requireSameOriginJsonMutation(request, runtime.config.applicationOrigin);
    const body = await parseExactJsonObject(request, ['retake', 'testSlug']);
    if (body.retake !== undefined && typeof body.retake !== 'boolean') {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    if (
      body.testSlug !== undefined &&
      (typeof body.testSlug !== 'string' ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(body.testSlug) ||
        body.testSlug.length > 128)
    ) {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    const authority = await resolveAttemptAuthority(request, runtime);
    const attempt = body.retake
      ? await runtime.attempts.startAttempt({
          principal: authority.principal,
          testSlug: body.testSlug,
        })
      : await runtime.attempts.startOrResumeAttempt({
          principal: authority.principal,
          testSlug: body.testSlug,
        });
    const record = await readOwnedAttempt(runtime, authority.owner, attempt.id);
    if (!record) throw new Error('Started attempt was not readable');
    return jsonNoStore({ attempt: attemptRecordDto(record) });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
