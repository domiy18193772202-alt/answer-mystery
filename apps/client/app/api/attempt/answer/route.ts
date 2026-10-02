import { type NextRequest } from 'next/server';
import { typedResponseSchema } from '@answer-mystery/schemas';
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

export async function PUT(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    const body = await parseExactJsonObject(request, [
      'attemptId',
      'questionId',
      'optionId',
      'response',
    ]);
    const response =
      body.response === undefined ? undefined : typedResponseSchema.safeParse(body.response);
    if (response && !response.success) throw new HttpBoundaryError(400, 'invalid_body');
    if (
      typeof body.attemptId !== 'string' ||
      typeof body.questionId !== 'string' ||
      typeof body.optionId !== 'string'
    ) {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    const authority = await resolveAttemptAuthority(request, runtime);
    await runtime.rateLimiter.consume('answer_mutation', authority.rateSubject);
    await runtime.attempts.saveAnswer({
      ...(response?.success ? { response: response.data } : {}),
      principal: authority.principal,
      attemptId: body.attemptId,
      questionId: body.questionId,
      optionId: body.optionId,
    });
    const record = await readOwnedAttempt(runtime, authority.owner, body.attemptId);
    if (!record) throw new Error('Saved attempt was not readable');
    return jsonNoStore({ attempt: attemptRecordDto(record) });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
