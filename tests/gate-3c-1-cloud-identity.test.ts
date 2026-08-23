import { beforeEach, describe, expect, it } from 'vitest';
import type {
  AnonymousIdentity,
  Answer,
  AuthIdentity,
  GuestSessionCredential,
  IdentityClaim,
  ResultSnapshot,
  TestAttempt,
  User,
} from '../packages/domain/src/cloud-identity';
import { createInMemoryCloudIdentityRepositories } from '../packages/database/src';
import {
  resultSnapshotV1Schema,
  testAttemptSchema,
  topMatchesV1Schema,
} from '../packages/schemas/src';

const CREATED_AT = '2026-08-23T00:00:00.000Z';
const LATER_AT = '2026-08-23T01:00:00.000Z';
const EXPIRES_AT = '2026-09-23T00:00:00.000Z';

function anonymousIdentity(
  id = 'anon-1',
  status: AnonymousIdentity['status'] = 'active',
): AnonymousIdentity {
  return {
    id,
    status,
    createdAt: CREATED_AT,
    lastSeenAt: CREATED_AT,
    expiresAt: EXPIRES_AT,
  };
}

function user(id = 'user-1'): User {
  return { id, status: 'active', createdAt: CREATED_AT };
}

function authIdentity(
  id = 'auth-1',
  userId = 'user-1',
  providerSubject = 'mock-subject-1',
): AuthIdentity {
  return {
    id,
    userId,
    provider: 'mock',
    providerSubject,
    verifiedAt: CREATED_AT,
    createdAt: CREATED_AT,
    disabledAt: null,
  };
}

function guestCredential(
  id = 'guest-session-1',
  anonymousIdentityId = 'anon-1',
  tokenHash = 'hmac-sha256:key-v1:digest-1',
): GuestSessionCredential {
  return {
    id,
    anonymousIdentityId,
    tokenHash,
    tokenHashKeyVersion: 'guest-token-key-v1',
    createdAt: CREATED_AT,
    lastUsedAt: CREATED_AT,
    expiresAt: EXPIRES_AT,
    revokedAt: null,
  };
}

function anonymousAttempt(id = 'attempt-anon-1', anonymousIdentityId = 'anon-1'): TestAttempt {
  return {
    id,
    worldId: 'three-kingdoms',
    testId: 'three-kingdoms-who-are-you',
    testVersion: 'three-kingdoms-test-v1-candidate',
    modelVersion: 'three-kingdoms-model-v1-candidate',
    resultTemplateVersion: 'three-kingdoms-basic-result-v1-candidate',
    anonymousIdentityId,
    userId: null,
    originAnonymousIdentityId: anonymousIdentityId,
    ownershipClaimId: null,
    status: 'in_progress',
    locale: 'zh-CN',
    startedAt: CREATED_AT,
    completedAt: null,
  };
}

function userAttempt(id = 'attempt-user-1', userId = 'user-1'): TestAttempt {
  return {
    ...anonymousAttempt(id),
    anonymousIdentityId: null,
    userId,
    originAnonymousIdentityId: null,
  };
}

function claimedAttempt(
  id = 'attempt-claimed-1',
  userId = 'user-1',
  anonymousIdentityId = 'anon-1',
  ownershipClaimId = 'claim-1',
): TestAttempt {
  return {
    ...userAttempt(id, userId),
    originAnonymousIdentityId: anonymousIdentityId,
    ownershipClaimId,
  };
}

function answer(
  id = 'answer-1',
  attemptId = 'attempt-anon-1',
  questionId = 'tk-v1-q01-border-fire',
  optionId = 'tk-v1-q01-a',
): Answer {
  return { id, attemptId, questionId, optionId, answeredAt: CREATED_AT };
}

function identityClaim(
  id = 'claim-1',
  anonymousIdentityId = 'anon-1',
  targetUserId = 'user-1',
  idempotencyKey = 'claim-request-1',
  requestFingerprint = 'claim-fingerprint-1',
): IdentityClaim {
  return {
    id,
    anonymousIdentityId,
    targetUserId,
    idempotencyKey,
    requestFingerprint,
    claimedAttemptCount: 1,
    completedAt: LATER_AT,
  };
}

