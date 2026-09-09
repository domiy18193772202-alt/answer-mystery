import type { NextRequest } from 'next/server';
import { typedResponseSchema } from '@answer-mystery/schemas';
import { attemptRecordDto, readOwnedAttempt } from '../../../../_server/attempt-record';
import { HttpBoundaryError, parseExactJsonObject } from '../../../../_server/http';
import { routeErrorResponse } from '../../../../_server/route-support';
import {
  miniappAttemptOwner,
  miniappJson,
  requireMiniappClient,
  resolveMiniappAuthority,
} from '../../_server';

export async function PUT(request: NextRequest) {
  try {
    requireMiniappClient(request);
    const body = await parseExactJsonObject(request, [
      'attemptId',
      'questionId',
      'optionId',
      'response',
    ]);
    const response =
      body.response === undefined ? undefined : typedResponseSchema.safeParse(body.response);
    if (
      (response && !response.success) ||
      typeof body.attemptId !== 'string' ||
      typeof body.questionId !== 'string' ||
      typeof body.optionId !== 'string'
    ) {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    const authority = await resolveMiniappAuthority(request);
    await authority.runtime.rateLimiter.consume('answer_mutation', authority.rateSubject);
    await authority.runtime.attempts.saveAnswer({
      ...(response?.success ? { response: response.data } : {}),
      principal: authority.principal,
      attemptId: body.attemptId,
      questionId: body.questionId,
      optionId: body.optionId,
    });
    const record = await readOwnedAttempt(
      authority.runtime,
      miniappAttemptOwner(authority),
      body.attemptId,
    );
    if (!record) throw new Error('Saved miniapp attempt was not readable');
    return miniappJson({ attempt: attemptRecordDto(record) });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
