import { beforeEach, describe, expect, it } from 'vitest';
import {
  createAnonymousAttemptService,
  FORMAL_THREE_KINGDOMS_CONTENT,
  THREE_KINGDOMS_ENGINE_MODEL,
  type AnonymousAttemptIdKind,
} from '../packages/application/src';
import {
  createInMemoryCloudIdentityRepositories,
  type InMemoryCloudIdentityMutation,
} from '../packages/database/src';
import type { ResultSnapshot, TestAttempt } from '../packages/domain/src/cloud-identity';
import { scoreAttempt } from '../packages/personality-engine/src';
import { resultSnapshotV1Schema } from '../packages/schemas/src';
import { GATE_3A_GOLDEN_PROFILES } from './gate-3a-three-kingdoms-helpers';

const CREATED_AT = '2026-08-23T02:00:00.000Z';
const COMPLETED_AT = '2026-08-23T03:00:00.000Z';
const EXPIRES_AT = '2026-09-23T02:00:00.000Z';

const ZHUGE_LIANG_PROFILE = GATE_3A_GOLDEN_PROFILES.find(
  (profile) => profile.intendedCharacterId === 'zhuge-liang',
)!;
const LU_BU_PROFILE = GATE_3A_GOLDEN_PROFILES.find(
  (profile) => profile.intendedCharacterId === 'lv-bu',
)!;

function createHarness(beforeMutation?: (operation: InMemoryCloudIdentityMutation) => void) {
  const repositories = createInMemoryCloudIdentityRepositories({ beforeMutation });
  const counters: Record<AnonymousAttemptIdKind, number> = {
    anonymousIdentity: 0,
    testAttempt: 0,
    answer: 0,
    resultSnapshot: 0,
  };
  let currentTime = CREATED_AT;
  const service = createAnonymousAttemptService({
    unitOfWork: repositories.unitOfWork,
    now: () => currentTime,
    anonymousIdentityExpiresAt: () => EXPIRES_AT,
    nextId(kind) {
      counters[kind] += 1;
      const prefix: Record<AnonymousAttemptIdKind, string> = {
        anonymousIdentity: 'anon',
        testAttempt: 'attempt',
        answer: 'answer',
        resultSnapshot: 'snapshot',
      };
      return `${prefix[kind]}-${counters[kind]}`;
    },
  });

  return {
    repositories,
    service,
    setTime(value: string) {
      currentTime = value;
    },
  };
}

type Harness = ReturnType<typeof createHarness>;

async function createIdentityAndAttempt(harness: Harness) {
  const identity = await harness.service.createAnonymousIdentity();
  const attempt = await harness.service.startAnonymousAttempt({
    anonymousIdentityId: identity.id,
  });
  return { identity, attempt };
}

async function saveProfile(
  harness: Harness,
  anonymousIdentityId: string,
  attemptId: string,
  optionIds: readonly string[],
) {
  const saved = [];
  for (const [index, optionId] of optionIds.entries()) {
    const question = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[index];
    saved.push(
      await harness.service.saveAnonymousAnswer({
        anonymousIdentityId,
        attemptId,
        questionId: question.questionId,
        optionId,
      }),
    );
  }
  return saved;
}

function deterministicEvidence(snapshot: ResultSnapshot) {
  return {
    testVersion: snapshot.testVersion,
    modelVersion: snapshot.modelVersion,
    resultTemplateVersion: snapshot.resultTemplateVersion,
    answerSetDigest: snapshot.answerSetDigest,
    rawDimensionScores: snapshot.rawDimensionScores,
    normalizedDimensionScores: snapshot.normalizedDimensionScores,
    localDimensionScores: snapshot.localDimensionScores,
    topMatches: snapshot.topMatches,
    finalCharacterId: snapshot.finalCharacterId,
    matchScore: snapshot.matchScore,
    resultContentSnapshot: snapshot.resultContentSnapshot,
  };
}

