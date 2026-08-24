import { describe, expect, it } from 'vitest';
import {
  createMockAuthAdapter,
  createOpaqueTokenCodec,
  type AuthPrincipal,
  type OpaqueTokenCodec,
} from '../packages/auth/src';
import {
  createAnonymousAttemptService,
  createGuestSessionService,
  createIdentityClaimService,
  createInMemoryApplicationRateLimiter,
  FORMAL_THREE_KINGDOMS_CONTENT,
  type IdentityClaimCheckpoint,
} from '../packages/application/src';
import { createInMemoryCloudIdentityRepositories } from '../packages/database/src';
import type { TestAttempt } from '../packages/domain/src/cloud-identity';
import { GATE_3A_GOLDEN_PROFILES } from './gate-3a-three-kingdoms-helpers';

const CREATED_AT = '2026-08-23T04:00:00.000Z';
const LATER_AT = '2026-08-23T05:00:00.000Z';
const EXPIRES_AT = '2026-09-23T04:00:00.000Z';

function deterministicCodec(seed = 1): OpaqueTokenCodec {
  let issueCount = 0;
  return createOpaqueTokenCodec({
    keys: [{ version: 'test-key-v1', secret: 'test-only-hmac-key-material-32-bytes-minimum' }],
    activeKeyVersion: 'test-key-v1',
    randomBytes(size) {
      issueCount += 1;
      return Uint8Array.from({ length: size }, (_, index) => (seed + issueCount + index) % 256);
    },
  });
}

function createHarness(options: { failCheckpoint?: IdentityClaimCheckpoint } = {}) {
  const repositories = createInMemoryCloudIdentityRepositories();
  let currentTime = CREATED_AT;
  let id = 0;
  let checkpointFailed = false;
  const nextId = (kind: string) => `${kind}-${++id}`;
  const guestTokenCodec = deterministicCodec(10);
  const mockTokenCodec = deterministicCodec(80);
  const guestSessions = createGuestSessionService({
    unitOfWork: repositories.unitOfWork,
    tokenCodec: guestTokenCodec,
    now: () => currentTime,
    anonymousIdentityExpiresAt: () => EXPIRES_AT,
    credentialExpiresAt: () => EXPIRES_AT,
    nextId,
  });
  const attempts = createAnonymousAttemptService({
    unitOfWork: repositories.unitOfWork,
    now: () => currentTime,
    anonymousIdentityExpiresAt: () => EXPIRES_AT,
    nextId,
  });
  const mockAuth = createMockAuthAdapter({
    environment: 'test',
    unitOfWork: repositories.unitOfWork,
    tokenCodec: mockTokenCodec,
    now: () => currentTime,
    sessionExpiresAt: () => EXPIRES_AT,
    nextId,
  });
  const claims = createIdentityClaimService({
    unitOfWork: repositories.unitOfWork,
    guestSessions,
    now: () => currentTime,
    nextId,
    onCheckpoint(checkpoint) {
      if (checkpoint === options.failCheckpoint && !checkpointFailed) {
        checkpointFailed = true;
        throw new Error(`simulated ${checkpoint} failure`);
      }
    },
  });

  return {
    repositories,
    guestSessions,
    guestTokenCodec,
    attempts,
    mockAuth,
    claims,
    setTime(value: string) {
      currentTime = value;
    },
  };
}

type Harness = ReturnType<typeof createHarness>;

async function saveCompleteProfile(
  harness: Harness,
  anonymousIdentityId: string,
  attemptId: string,
) {
  const profile = GATE_3A_GOLDEN_PROFILES.find(
    (candidate) => candidate.intendedCharacterId === 'lv-bu',
  )!;
  for (const [index, optionId] of profile.optionIds.entries()) {
    const question = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[index];
    await harness.attempts.saveAnonymousAnswer({
      anonymousIdentityId,
      attemptId,
      questionId: question.questionId,
      optionId,
    });
  }
  harness.setTime(LATER_AT);
  return harness.attempts.completeAnonymousAttempt({ anonymousIdentityId, attemptId });
}

async function registerPrincipal(harness: Harness): Promise<AuthPrincipal> {
  return (await harness.mockAuth.register()).principal;
}