function topMatch(rank = 1, characterId = 'zhuge-liang', similarity = 90) {
  return {
    rank,
    characterId,
    distance: 100 - similarity,
    similarity,
    participatingDimensions: ['risk'],
    closestDimensions: ['risk'],
    largestGaps: ['risk'],
    dimensionContributions: [
      {
        dimensionId: 'risk',
        scope: 'global',
        userValue: 40,
        characterValue: 50,
        absoluteDifference: 10,
        weight: 1,
        weightedContribution: 100,
      },
    ],
  } as const;
}

function resultSnapshot(
  id = 'snapshot-1',
  attemptId = 'attempt-anon-1',
  supersedesResultSnapshotId: string | null = null,
): ResultSnapshot {
  return resultSnapshotV1Schema.parse({
    schemaVersion: 1,
    id,
    attemptId,
    testVersion: 'three-kingdoms-test-v1-candidate',
    modelVersion: 'three-kingdoms-model-v1-candidate',
    resultTemplateVersion: 'three-kingdoms-basic-result-v1-candidate',
    answerSetDigest: 'sha256:answers-v1',
    rawDimensionScores: {
      schemaVersion: 1,
      entries: [
        {
          dimensionId: 'risk',
          raw: 2,
          possibleMin: -10,
          possibleMax: 10,
          coverage: 1,
          measured: true,
        },
      ],
    },
    normalizedDimensionScores: {
      schemaVersion: 1,
      entries: [{ dimensionId: 'risk', normalized: 60, coverage: 1, measured: true }],
    },
    localDimensionScores: {
      schemaVersion: 1,
      entries: [
        {
          dimensionId: 'strategyVsForce',
          raw: 4,
          possibleMin: -20,
          possibleMax: 20,
          normalized: 60,
          coverage: 1,
          measured: true,
        },
      ],
    },
    topMatches: { schemaVersion: 1, entries: [topMatch()] },
    finalCharacterId: 'zhuge-liang',
    matchScore: 90,
    resultContentSnapshot: {
      schemaVersion: 1,
      locale: 'zh-CN',
      characterId: 'zhuge-liang',
      displayName: '诸葛亮',
      fourKeywords: ['洞察全局', '谋定后动', '秩序感', '逆风沉着'],
      oneLineResult: '在这次乱世选择里，你更接近先看全局、再稳稳落子的诸葛亮。',
      threeReasons: [
        '你倾向先辨信息与约束，再决定落子。',
        '面对压力，你更愿意用秩序和预案守住局面。',
        '比起正面压迫，你更常借谋略改变胜负条件。',
      ],
    },
    supersedesResultSnapshotId,
    createdAt: LATER_AT,
  });
}

describe('Gate 3C-1 cloud identity runtime contracts', () => {
  it('accepts an anonymous-owned attempt', () => {
    expect(testAttemptSchema.parse(anonymousAttempt())).toEqual(anonymousAttempt());
  });

  it('accepts a user-owned attempt', () => {
    expect(testAttemptSchema.parse(userAttempt())).toEqual(userAttempt());
  });

  it('rejects an attempt with both current owners set', () => {
    expect(() =>
      testAttemptSchema.parse({
        ...anonymousAttempt(),
        userId: 'user-1',
      }),
    ).toThrow(/exactly one current owner/i);
  });

  it('rejects an attempt with both current owners null', () => {
    expect(() =>
      testAttemptSchema.parse({
        ...anonymousAttempt(),
        anonymousIdentityId: null,
        userId: null,
      }),
    ).toThrow(/exactly one current owner/i);
  });

  it('rejects an anonymous-owned attempt whose origin does not match its owner', () => {
    expect(() =>
      testAttemptSchema.parse({
        ...anonymousAttempt(),
        originAnonymousIdentityId: 'anon-other',
      }),
    ).toThrow(/anonymous origin/i);
  });

  it('accepts valid claimed-attempt provenance fields', () => {
    expect(testAttemptSchema.parse(claimedAttempt())).toEqual(claimedAttempt());
  });
});

