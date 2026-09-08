import type { NextRequest } from 'next/server';
import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import { historicalResultViewSchema } from '@answer-mystery/schemas';
import { attemptRecordDto, readOwnedAttempt } from '../../../../../_server/attempt-record';
import { routeErrorResponse } from '../../../../../_server/route-support';
import { miniappAttemptOwner, miniappJson, resolveMiniappAuthority } from '../../../_server';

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
    const dto = attemptRecordDto(record);
    const resultSnapshot = record.resultSnapshot;
    if (
      dto.status !== 'completed' ||
      !dto.result ||
      !resultSnapshot ||
      !record.attempt.completedAt ||
      !dto.worldId ||
      !dto.worldSlug ||
      !dto.worldName ||
      !dto.testSlug ||
      !dto.testName
    ) {
      throw new GrowthApplicationError('NOT_FOUND');
    }
    return miniappJson(
      historicalResultViewSchema.parse({
        attemptId: dto.attemptId,
        worldId: dto.worldId,
        worldSlug: dto.worldSlug,
        worldName: dto.worldName,
        testId: dto.testId,
        testSlug: dto.testSlug,
        testName: dto.testName,
        testVersion: dto.testVersion,
        modelVersion: record.attempt.modelVersion,
        resultTemplateVersion: record.attempt.resultTemplateVersion,
        publicationId: resultSnapshot.resultContentSnapshot.publicationId ?? null,
        completedAt: record.attempt.completedAt,
        saved: dto.saved,
        claimedFromGuest: dto.claimedFromGuest,
        result: dto.result,
      }),
    );
  } catch (error) {
    return routeErrorResponse(error);
  }
}