describe('Gate 3C-R1 opaque Guest Session credential', () => {
  it('issues at least 256 random bits and persists only an HMAC-SHA-256 digest', async () => {
    const harness = createHarness();
    const issued = await harness.guestSessions.issue();

    expect(Buffer.from(issued.rawToken, 'base64url')).toHaveLength(32);
    expect(issued.rawToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(issued.rawToken).not.toContain(issued.anonymousIdentity.id);
    expect(issued.credential.tokenHash).toMatch(/^hmac-sha256:test-key-v1:[a-f0-9]{64}$/);
    expect(issued.credential.tokenHash).not.toContain(issued.rawToken);
    await expect(
      harness.repositories.guestSessionCredentials.findByTokenHash(issued.rawToken),
    ).resolves.toBeUndefined();
    await expect(harness.guestSessions.resolve(issued.rawToken)).resolves.toMatchObject({
      anonymousIdentity: { id: issued.anonymousIdentity.id },
      credential: { id: issued.credential.id },
    });
  });

  it('rejects missing, malformed, unknown, expired, revoked, and inactive credentials', async () => {
    const harness = createHarness();
    const issued = await harness.guestSessions.issue();

    await expect(harness.guestSessions.resolve(undefined)).rejects.toMatchObject({
      code: 'GUEST_TOKEN_MISSING',
    });
    await expect(harness.guestSessions.resolve('not-a-token')).rejects.toMatchObject({
      code: 'GUEST_TOKEN_MALFORMED',
    });
    await expect(
      harness.guestSessions.resolve(deterministicCodec(140).issue()),
    ).rejects.toMatchObject({ code: 'GUEST_TOKEN_UNKNOWN' });

    harness.setTime(EXPIRES_AT);
    await expect(harness.guestSessions.resolve(issued.rawToken)).rejects.toMatchObject({
      code: 'GUEST_TOKEN_EXPIRED',
    });

    const revokedHarness = createHarness();
    const revoked = await revokedHarness.guestSessions.issue();
    await revokedHarness.repositories.guestSessionCredentials.revoke(
      revoked.credential.id,
      LATER_AT,
    );
    await expect(revokedHarness.guestSessions.resolve(revoked.rawToken)).rejects.toMatchObject({
      code: 'GUEST_TOKEN_REVOKED',
    });

    const inactiveHarness = createHarness();
    const inactive = await inactiveHarness.guestSessions.issue();
    await inactiveHarness.repositories.anonymousIdentities.setStatus(
      inactive.anonymousIdentity.id,
      'revoked',
    );
    await expect(inactiveHarness.guestSessions.resolve(inactive.rawToken)).rejects.toMatchObject({
      code: 'ANONYMOUS_IDENTITY_INACTIVE',
    });
  });

  it('rotates to a new opaque token and revokes the old credential', async () => {
    const harness = createHarness();
    const first = await harness.guestSessions.issue();
    const rotated = await harness.guestSessions.rotate(first.rawToken);

    expect(rotated.rawToken).not.toBe(first.rawToken);
    expect(rotated.anonymousIdentity.id).toBe(first.anonymousIdentity.id);
    await expect(harness.guestSessions.resolve(first.rawToken)).rejects.toMatchObject({
      code: 'GUEST_TOKEN_REVOKED',
    });
    await expect(harness.guestSessions.resolve(rotated.rawToken)).resolves.toMatchObject({
      credential: { id: rotated.credential.id },
    });
  });

  it('requires strong key material and never permits a sub-256-bit token configuration', () => {
    expect(() =>
      createOpaqueTokenCodec({
        keys: [{ version: 'v1', secret: 'too-short' }],
        activeKeyVersion: 'v1',
      }),
    ).toThrow(/256 bits/i);
    expect(() =>
      createOpaqueTokenCodec({
        keys: [{ version: 'v1', secret: 'test-only-hmac-key-material-32-bytes-minimum' }],
        activeKeyVersion: 'v1',
        tokenBytes: 31,
      }),
    ).toThrow(/256 bits/i);
  });
});

describe('Gate 3C-R1 development/test Mock Auth boundary', () => {
  it('creates a trusted active User/AuthIdentity principal and resolves only its opaque cookie', async () => {
    const harness = createHarness();
    const registration = await harness.mockAuth.register();

    expect(registration.principal.provider).toBe('mock');
    await expect(harness.mockAuth.resolve(registration.rawSessionToken)).resolves.toEqual(
      registration.principal,
    );
    await expect(harness.mockAuth.resolve(deterministicCodec(210).issue())).resolves.toBeNull();
    await expect(
      harness.repositories.users.findById(registration.principal.userId),
    ).resolves.toMatchObject({ status: 'active' });
    await expect(
      harness.repositories.authIdentities.findById(registration.principal.authIdentityId),
    ).resolves.toMatchObject({ provider: 'mock', disabledAt: null });
  });

  it('fails closed when Mock Auth is constructed for production', () => {
    const repositories = createInMemoryCloudIdentityRepositories();
    expect(() =>
      createMockAuthAdapter({
        environment: 'production',
        unitOfWork: repositories.unitOfWork,
        tokenCodec: deterministicCodec(),
        now: () => CREATED_AT,
        sessionExpiresAt: () => EXPIRES_AT,
        nextId: (kind) => kind,
      }),
    ).toThrow(/unavailable in production/i);
  });
});

describe('Gate 3C-R1 atomic and idempotent Guest to User claim', () => {
  it('transfers in-progress, completed, and retained abandoned attempts without changing history', async () => {
    const harness = createHarness();
    const issued = await harness.guestSessions.issue();
    const completedAttempt = await harness.attempts.startAnonymousAttempt({
      anonymousIdentityId: issued.anonymousIdentity.id,
    });
    const completion = await saveCompleteProfile(
      harness,
      issued.anonymousIdentity.id,
      completedAttempt.id,
    );
    const inProgress = await harness.attempts.startAnonymousAttempt({
      anonymousIdentityId: issued.anonymousIdentity.id,
    });
    const abandoned: TestAttempt = {
      ...inProgress,
      id: 'attempt-abandoned',
      status: 'abandoned',
    };
    await harness.repositories.testAttempts.create(abandoned);
    const beforeAnswers = await harness.repositories.answers.findByAttemptId(completedAttempt.id);
    const beforeSnapshot = completion.resultSnapshot;
    const beforeVersions = {
      testVersion: completion.attempt.testVersion,
      modelVersion: completion.attempt.modelVersion,
      resultTemplateVersion: completion.attempt.resultTemplateVersion,
    };
    const principal = await registerPrincipal(harness);

    const claim = await harness.claims.claimGuestHistory({
      principal,
      rawGuestToken: issued.rawToken,
      idempotencyKey: 'claim-request-valid-01',
    });

    expect(claim).toMatchObject({ outcome: 'claimed', claimedAttemptCount: 3 });
    const userAttempts = await harness.repositories.testAttempts.findByUserOwner(principal.userId);
    expect(userAttempts.map((attempt) => attempt.id).sort()).toEqual(
      ['attempt-abandoned', completedAttempt.id, inProgress.id].sort(),
    );
    expect(userAttempts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: completedAttempt.id,
          anonymousIdentityId: null,
          userId: principal.userId,
          originAnonymousIdentityId: issued.anonymousIdentity.id,
          ownershipClaimId: claim.claimId,
          ...beforeVersions,
        }),
      ]),
    );
    await expect(
      harness.repositories.testAttempts.findByAnonymousOwner(issued.anonymousIdentity.id),
    ).resolves.toEqual([]);
    await expect(
      harness.repositories.answers.findByAttemptId(completedAttempt.id),
    ).resolves.toEqual(beforeAnswers);
    await expect(
      harness.repositories.resultSnapshots.findByAttemptId(completedAttempt.id),
    ).resolves.toEqual([beforeSnapshot]);
  });

  it('supports zero attempts, repeated attempts, same-key retry, and same-user new-key retry', async () => {
    const zeroHarness = createHarness();
    const zeroGuest = await zeroHarness.guestSessions.issue();
    const zeroPrincipal = await registerPrincipal(zeroHarness);
    await expect(
      zeroHarness.claims.claimGuestHistory({
        principal: zeroPrincipal,
        rawGuestToken: zeroGuest.rawToken,
        idempotencyKey: 'claim-request-zero-01',
      }),
    ).resolves.toMatchObject({ outcome: 'claimed', claimedAttemptCount: 0 });

    const harness = createHarness();
    const guest = await harness.guestSessions.issue();
    await harness.attempts.startAnonymousAttempt({
      anonymousIdentityId: guest.anonymousIdentity.id,
    });
    await harness.attempts.startAnonymousAttempt({
      anonymousIdentityId: guest.anonymousIdentity.id,
    });
    const principal = await registerPrincipal(harness);
    const command = {
      principal,
      rawGuestToken: guest.rawToken,
      idempotencyKey: 'claim-request-retry-01',
    } as const;
    const first = await harness.claims.claimGuestHistory(command);
    const sameKey = await harness.claims.claimGuestHistory(command);
    const newKey = await harness.claims.claimGuestHistory({
      ...command,
      idempotencyKey: 'claim-request-retry-02',
    });

    expect(first).toMatchObject({ outcome: 'claimed', claimedAttemptCount: 2 });
    expect(sameKey).toEqual({ ...first, outcome: 'already_claimed' });
    expect(newKey).toEqual({ ...first, outcome: 'already_claimed' });
    await expect(
      harness.repositories.testAttempts.findByUserOwner(principal.userId),
    ).resolves.toHaveLength(2);
  });

  it('rejects idempotency-key reuse across guests and hides cross-user claim ownership', async () => {
    const harness = createHarness();
    const firstGuest = await harness.guestSessions.issue();
    const secondGuest = await harness.guestSessions.issue();
    const firstPrincipal = await registerPrincipal(harness);
    const secondPrincipal = await registerPrincipal(harness);
    await harness.claims.claimGuestHistory({
      principal: firstPrincipal,
      rawGuestToken: firstGuest.rawToken,
      idempotencyKey: 'claim-request-shared-01',
    });

    await expect(
      harness.claims.claimGuestHistory({
        principal: firstPrincipal,
        rawGuestToken: secondGuest.rawToken,
        idempotencyKey: 'claim-request-shared-01',
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
    await expect(
      harness.claims.claimGuestHistory({
        principal: secondPrincipal,
        rawGuestToken: firstGuest.rawToken,
        idempotencyKey: 'claim-request-cross-user',
      }),
    ).rejects.toMatchObject({
      code: 'CLAIM_CONFLICT',
      message: 'Claim is unavailable',
    });
  });

  it('rolls back the claim, ownership, identity status, and credential revocation together', async () => {
    const harness = createHarness({ failCheckpoint: 'attempt_transferred' });
    const guest = await harness.guestSessions.issue();
    const attempt = await harness.attempts.startAnonymousAttempt({
      anonymousIdentityId: guest.anonymousIdentity.id,
    });
    const principal = await registerPrincipal(harness);

    await expect(
      harness.claims.claimGuestHistory({
        principal,
        rawGuestToken: guest.rawToken,
        idempotencyKey: 'claim-request-rollback-01',
      }),
    ).rejects.toMatchObject({ code: 'TRANSIENT_FAILURE', retryable: true });

    await expect(
      harness.repositories.identityClaims.findByAnonymousIdentity(guest.anonymousIdentity.id),
    ).resolves.toBeUndefined();
    await expect(harness.repositories.testAttempts.findById(attempt.id)).resolves.toMatchObject({
      anonymousIdentityId: guest.anonymousIdentity.id,
      userId: null,
      ownershipClaimId: null,
    });
    await expect(
      harness.repositories.anonymousIdentities.findById(guest.anonymousIdentity.id),
    ).resolves.toMatchObject({ status: 'active' });
    await expect(
      harness.repositories.guestSessionCredentials.findById(guest.credential.id),
    ).resolves.toMatchObject({ revokedAt: null });

    await expect(
      harness.claims.claimGuestHistory({
        principal,
        rawGuestToken: guest.rawToken,
        idempotencyKey: 'claim-request-rollback-01',
      }),
    ).resolves.toMatchObject({ outcome: 'claimed', claimedAttemptCount: 1 });
  });

  it('revokes stale guest authority while preserving the narrow same-user claim retry', async () => {
    const harness = createHarness();
    const guest = await harness.guestSessions.issue();
    const attempt = await harness.attempts.startAnonymousAttempt({
      anonymousIdentityId: guest.anonymousIdentity.id,
    });
    const principal = await registerPrincipal(harness);
    const command = {
      principal,
      rawGuestToken: guest.rawToken,
      idempotencyKey: 'claim-request-revoked-01',
    } as const;
    const first = await harness.claims.claimGuestHistory(command);

    await expect(harness.guestSessions.resolve(guest.rawToken)).rejects.toMatchObject({
      code: 'GUEST_TOKEN_REVOKED',
    });
    await expect(
      harness.attempts.startAnonymousAttempt({ anonymousIdentityId: guest.anonymousIdentity.id }),
    ).rejects.toMatchObject({ code: 'ANONYMOUS_IDENTITY_INACTIVE' });
    await expect(
      harness.attempts.getAnonymousAttempt({
        anonymousIdentityId: guest.anonymousIdentity.id,
        attemptId: attempt.id,
      }),
    ).rejects.toMatchObject({ code: 'ATTEMPT_OWNERSHIP_MISMATCH' });
    await expect(harness.claims.claimGuestHistory(command)).resolves.toEqual({
      ...first,
      outcome: 'already_claimed',
    });
  });
});

describe('Gate 3C-R1 rate/abuse hook', () => {
  it('enforces deterministic per-operation limits and resets for test isolation', () => {
    const limiter = createInMemoryApplicationRateLimiter({
      limits: { guest_session_issuance: 1, answer_mutation: 1, claim_attempt: 1 },
    });
    limiter.consume('guest_session_issuance', 'browser-1');
    expect(() => limiter.consume('guest_session_issuance', 'browser-1')).toThrowError(
      expect.objectContaining({ code: 'RATE_LIMITED' }),
    );
    expect(() => limiter.consume('answer_mutation', 'browser-1')).not.toThrow();
    limiter.reset();
    expect(() => limiter.consume('guest_session_issuance', 'browser-1')).not.toThrow();
  });
});