describe('Gate 3C-1 versioned ResultSnapshot schemas', () => {
  it('keeps the existing valid V1 snapshot accepted', () => {
    const snapshot = resultSnapshot();

    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.rawDimensionScores.entries[0].raw).toBe(2);
    expect(snapshot.normalizedDimensionScores.entries[0].normalized).toBe(60);
    expect(snapshot.localDimensionScores.entries[0].dimensionId).toBe('strategyVsForce');
    expect(snapshot.topMatches.entries[0]).toMatchObject({
      rank: 1,
      characterId: 'zhuge-liang',
      similarity: 90,
    });
    expect(snapshot.resultContentSnapshot.fourKeywords).toHaveLength(4);
  });

  it('rejects an unmeasured raw dimension with a non-zero raw value or range', () => {
    const valid = resultSnapshot();

    expect(() =>
      resultSnapshotV1Schema.parse({
        ...valid,
        rawDimensionScores: {
          ...valid.rawDimensionScores,
          entries: [
            {
              ...valid.rawDimensionScores.entries[0],
              raw: 1,
              possibleMin: 0,
              possibleMax: 0,
              coverage: 0,
              measured: false,
            },
          ],
        },
        normalizedDimensionScores: {
          ...valid.normalizedDimensionScores,
          entries: [
            {
              ...valid.normalizedDimensionScores.entries[0],
              normalized: 50,
              coverage: 0,
              measured: false,
            },
          ],
        },
      }),
    ).toThrow(/unmeasured.*zero/i);
    expect(() =>
      resultSnapshotV1Schema.parse({
        ...valid,
        rawDimensionScores: {
          ...valid.rawDimensionScores,
          entries: [
            {
              ...valid.rawDimensionScores.entries[0],
              raw: 0,
              possibleMin: -1,
              possibleMax: 1,
              coverage: 0,
              measured: false,
            },
          ],
        },
        normalizedDimensionScores: {
          ...valid.normalizedDimensionScores,
          entries: [
            {
              ...valid.normalizedDimensionScores.entries[0],
              normalized: 50,
              coverage: 0,
              measured: false,
            },
          ],
        },
      }),
    ).toThrow(/unmeasured.*zero/i);
  });

  it('rejects an unmeasured normalized dimension whose neutral value is not 50', () => {
    const valid = resultSnapshot();

    expect(() =>
      resultSnapshotV1Schema.parse({
        ...valid,
        rawDimensionScores: {
          ...valid.rawDimensionScores,
          entries: [
            {
              ...valid.rawDimensionScores.entries[0],
              raw: 0,
              possibleMin: 0,
              possibleMax: 0,
              coverage: 0,
              measured: false,
            },
          ],
        },
        normalizedDimensionScores: {
          ...valid.normalizedDimensionScores,
          entries: [
            {
              ...valid.normalizedDimensionScores.entries[0],
              normalized: 49,
              coverage: 0,
              measured: false,
            },
          ],
        },
      }),
    ).toThrow(/unmeasured.*50/i);
  });

  it('rejects a raw and normalized measured-state mismatch', () => {
    const valid = resultSnapshot();

    expect(() =>
      resultSnapshotV1Schema.parse({
        ...valid,
        normalizedDimensionScores: {
          ...valid.normalizedDimensionScores,
          entries: [
            {
              ...valid.normalizedDimensionScores.entries[0],
              normalized: 50,
              coverage: 0,
              measured: false,
            },
          ],
        },
      }),
    ).toThrow(/measured.*match/i);
  });

  it('rejects a raw and normalized coverage mismatch', () => {
    const valid = resultSnapshot();

    expect(() =>
      resultSnapshotV1Schema.parse({
        ...valid,
        normalizedDimensionScores: {
          ...valid.normalizedDimensionScores,
          entries: [
            {
              ...valid.normalizedDimensionScores.entries[0],
              coverage: 0.5,
            },
          ],
        },
      }),
    ).toThrow(/coverage.*match/i);
  });

  it('rejects a measured dimension with zero theoretical span', () => {
    const valid = resultSnapshot();

    expect(() =>
      resultSnapshotV1Schema.parse({
        ...valid,
        rawDimensionScores: {
          ...valid.rawDimensionScores,
          entries: [
            {
              ...valid.rawDimensionScores.entries[0],
              raw: 0,
              possibleMin: 0,
              possibleMax: 0,
            },
          ],
        },
      }),
    ).toThrow(/measured.*greater than possibleMin/i);
  });

  it('applies the same zero and neutral-50 rules to unmeasured local dimensions', () => {
    const valid = resultSnapshot();
    const local = valid.localDimensionScores.entries[0];

    expect(() =>
      resultSnapshotV1Schema.parse({
        ...valid,
        localDimensionScores: {
          ...valid.localDimensionScores,
          entries: [
            {
              ...local,
              raw: 1,
              possibleMin: -1,
              possibleMax: 1,
              normalized: 50,
              coverage: 0,
              measured: false,
            },
          ],
        },
      }),
    ).toThrow(/unmeasured.*zero/i);
    expect(() =>
      resultSnapshotV1Schema.parse({
        ...valid,
        localDimensionScores: {
          ...valid.localDimensionScores,
          entries: [
            {
              ...local,
              raw: 0,
              possibleMin: 0,
              possibleMax: 0,
              normalized: 49,
              coverage: 0,
              measured: false,
            },
          ],
        },
      }),
    ).toThrow(/unmeasured.*50/i);
  });

  it('rejects NaN and Infinity in persisted scores', () => {
    const valid = resultSnapshot();

    expect(() =>
      resultSnapshotV1Schema.parse({
        ...valid,
        rawDimensionScores: {
          ...valid.rawDimensionScores,
          entries: [{ ...valid.rawDimensionScores.entries[0], raw: Number.NaN }],
        },
      }),
    ).toThrow(/finite number/i);
    expect(() =>
      resultSnapshotV1Schema.parse({
        ...valid,
        topMatches: {
          ...valid.topMatches,
          entries: [{ ...valid.topMatches.entries[0], similarity: Number.POSITIVE_INFINITY }],
        },
      }),
    ).toThrow(/finite number/i);
  });

  it('rejects malformed top-match ranks', () => {
    expect(() =>
      topMatchesV1Schema.parse({
        schemaVersion: 1,
        entries: [topMatch(1, 'zhuge-liang', 80), topMatch(3, 'cao-cao', 90)],
      }),
    ).toThrow(/rank/i);
  });

  it('rejects similarity-descending matches when their distance order is wrong', () => {
    expect(() =>
      topMatchesV1Schema.parse({
        schemaVersion: 1,
        entries: [
          { ...topMatch(1, 'zhuge-liang', 90), distance: 20 },
          { ...topMatch(2, 'cao-cao', 80), distance: 10 },
        ],
      }),
    ).toThrow(/deterministic order/i);
  });

  it('uses characterId lexical ascending as the equal-distance tie-breaker', () => {
    const lexicalOrder = [topMatch(1, 'cao-cao', 90), topMatch(2, 'zhuge-liang', 90)];

    expect(
      topMatchesV1Schema
        .parse({ schemaVersion: 1, entries: lexicalOrder })
        .entries.map((entry) => entry.characterId),
    ).toEqual(['cao-cao', 'zhuge-liang']);
    expect(() =>
      topMatchesV1Schema.parse({
        schemaVersion: 1,
        entries: [lexicalOrder[1], lexicalOrder[0]].map((entry, index) => ({
          ...entry,
          rank: index + 1,
        })),
      }),
    ).toThrow(/deterministic order/i);
  });
});

