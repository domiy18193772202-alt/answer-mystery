import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import { historicalResultViewSchema } from '@answer-mystery/schemas';
import type { NextRequest } from 'next/server';
import { attemptRecordDto, readOwnedAttempt } from '../../../../_server/attempt-record';
import { growthAuthority, growthJson } from '../../../../_server/growth-http';
import { routeErrorResponse } from '../../../../_server/route-support';

export const dynamic = 'force-dynamic';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ attemptId: string }> },
) {
  try {
    const { runtime, owner } = await growthAuthority(request);
    const attemptId = (await context.params).attemptId;
    const record = await readOwnedAttempt(
      runtime,
      { kind: owner.kind === 'anonymous' ? 'guest' : 'user', id: owner.id },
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
    )
      throw new GrowthApplicationError('NOT_FOUND');
    return growthJson(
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