describe('Gate 3C-2A anonymous attempt application layer', () => {
  let harness: Harness;

  beforeEach(() => {
    harness = createHarness();
  });

  it('creates an active AnonymousIdentity with application-issued lifecycle values', async () => {
    await expect(harness.service.createAnonymousIdentity()).resolves.toEqual({
      id: 'anon-1',
      status: 'active',
      createdAt: CREATED_AT,
      lastSeenAt: CREATED_AT,
      expiresAt: EXPIRES_AT,
    });
  });

  it('starts an active anonymous Three Kingdoms attempt with exact pinned versions and origin', async () => {
    const { identity, attempt } = await createIdentityAndAttempt(harness);

    expect(attempt).toMatchObject({
      id: 'attempt-1',
      worldId: FORMAL_THREE_KINGDOMS_CONTENT.versions.worldId,
      testId: FORMAL_THREE_KINGDOMS_CONTENT.versions.testId,
      testVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.testVersion,
      modelVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.modelVersion,
      resultTemplateVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.resultTemplateVersion,
      anonymousIdentityId: identity.id,
      userId: null,
      originAnonymousIdentityId: identity.id,
      ownershipClaimId: null,
      status: 'in_progress',
      locale: 'zh-CN',
      startedAt: CREATED_AT,
      completedAt: null,
    });
  });

  it('rejects a missing or inactive AnonymousIdentity before attempt creation', async () => {
    await expect(
      harness.service.startAnonymousAttempt({ anonymousIdentityId: 'anon-missing' }),
    ).rejects.toMatchObject({ code: 'ANONYMOUS_IDENTITY_NOT_FOUND' });

    const identity = await harness.service.createAnonymousIdentity();
    await harness.repositories.anonymousIdentities.setStatus(identity.id, 'expired');
    await expect(
      harness.service.startAnonymousAttempt({ anonymousIdentityId: identity.id }),
    ).rejects.toMatchObject({ code: 'ANONYMOUS_IDENTITY_INACTIVE' });
  });

  it('saves a valid answer and replaces it only while the attempt is in progress', async () => {
    const { identity, attempt } = await createIdentityAndAttempt(harness);
    const question = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[0];

    const first = await harness.service.saveAnonymousAnswer({
      anonymousIdentityId: identity.id,
      attemptId: attempt.id,
      questionId: question.questionId,
      optionId: question.options[0].optionId,
    });
    const replacement = await harness.service.saveAnonymousAnswer({
      anonymousIdentityId: identity.id,
      attemptId: attempt.id,
      questionId: question.questionId,
      optionId: question.options[2].optionId,
    });
    const resumed = await harness.service.getAnonymousAttempt({
      anonymousIdentityId: identity.id,
      attemptId: attempt.id,
    });

    expect(replacement).toMatchObject({
      id: first.id,
      optionId: question.options[2].optionId,
    });
    expect(resumed.answers).toEqual([replacement]);
  });

  it('rejects an option that belongs to a different question', async () => {
    const { identity, attempt } = await createIdentityAndAttempt(harness);
    const firstQuestion = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[0];
    const secondQuestion = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[1];

    await expect(
      harness.service.saveAnonymousAnswer({
        anonymousIdentityId: identity.id,
        attemptId: attempt.id,
        questionId: firstQuestion.questionId,
        optionId: secondQuestion.options[0].optionId,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_OPTION' });
  });

  it('rejects a question outside the pinned published test', async () => {
    const { identity, attempt } = await createIdentityAndAttempt(harness);

    await expect(
      harness.service.saveAnonymousAnswer({
        anonymousIdentityId: identity.id,
        attemptId: attempt.id,
        questionId: 'unknown-question',
        optionId: 'unknown-option',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_QUESTION' });
  });

  it('does not let another AnonymousIdentity read an attempt', async () => {
    const { attempt } = await createIdentityAndAttempt(harness);
    const otherIdentity = await harness.service.createAnonymousIdentity();

    await expect(
      harness.service.getAnonymousAttempt({
        anonymousIdentityId: otherIdentity.id,
        attemptId: attempt.id,
      }),
    ).rejects.toMatchObject({ code: 'ATTEMPT_OWNERSHIP_MISMATCH' });
  });

  it('never treats anonymous origin as authorization after current ownership changes', async () => {
    const { identity, attempt } = await createIdentityAndAttempt(harness);
    await harness.repositories.users.create({
      id: 'user-1',
      status: 'active',
      createdAt: CREATED_AT,
    });
    await harness.repositories.identityClaims.createCanonical({
      id: 'claim-1',
      anonymousIdentityId: identity.id,
      targetUserId: 'user-1',
      idempotencyKey: 'claim-request-1',
      requestFingerprint: 'claim-fingerprint-1',
      claimedAttemptCount: 1,
      completedAt: COMPLETED_AT,
    });
    const transferred = await harness.repositories.testAttempts.transferAnonymousOwnership({
      attemptId: attempt.id,
      expectedAnonymousIdentityId: identity.id,
      targetUserId: 'user-1',
      ownershipClaimId: 'claim-1',
    });

    expect(transferred.originAnonymousIdentityId).toBe(identity.id);
    await expect(
      harness.service.getAnonymousAttempt({
        anonymousIdentityId: identity.id,
        attemptId: attempt.id,
      }),
    ).rejects.toMatchObject({ code: 'ATTEMPT_OWNERSHIP_MISMATCH' });
  });

  it('returns a typed attempt-missing failure without repository details', async () => {
    const identity = await harness.service.createAnonymousIdentity();

    await expect(
      harness.service.getAnonymousAttempt({
        anonymousIdentityId: identity.id,
        attemptId: 'attempt-missing',
      }),
    ).rejects.toMatchObject({
      code: 'ATTEMPT_NOT_FOUND',
      message: 'Anonymous attempt is unavailable',
    });
  });

  it('rejects completion until all 12 required questions have valid answers', async () => {
    const { identity, attempt } = await createIdentityAndAttempt(harness);
    await saveProfile(harness, identity.id, attempt.id, ZHUGE_LIANG_PROFILE.optionIds.slice(0, 11));

    await expect(
      harness.service.completeAnonymousAttempt({
        anonymousIdentityId: identity.id,
        attemptId: attempt.id,
      }),
    ).rejects.toMatchObject({ code: 'INCOMPLETE_ANSWERS' });
  });

  it('completes a valid attempt with one schema-valid server-authoritative snapshot', async () => {
    const { identity, attempt } = await createIdentityAndAttempt(harness);
    const saved = await saveProfile(
      harness,
      identity.id,
      attempt.id,
      ZHUGE_LIANG_PROFILE.optionIds,
    );
    const expectedEngineResult = scoreAttempt({
      model: THREE_KINGDOMS_ENGINE_MODEL,
      answers: saved.map(({ questionId, optionId }) => ({ questionId, optionId })),
      testVersion: attempt.testVersion,
      modelVersion: attempt.modelVersion,
      topN: 5,
    });
    harness.setTime(COMPLETED_AT);
    const commandWithUntrustedResultFields = {
      anonymousIdentityId: identity.id,
      attemptId: attempt.id,
      finalCharacterId: 'client-chosen-character',
      matchScore: 0,
      rawDimensionScores: { clientControlled: true },
      topMatches: [{ characterId: 'client-chosen-character' }],
      resultContentSnapshot: { displayName: '客户端伪造结果' },
    };

    const completion = await harness.service.completeAnonymousAttempt(
      commandWithUntrustedResultFields,
    );
    const snapshots = await harness.repositories.resultSnapshots.findByAttemptId(attempt.id);
    const expectedCharacter = FORMAL_THREE_KINGDOMS_CONTENT.characters.find(
      (character) => character.characterId === expectedEngineResult.finalCharacterId,
    )!;

    expect(completion.outcome).toBe('completed');
    expect(completion.attempt).toMatchObject({ status: 'completed', completedAt: COMPLETED_AT });
    expect(snapshots).toEqual([completion.resultSnapshot]);
    expect(resultSnapshotV1Schema.parse(completion.resultSnapshot)).toEqual(
      completion.resultSnapshot,
    );
    expect(completion.resultSnapshot.finalCharacterId).toBe(expectedEngineResult.finalCharacterId);
    expect(completion.resultSnapshot.finalCharacterId).not.toBe('client-chosen-character');
    expect(completion.resultSnapshot.matchScore).toBe(expectedEngineResult.matchScore);
    expect(completion.resultSnapshot.matchScore).not.toBe(0);
    expect(completion.resultSnapshot.resultContentSnapshot).toEqual({
      schemaVersion: 1,
      locale: 'zh-CN',
      characterId: expectedCharacter.characterId,
      displayName: expectedCharacter.displayName,
      ...expectedCharacter.basicResult,
    });
    expect(completion.resultSnapshot.topMatches.entries.map((entry) => entry.distance)).toEqual(
      [...completion.resultSnapshot.topMatches.entries]
        .sort((left, right) =>
          left.distance === right.distance
            ? left.characterId < right.characterId
              ? -1
              : 1
            : left.distance - right.distance,
        )
        .map((entry) => entry.distance),
    );
  });

  it('rolls back attempt completion when ResultSnapshot append fails', async () => {
    let failSnapshotAppend = true;
    harness = createHarness((operation) => {
      if (operation === 'resultSnapshots.append' && failSnapshotAppend) {
        failSnapshotAppend = false;
        throw new Error('simulated snapshot append failure');
      }
    });
    const { identity, attempt } = await createIdentityAndAttempt(harness);
    await saveProfile(harness, identity.id, attempt.id, ZHUGE_LIANG_PROFILE.optionIds);
    harness.setTime(COMPLETED_AT);

    await expect(
      harness.service.completeAnonymousAttempt({
        anonymousIdentityId: identity.id,
        attemptId: attempt.id,
      }),
    ).rejects.toMatchObject({ code: 'REPOSITORY_INVARIANT_FAILURE' });

    await expect(harness.repositories.testAttempts.findById(attempt.id)).resolves.toMatchObject({
      status: 'in_progress',
      completedAt: null,
    });
    await expect(harness.repositories.resultSnapshots.findByAttemptId(attempt.id)).resolves.toEqual(
      [],
    );

    const retry = await harness.service.completeAnonymousAttempt({
      anonymousIdentityId: identity.id,
      attemptId: attempt.id,
    });
    expect(retry.outcome).toBe('completed');
    await expect(
      harness.repositories.resultSnapshots.findByAttemptId(attempt.id),
    ).resolves.toHaveLength(1);
  });

  it('produces a locked non-Zhuge golden result without fixture shortcuts', async () => {
    const { identity, attempt } = await createIdentityAndAttempt(harness);
    await saveProfile(harness, identity.id, attempt.id, LU_BU_PROFILE.optionIds);
    harness.setTime(COMPLETED_AT);

    const completion = await harness.service.completeAnonymousAttempt({
      anonymousIdentityId: identity.id,
      attemptId: attempt.id,
    });

    expect(completion.resultSnapshot.finalCharacterId).toBe('lv-bu');
    expect(completion.resultSnapshot.finalCharacterId).not.toBe('zhuge-liang');
  });

  it('produces identical score evidence and result content for identical answers and versions', async () => {
    const identity = await harness.service.createAnonymousIdentity();
    const firstAttempt = await harness.service.startAnonymousAttempt({
      anonymousIdentityId: identity.id,
    });
    const secondAttempt = await harness.service.startAnonymousAttempt({
      anonymousIdentityId: identity.id,
    });
    await saveProfile(harness, identity.id, firstAttempt.id, ZHUGE_LIANG_PROFILE.optionIds);
    await saveProfile(harness, identity.id, secondAttempt.id, ZHUGE_LIANG_PROFILE.optionIds);
    harness.setTime(COMPLETED_AT);

    const first = await harness.service.completeAnonymousAttempt({
      anonymousIdentityId: identity.id,
      attemptId: firstAttempt.id,
    });
    const second = await harness.service.completeAnonymousAttempt({
      anonymousIdentityId: identity.id,
      attemptId: secondAttempt.id,
    });

    expect(deterministicEvidence(second.resultSnapshot)).toEqual(
      deterministicEvidence(first.resultSnapshot),
    );
  });

  it('returns the canonical completed result without appending a second snapshot', async () => {
    const { identity, attempt } = await createIdentityAndAttempt(harness);
    for (let index = ZHUGE_LIANG_PROFILE.optionIds.length - 1; index >= 0; index -= 1) {
      const question = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[index];
      await harness.service.saveAnonymousAnswer({
        anonymousIdentityId: identity.id,
        attemptId: attempt.id,
        questionId: question.questionId,
        optionId: ZHUGE_LIANG_PROFILE.optionIds[index],
      });
    }
    harness.setTime(COMPLETED_AT);
    const first = await harness.service.completeAnonymousAttempt({
      anonymousIdentityId: identity.id,
      attemptId: attempt.id,
    });

    const duplicate = await harness.service.completeAnonymousAttempt({
      anonymousIdentityId: identity.id,
      attemptId: attempt.id,
    });
    const snapshots = await harness.repositories.resultSnapshots.findByAttemptId(attempt.id);

    expect(duplicate).toEqual({ ...first, outcome: 'already_completed' });
    expect(snapshots).toHaveLength(1);
  });

  it('rejects answer mutation after completion', async () => {
    const { identity, attempt } = await createIdentityAndAttempt(harness);
    await saveProfile(harness, identity.id, attempt.id, ZHUGE_LIANG_PROFILE.optionIds);
    harness.setTime(COMPLETED_AT);
    await harness.service.completeAnonymousAttempt({
      anonymousIdentityId: identity.id,
      attemptId: attempt.id,
    });
    const firstQuestion = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[0];

    await expect(
      harness.service.saveAnonymousAnswer({
        anonymousIdentityId: identity.id,
        attemptId: attempt.id,
        questionId: firstQuestion.questionId,
        optionId: firstQuestion.options[1].optionId,
      }),
    ).rejects.toMatchObject({ code: 'ATTEMPT_NOT_IN_PROGRESS' });
  });

  it('fails safely when an attempt pins an unresolvable published version', async () => {
    const identity = await harness.service.createAnonymousIdentity();
    const invalidAttempt: TestAttempt = {
      id: 'attempt-obsolete',
      worldId: FORMAL_THREE_KINGDOMS_CONTENT.versions.worldId,
      testId: FORMAL_THREE_KINGDOMS_CONTENT.versions.testId,
      testVersion: 'three-kingdoms-test-v0-obsolete',
      modelVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.modelVersion,
      resultTemplateVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.resultTemplateVersion,
      anonymousIdentityId: identity.id,
      userId: null,
      originAnonymousIdentityId: identity.id,
      ownershipClaimId: null,
      status: 'in_progress',
      locale: 'zh-CN',
      startedAt: CREATED_AT,
      completedAt: null,
    };
    await harness.repositories.testAttempts.create(invalidAttempt);

    await expect(
      harness.service.completeAnonymousAttempt({
        anonymousIdentityId: identity.id,
        attemptId: invalidAttempt.id,
      }),
    ).rejects.toMatchObject({ code: 'PUBLISHED_VERSION_UNRESOLVABLE' });
  });
});