describe('Gate 3C-1 deterministic in-memory repositories', () => {
  let repositories: ReturnType<typeof createInMemoryCloudIdentityRepositories>;

  beforeEach(async () => {
    repositories = createInMemoryCloudIdentityRepositories();
    await repositories.anonymousIdentities.create(anonymousIdentity());
    await repositories.users.create(user());
  });

  it('resolves only stored Guest Session credential digests', async () => {
    await repositories.guestSessionCredentials.create(guestCredential());

    await expect(
      repositories.guestSessionCredentials.findByTokenHash('hmac-sha256:key-v1:digest-1'),
    ).resolves.toMatchObject({ id: 'guest-session-1', anonymousIdentityId: 'anon-1' });
    await expect(
      repositories.guestSessionCredentials.findByTokenHash('raw-secret-token'),
    ).resolves.toBeUndefined();
  });

  it('rejects duplicate entity IDs and invalid references', async () => {
    await expect(repositories.users.create(user())).rejects.toMatchObject({
      code: 'DUPLICATE_ENTITY_ID',
    });
    await expect(
      repositories.testAttempts.create(anonymousAttempt('attempt-missing-owner', 'anon-missing')),
    ).rejects.toMatchObject({ code: 'REFERENCE_NOT_FOUND' });
  });

  it('enforces unique AuthIdentity provider subjects', async () => {
    await repositories.authIdentities.create(authIdentity());

    await expect(
      repositories.authIdentities.create(authIdentity('auth-2', 'user-1')),
    ).rejects.toMatchObject({ code: 'DUPLICATE_AUTH_SUBJECT' });
  });

  it('creates and updates only in-progress attempts without changing pinned identity fields', async () => {
    const attempt = anonymousAttempt();
    await repositories.testAttempts.create(attempt);

    const updated = await repositories.testAttempts.updateInProgress({
      ...attempt,
      locale: 'zh-Hans-CN',
    });
    expect(updated.locale).toBe('zh-Hans-CN');

    await expect(
      repositories.testAttempts.updateInProgress({
        ...attempt,
        testVersion: 'different-test-version',
      }),
    ).rejects.toMatchObject({ code: 'IMMUTABLE_ATTEMPT_FIELD' });
  });

  it('rejects duplicate Answer questions but permits explicit replacement while in progress', async () => {
    await repositories.testAttempts.create(anonymousAttempt());
    await repositories.answers.create(answer());

    await expect(
      repositories.answers.create(answer('answer-2', 'attempt-anon-1')),
    ).rejects.toMatchObject({ code: 'DUPLICATE_ANSWER' });

    const replaced = await repositories.answers.replaceInProgress(
      'attempt-anon-1',
      'tk-v1-q01-border-fire',
      'tk-v1-q01-c',
      LATER_AT,
    );
    expect(replaced).toMatchObject({ id: 'answer-1', optionId: 'tk-v1-q01-c' });
  });

  it('rejects Answer mutation after attempt completion', async () => {
    await repositories.testAttempts.create(anonymousAttempt());
    await repositories.answers.create(answer());
    await repositories.testAttempts.complete('attempt-anon-1', LATER_AT);

    await expect(
      repositories.answers.replaceInProgress(
        'attempt-anon-1',
        'tk-v1-q01-border-fire',
        'tk-v1-q01-b',
        LATER_AT,
      ),
    ).rejects.toMatchObject({ code: 'ATTEMPT_NOT_IN_PROGRESS' });
    await expect(
      repositories.answers.create(
        answer('answer-2', 'attempt-anon-1', 'tk-v1-q02-alliance-table', 'tk-v1-q02-a'),
      ),
    ).rejects.toMatchObject({ code: 'ATTEMPT_NOT_IN_PROGRESS' });
  });

  it('keeps ResultSnapshot append-only and does not expose stored objects to mutation', async () => {
    const completedAttempt: TestAttempt = {
      ...anonymousAttempt(),
      status: 'completed',
      completedAt: LATER_AT,
    };
    await repositories.testAttempts.create(completedAttempt);

    const first = resultSnapshot();
    await repositories.resultSnapshots.append(first);
    (first.rawDimensionScores.entries[0] as { raw: number }).raw = 99;

    const second = resultSnapshot('snapshot-2', 'attempt-anon-1', 'snapshot-1');
    await repositories.resultSnapshots.append(second);
    const stored = await repositories.resultSnapshots.findByAttemptId('attempt-anon-1');

    expect(stored).toHaveLength(2);
    expect(stored[0].rawDimensionScores.entries[0].raw).toBe(2);
    expect(stored[0].supersedesResultSnapshotId).toBeNull();
    expect(stored[1].supersedesResultSnapshotId).toBe('snapshot-1');
    expect(repositories.resultSnapshots).not.toHaveProperty('update');
    expect(repositories.resultSnapshots).not.toHaveProperty('delete');
  });

  it('resolves duplicate successful IdentityClaim requests canonically', async () => {
    const first = await repositories.identityClaims.createCanonical(identityClaim());
    const duplicate = await repositories.identityClaims.createCanonical(identityClaim());
    const sameUserNewKey = await repositories.identityClaims.createCanonical(
      identityClaim('claim-2', 'anon-1', 'user-1', 'claim-request-2'),
    );

    expect(first.outcome).toBe('claimed');
    expect(duplicate).toEqual({ claim: first.claim, outcome: 'already_claimed' });
    expect(sameUserNewKey).toEqual({ claim: first.claim, outcome: 'already_claimed' });
    await expect(
      repositories.identityClaims.findByUserAndIdempotencyKey('user-1', 'claim-request-2'),
    ).resolves.toEqual(first.claim);
  });

  it('rejects idempotency-key reuse and cross-user claim conflicts', async () => {
    await repositories.users.create(user('user-2'));
    await repositories.anonymousIdentities.create(anonymousIdentity('anon-2'));
    await repositories.identityClaims.createCanonical(identityClaim());

    await expect(
      repositories.identityClaims.createCanonical(
        identityClaim('claim-2', 'anon-2', 'user-1', 'claim-request-1', 'different-fingerprint'),
      ),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    await expect(
      repositories.identityClaims.createCanonical(
        identityClaim('claim-3', 'anon-1', 'user-2', 'claim-request-3'),
      ),
    ).rejects.toMatchObject({ code: 'CLAIM_CONFLICT' });
  });

  it('keeps repeated attempts for the same test/version as separate records', async () => {
    await repositories.testAttempts.create(anonymousAttempt('attempt-1'));
    await repositories.testAttempts.create(anonymousAttempt('attempt-2'));

    const attempts = await repositories.testAttempts.findByAnonymousOwner('anon-1');
    expect(attempts.map((attempt) => attempt.id)).toEqual(['attempt-1', 'attempt-2']);
  });

  it('does not expose user-owned attempts through anonymous current-owner lookup', async () => {
    await repositories.testAttempts.create(userAttempt());

    await expect(repositories.testAttempts.findByAnonymousOwner('anon-1')).resolves.toEqual([]);
    await expect(repositories.testAttempts.findByUserOwner('user-1')).resolves.toHaveLength(1);
  });

  it('never treats originAnonymousIdentityId as current ownership', async () => {
    await repositories.testAttempts.create(anonymousAttempt('attempt-claimed-1'));
    await repositories.identityClaims.createCanonical(identityClaim());
    const transferred = await repositories.testAttempts.transferAnonymousOwnership({
      attemptId: 'attempt-claimed-1',
      expectedAnonymousIdentityId: 'anon-1',
      targetUserId: 'user-1',
      ownershipClaimId: 'claim-1',
    });

    expect(transferred).toMatchObject({
      anonymousIdentityId: null,
      userId: 'user-1',
      originAnonymousIdentityId: 'anon-1',
      ownershipClaimId: 'claim-1',
    });

    await expect(repositories.testAttempts.findByAnonymousOwner('anon-1')).resolves.toEqual([]);
    await expect(repositories.testAttempts.findByUserOwner('user-1')).resolves.toMatchObject([
      { id: 'attempt-claimed-1', originAnonymousIdentityId: 'anon-1' },
    ]);
  });

  it('resets deterministically for test isolation', async () => {
    await repositories.testAttempts.create(anonymousAttempt());
    repositories.reset();

    await expect(repositories.testAttempts.findById('attempt-anon-1')).resolves.toBeUndefined();
    await expect(repositories.anonymousIdentities.findById('anon-1')).resolves.toBeUndefined();

    await repositories.anonymousIdentities.create(anonymousIdentity());
    await repositories.users.create(user());
    await repositories.testAttempts.create(anonymousAttempt());
    await expect(repositories.testAttempts.findByAnonymousOwner('anon-1')).resolves.toHaveLength(1);
  });
});
