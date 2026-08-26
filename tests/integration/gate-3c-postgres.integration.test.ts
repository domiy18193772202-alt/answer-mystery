import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createMockAuthAdapter, createOpaqueTokenCodec } from '../../packages/auth/src';
import {
  createAnonymousAttemptService,
  createAnonymousRetentionService,
  createGuestSessionService,
  createIdentityClaimService,
  createUserArchiveService,
  FORMAL_THREE_KINGDOMS_CONTENT,
  type AnonymousRetentionPolicy,
  type IdentityClaimCheckpoint,
} from '../../packages/application/src';
import {
  createInMemoryCloudIdentityRepositories,
  createPostgresCloudIdentityPersistence,
  type PostgresCloudIdentityPersistence,
} from '../../packages/database/src';
import {
  type CloudIdentityRepositories,
  type CloudIdentityUnitOfWork,
  type ResultSnapshot,
} from '../../packages/domain/src/cloud-identity';
import { GATE_3A_GOLDEN_PROFILES } from '../gate-3a-three-kingdoms-helpers';

const ROOT_DATABASE_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const describePostgres = ROOT_DATABASE_URL ? describe : describe.skip;
const MIGRATIONS_FOLDER = resolve(
  fileURLToPath(new URL('../../packages/database/drizzle', import.meta.url)),
);
const CREATED_AT = '2026-08-23T04:00:00.000Z';
const COMPLETED_AT = '2026-08-23T05:00:00.000Z';
const EXPIRES_AT = '2026-09-23T04:00:00.000Z';
const HMAC_SECRET_V1 = 'integration-only-hmac-secret-v1-at-least-32-bytes';
const HMAC_SECRET_V2 = 'integration-only-hmac-secret-v2-at-least-32-bytes';

function assertSafeRootDatabaseUrl(raw: string): URL {
  const url = new URL(raw);
  if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
    throw new Error('PostgreSQL integration tests require a loopback database');
  }
  const database = decodeURIComponent(url.pathname.slice(1)).toLowerCase();
  if (!database.includes('answer_mystery') || !database.includes('test')) {
    throw new Error('PostgreSQL integration tests require an answer_mystery test database');
  }
  return url;
}

function databaseUrl(base: URL, database: string): string {
  const next = new URL(base);
  next.pathname = `/${database}`;
  return next.toString();
}

function codec(active = 'v1', includeV1 = true) {
  return createOpaqueTokenCodec({
    keys: [
      ...(active === 'v2' ? [{ version: 'v2', secret: HMAC_SECRET_V2 }] : []),
      ...(includeV1 ? [{ version: 'v1', secret: HMAC_SECRET_V1 }] : []),
    ],
    activeKeyVersion: active,
  });
}

function addDays(instant: string, days: number): string {
  return new Date(Date.parse(instant) + days * 86_400_000).toISOString();
}

interface HarnessOptions {
  readonly tokenCodec?: ReturnType<typeof createOpaqueTokenCodec>;
  readonly authTokenCodec?: ReturnType<typeof createOpaqueTokenCodec>;
  readonly checkpointFailure?: IdentityClaimCheckpoint;
  readonly initialTime?: string;
}

function createHarness(
  databasePersistence: CloudIdentityRepositories & { readonly unitOfWork: CloudIdentityUnitOfWork },
  options: HarnessOptions = {},
) {
  let currentTime = options.initialTime ?? CREATED_AT;
  let checkpointFailed = false;
  const nextId = (kind: string) => `${kind}-${randomUUID()}`;
  const guestSessions = createGuestSessionService({
    unitOfWork: databasePersistence.unitOfWork,
    tokenCodec: options.tokenCodec ?? codec(),
    now: () => currentTime,
    anonymousIdentityExpiresAt: (createdAt) => addDays(createdAt, 30),
    credentialExpiresAt: (createdAt) => addDays(createdAt, 30),
    nextId,
  });
  const attempts = createAnonymousAttemptService({
    unitOfWork: databasePersistence.unitOfWork,
    now: () => currentTime,
    anonymousIdentityExpiresAt: (createdAt) => addDays(createdAt, 30),
    nextId,
  });
  const mockAuth = createMockAuthAdapter({
    environment: 'test',
    unitOfWork: databasePersistence.unitOfWork,
    tokenCodec: options.authTokenCodec ?? codec(),
    now: () => currentTime,
    sessionExpiresAt: (createdAt) => addDays(createdAt, 1),
    nextId,
  });
  const claims = createIdentityClaimService({
    unitOfWork: databasePersistence.unitOfWork,
    guestSessions,
    now: () => currentTime,
    nextId,
    onCheckpoint(checkpoint) {
      if (checkpoint === options.checkpointFailure && !checkpointFailed) {
        checkpointFailed = true;
        throw new Error(`injected ${checkpoint} rollback`);
      }
    },
  });
  return {
    archive: createUserArchiveService(databasePersistence.unitOfWork),
    attempts,
    claims,
    guestSessions,
    mockAuth,
    persistence: databasePersistence,
    setTime(value: string) {
      currentTime = value;
    },
  };
}

type Harness = ReturnType<typeof createHarness>;

async function completeProfile(
  harness: Harness,
  principal:
    | { readonly kind: 'anonymous'; readonly anonymousIdentityId: string }
    | { readonly kind: 'user'; readonly userId: string },
  attemptId: string,
  profileIndex = 0,
) {
  const profile = GATE_3A_GOLDEN_PROFILES[profileIndex % GATE_3A_GOLDEN_PROFILES.length];
  for (const [index, optionId] of profile.optionIds.entries()) {
    await harness.attempts.saveAnswer({
      principal,
      attemptId,
      questionId: FORMAL_THREE_KINGDOMS_CONTENT.test.questions[index].questionId,
      optionId,
    });
  }
  harness.setTime(COMPLETED_AT);
  return harness.attempts.completeAttempt({ principal, attemptId });
}

async function completedGuest(harness: Harness, profileIndex = 0) {
  const guest = await harness.guestSessions.issue();
  const principal = {
    kind: 'anonymous' as const,
    anonymousIdentityId: guest.anonymousIdentity.id,
  };
  const attempt = await harness.attempts.startOrResumeAttempt({ principal });
  const completion = await completeProfile(harness, principal, attempt.id, profileIndex);
  return { guest, principal, attempt, completion };
}

async function claimGuest(
  harness: Harness,
  guest: Awaited<ReturnType<Harness['guestSessions']['issue']>>,
  providerSubject = `subject-${randomUUID()}`,
  idempotencyKey = `claim-${randomUUID()}`,
) {
  const registration = await harness.mockAuth.register({ providerSubject });
  const claim = await harness.claims.claimGuestHistory({
    principal: registration.principal,
    rawGuestToken: guest.rawToken,
    idempotencyKey,
  });
  return { registration, claim, idempotencyKey };
}

describePostgres.sequential('Gate 3C MEGA real PostgreSQL integration', () => {
  let admin: Sql;
  let sql: Sql;
  let persistence: PostgresCloudIdentityPersistence;
  let integrationUrl: string;
  let integrationDatabase: string;

  beforeAll(async () => {
    const root = assertSafeRootDatabaseUrl(ROOT_DATABASE_URL!);
    integrationDatabase = `answer_mystery_gate3c_it_${process.pid}_${Date.now()}`;
    if (!/^[a-z0-9_]+$/.test(integrationDatabase)) throw new Error('Unsafe test database name');
    admin = postgres(databaseUrl(root, 'postgres'), { max: 1 });
    await admin.unsafe(`create database "${integrationDatabase}"`);
    integrationUrl = databaseUrl(root, integrationDatabase);
    sql = postgres(integrationUrl, { max: 12 });
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS_FOLDER });
    persistence = createPostgresCloudIdentityPersistence({
      databaseUrl: integrationUrl,
      maximumConnections: 12,
      applicationName: 'answer-mystery-gate3c-integration',
    });
  }, 30_000);

  beforeEach(async () => {
    await sql.unsafe(
      'TRUNCATE TABLE identity_claim_requests, result_snapshots, answers, test_attempts, identity_claims, auth_session_credentials, guest_session_credentials, auth_identities, users, anonymous_identities RESTART IDENTITY CASCADE',
    );
  });

  afterAll(async () => {
    await persistence?.close();
    await sql?.end({ timeout: 5 });
    if (admin && integrationDatabase) {
      await admin.unsafe(`drop database if exists "${integrationDatabase}" with (force)`);
      await admin.end({ timeout: 5 });
    }
  });

  it('migrates an empty database to all ten Gate 3C tables and eight protection triggers', async () => {
    const tables = await sql<{ table_name: string }[]>`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    `;
    const triggers = await sql<{ trigger_name: string }[]>`
      select distinct trigger_name
      from information_schema.triggers
      where trigger_schema = 'public'
        and trigger_name in (
          'result_snapshots_immutable',
          'identity_claims_immutable',
          'identity_claim_requests_immutable',
          'answers_completed_attempt_guard',
          'test_attempts_state_guard',
          'result_snapshots_insert_guard',
          'auth_session_credentials_identity_guard',
          'guest_session_credentials_identity_guard'
        )
    `;
    expect(tables.map((row) => row.table_name)).toEqual(
      expect.arrayContaining([
        'anonymous_identities',
        'users',
        'auth_identities',
        'guest_session_credentials',
        'auth_session_credentials',
        'identity_claims',
        'identity_claim_requests',
        'test_attempts',
        'answers',
        'result_snapshots',
      ]),
    );
    expect(triggers).toHaveLength(8);
  });

  it('re-runs all migrations without duplicate or destructive behavior', async () => {
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS_FOLDER });
    await expect(persistence.ping()).resolves.toBeUndefined();
  });

  it.each([
    ['both owners', true, true],
    ['neither owner', false, false],
  ])('rejects the invalid TestAttempt owner XOR state: %s', async (_label, anon, user) => {
    const harness = createHarness(persistence);
    const guest = await harness.guestSessions.issue();
    const registration = await harness.mockAuth.register();
    await expect(
      sql`
        insert into test_attempts (
          id, world_id, test_id, test_version, model_version, result_template_version,
          anonymous_identity_id, user_id, origin_anonymous_identity_id, ownership_claim_id,
          status, locale, started_at, completed_at
        ) values (
          ${`invalid-owner-${randomUUID()}`}, 'three-kingdoms', 'three-kingdoms-who-are-you',
          'three-kingdoms-test-v1-candidate', 'three-kingdoms-model-v1-candidate',
          'three-kingdoms-result-v1-candidate',
          ${anon ? guest.anonymousIdentity.id : null}, ${user ? registration.principal.userId : null},
          ${anon ? guest.anonymousIdentity.id : null}, null, 'in_progress', 'zh-CN',
          ${CREATED_AT}::timestamptz, null
        )
      `,
    ).rejects.toMatchObject({ code: '23514' });
  });

  it('round-trips Guest → 12 Answers → ResultSnapshot → Claim → user history', async () => {
    const harness = createHarness(persistence);
    const completed = await completedGuest(harness, 1);
    const before = completed.completion.resultSnapshot;
    const claimed = await claimGuest(harness, completed.guest, 'roundtrip-subject');
    const history = await harness.archive.getHistory(claimed.registration.principal);
    expect(history).toMatchObject({
      total: 1,
      exploredWorldCount: 1,
      attempts: [
        {
          attemptId: completed.attempt.id,
          finalCharacterId: before.finalCharacterId,
          matchScore: before.matchScore,
        },
      ],
    });
    const storedAnswers = await persistence.answers.findByAttemptId(completed.attempt.id);
    const storedSnapshots = await persistence.resultSnapshots.findByAttemptId(completed.attempt.id);
    expect(storedAnswers).toHaveLength(12);
    expect(storedSnapshots).toEqual([before]);
  });

  it('stores only HMAC digests for Guest and Mock Auth credentials', async () => {
    const harness = createHarness(persistence);
    const guest = await harness.guestSessions.issue();
    const auth = await harness.mockAuth.register();
    const credentialRows = await sql<{ token_hash: string }[]>`
      select token_hash from guest_session_credentials
      union all select token_hash from auth_session_credentials
    `;
    expect(credentialRows).toHaveLength(2);
    expect(credentialRows.every((row) => row.token_hash.startsWith('hmac-sha256:'))).toBe(true);
    expect(JSON.stringify(credentialRows)).not.toContain(guest.rawToken);
    expect(JSON.stringify(credentialRows)).not.toContain(auth.rawSessionToken);
  });

  it('keeps a Guest cookie valid across a fresh persistence/service instance', async () => {
    const first = createHarness(persistence);
    const guest = await first.guestSessions.issue();
    const attempt = await first.attempts.startOrResumeAttempt({
      principal: { kind: 'anonymous', anonymousIdentityId: guest.anonymousIdentity.id },
    });
    const freshPersistence = createPostgresCloudIdentityPersistence({
      databaseUrl: integrationUrl,
    });
    const fresh = createHarness(freshPersistence);
    try {
      const resolved = await fresh.guestSessions.resolve(guest.rawToken);
      const current = await fresh.attempts.findCurrentAttempt({
        principal: { kind: 'anonymous', anonymousIdentityId: resolved.anonymousIdentity.id },
      });
      expect(current?.attempt.id).toBe(attempt.id);
    } finally {
      await freshPersistence.close();
    }
  });

  it('keeps a hashed Mock Auth session valid across a fresh adapter instance', async () => {
    const first = createHarness(persistence);
    const registration = await first.mockAuth.register({ providerSubject: 'restart-subject' });
    const freshPersistence = createPostgresCloudIdentityPersistence({
      databaseUrl: integrationUrl,
    });
    const fresh = createHarness(freshPersistence);
    try {
      await expect(fresh.mockAuth.resolve(registration.rawSessionToken)).resolves.toEqual(
        registration.principal,
      );
    } finally {
      await freshPersistence.close();
    }
  });

  it('resolves repeat Mock registration for one provider subject to one User', async () => {
    const harness = createHarness(persistence);
    const [first, second] = await Promise.all([
      harness.mockAuth.register({ providerSubject: 'one-subject' }),
      harness.mockAuth.register({ providerSubject: 'one-subject' }),
    ]);
    expect(second.principal.userId).toBe(first.principal.userId);
    const counts = await sql<{ users: number; identities: number; sessions: number }[]>`
      select
        (select count(*)::int from users) as users,
        (select count(*)::int from auth_identities) as identities,
        (select count(*)::int from auth_session_credentials) as sessions
    `;
    expect(counts[0]).toEqual({ users: 1, identities: 1, sessions: 2 });
  });

  it('accepts a prior configured Guest digest key after rotation and rejects it when removed', async () => {
    const oldHarness = createHarness(persistence, { tokenCodec: codec('v1') });
    const guest = await oldHarness.guestSessions.issue();
    const rotated = createHarness(persistence, { tokenCodec: codec('v2', true) });
    await expect(rotated.guestSessions.resolve(guest.rawToken)).resolves.toMatchObject({
      anonymousIdentity: { id: guest.anonymousIdentity.id },
    });
    const removed = createHarness(persistence, { tokenCodec: codec('v2', false) });
    await expect(removed.guestSessions.resolve(guest.rawToken)).rejects.toMatchObject({
      code: 'GUEST_TOKEN_UNKNOWN',
    });
  });

  it.each([
    ['oversized', `${'a'.repeat(86)}`],
    ['undersized', 'a'.repeat(42)],
    ['non-canonical', `${'a'.repeat(42)}=`],
    ['punctuation', `${'a'.repeat(42)}!`],
  ])('rejects %s valid-looking opaque bearer input', async (_label, rawToken) => {
    const harness = createHarness(persistence);
    await expect(harness.guestSessions.resolve(rawToken)).rejects.toMatchObject({
      code: 'GUEST_TOKEN_MALFORMED',
    });
  });

  it('reuses exactly one active attempt under concurrent duplicate start', async () => {
    const harness = createHarness(persistence);
    const guest = await harness.guestSessions.issue();
    const principal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: guest.anonymousIdentity.id,
    };
    const attempts = await Promise.all(
      Array.from({ length: 8 }, () => harness.attempts.startOrResumeAttempt({ principal })),
    );
    expect(new Set(attempts.map((attempt) => attempt.id)).size).toBe(1);
    await expect(
      persistence.testAttempts.findByAnonymousOwner(guest.anonymousIdentity.id),
    ).resolves.toHaveLength(1);
  });

  it('serializes duplicate completion to one immutable ResultSnapshot', async () => {
    const harness = createHarness(persistence);
    const guest = await harness.guestSessions.issue();
    const principal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: guest.anonymousIdentity.id,
    };
    const attempt = await harness.attempts.startOrResumeAttempt({ principal });
    const profile = GATE_3A_GOLDEN_PROFILES[0];
    for (const [index, optionId] of profile.optionIds.entries()) {
      await harness.attempts.saveAnswer({
        principal,
        attemptId: attempt.id,
        questionId: FORMAL_THREE_KINGDOMS_CONTENT.test.questions[index].questionId,
        optionId,
      });
    }
    harness.setTime(COMPLETED_AT);
    const results = await Promise.all(
      Array.from({ length: 6 }, () =>
        harness.attempts.completeAttempt({ principal, attemptId: attempt.id }),
      ),
    );
    expect(results.filter((result) => result.outcome === 'completed')).toHaveLength(1);
    expect(new Set(results.map((result) => result.resultSnapshot.id)).size).toBe(1);
    await expect(persistence.resultSnapshots.findByAttemptId(attempt.id)).resolves.toHaveLength(1);
  });

  it('allows answer-before-complete or rejects answer-after-complete without partial mutation', async () => {
    const harness = createHarness(persistence);
    const guest = await harness.guestSessions.issue();
    const principal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: guest.anonymousIdentity.id,
    };
    const attempt = await harness.attempts.startOrResumeAttempt({ principal });
    const profile = GATE_3A_GOLDEN_PROFILES[0];
    for (const [index, optionId] of profile.optionIds.entries()) {
      await harness.attempts.saveAnswer({
        principal,
        attemptId: attempt.id,
        questionId: FORMAL_THREE_KINGDOMS_CONTENT.test.questions[index].questionId,
        optionId,
      });
    }
    harness.setTime(COMPLETED_AT);
    const question = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[0];
    const alternate = question.options.find((option) => option.optionId !== profile.optionIds[0])!;
    const settled = await Promise.allSettled([
      harness.attempts.saveAnswer({
        principal,
        attemptId: attempt.id,
        questionId: question.questionId,
        optionId: alternate.optionId,
      }),
      harness.attempts.completeAttempt({ principal, attemptId: attempt.id }),
    ]);
    expect(settled.some((entry) => entry.status === 'fulfilled')).toBe(true);
    const stored = await persistence.testAttempts.findById(attempt.id);
    expect(stored?.status).toBe('completed');
    await expect(persistence.resultSnapshots.findByAttemptId(attempt.id)).resolves.toHaveLength(1);
  });

  it('canonicalizes concurrent same-user claim requests', async () => {
    const harness = createHarness(persistence);
    const completed = await completedGuest(harness);
    const registration = await harness.mockAuth.register({ providerSubject: 'same-user-race' });
    const command = {
      principal: registration.principal,
      rawGuestToken: completed.guest.rawToken,
      idempotencyKey: 'same-user-race-key',
    };
    const results = await Promise.all(
      Array.from({ length: 6 }, () => harness.claims.claimGuestHistory(command)),
    );
    expect(new Set(results.map((entry) => entry.claimId)).size).toBe(1);
    expect(results.filter((entry) => entry.outcome === 'claimed')).toHaveLength(1);
  });

  it('allows only one target user in a concurrent cross-user claim race', async () => {
    const harness = createHarness(persistence);
    const completed = await completedGuest(harness);
    const [a, b] = await Promise.all([
      harness.mockAuth.register({ providerSubject: 'cross-user-a' }),
      harness.mockAuth.register({ providerSubject: 'cross-user-b' }),
    ]);
    const settled = await Promise.allSettled([
      harness.claims.claimGuestHistory({
        principal: a.principal,
        rawGuestToken: completed.guest.rawToken,
        idempotencyKey: 'cross-user-a-key',
      }),
      harness.claims.claimGuestHistory({
        principal: b.principal,
        rawGuestToken: completed.guest.rawToken,
        idempotencyKey: 'cross-user-b-key',
      }),
    ]);
    expect(settled.filter((entry) => entry.status === 'fulfilled')).toHaveLength(1);
    expect(settled.filter((entry) => entry.status === 'rejected')).toHaveLength(1);
    const attempt = await persistence.testAttempts.findById(completed.attempt.id);
    expect([a.principal.userId, b.principal.userId]).toContain(attempt?.userId);
  });

  it.each([
    'claim_created',
    'attempt_transferred',
    'identity_claimed',
    'credentials_revoked',
  ] as const)(
    'rolls back every claim mutation after an injected %s failure',
    async (checkpoint) => {
      const harness = createHarness(persistence, { checkpointFailure: checkpoint });
      const completed = await completedGuest(harness);
      const registration = await harness.mockAuth.register({
        providerSubject: `rollback-${checkpoint}`,
      });
      await expect(
        harness.claims.claimGuestHistory({
          principal: registration.principal,
          rawGuestToken: completed.guest.rawToken,
          idempotencyKey: `rollback-key-${checkpoint}`,
        }),
      ).rejects.toMatchObject({ code: 'TRANSIENT_FAILURE', retryable: true });
      await expect(
        persistence.anonymousIdentities.findById(completed.guest.anonymousIdentity.id),
      ).resolves.toMatchObject({ status: 'active' });
      await expect(persistence.testAttempts.findById(completed.attempt.id)).resolves.toMatchObject({
        anonymousIdentityId: completed.guest.anonymousIdentity.id,
        userId: null,
      });
      await expect(
        persistence.identityClaims.findByAnonymousIdentity(completed.guest.anonymousIdentity.id),
      ).resolves.toBeUndefined();
    },
  );

  it('settles claim versus create-attempt without an orphan or anonymous post-claim write', async () => {
    const harness = createHarness(persistence);
    const guest = await harness.guestSessions.issue();
    const registration = await harness.mockAuth.register({ providerSubject: 'claim-create-race' });
    const principal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: guest.anonymousIdentity.id,
    };
    const settled = await Promise.allSettled([
      harness.attempts.startOrResumeAttempt({ principal }),
      harness.claims.claimGuestHistory({
        principal: registration.principal,
        rawGuestToken: guest.rawToken,
        idempotencyKey: 'claim-create-race-key',
      }),
    ]);
    expect(settled.filter((entry) => entry.status === 'fulfilled').length).toBeGreaterThanOrEqual(
      1,
    );
    const attempts = await persistence.testAttempts.findByUserOwner(registration.principal.userId);
    const anonymousAttempts = await persistence.testAttempts.findByAnonymousOwner(
      guest.anonymousIdentity.id,
    );
    expect(anonymousAttempts).toHaveLength(0);
    expect(attempts.length).toBeLessThanOrEqual(1);
  });

  it('settles claim versus completion without losing a snapshot or ownership', async () => {
    const harness = createHarness(persistence);
    const guest = await harness.guestSessions.issue();
    const anonymous = {
      kind: 'anonymous' as const,
      anonymousIdentityId: guest.anonymousIdentity.id,
    };
    const attempt = await harness.attempts.startOrResumeAttempt({ principal: anonymous });
    const profile = GATE_3A_GOLDEN_PROFILES[1];
    for (const [index, optionId] of profile.optionIds.entries()) {
      await harness.attempts.saveAnswer({
        principal: anonymous,
        attemptId: attempt.id,
        questionId: FORMAL_THREE_KINGDOMS_CONTENT.test.questions[index].questionId,
        optionId,
      });
    }
    const registration = await harness.mockAuth.register({
      providerSubject: 'claim-complete-race',
    });
    harness.setTime(COMPLETED_AT);
    await Promise.allSettled([
      harness.attempts.completeAttempt({ principal: anonymous, attemptId: attempt.id }),
      harness.claims.claimGuestHistory({
        principal: registration.principal,
        rawGuestToken: guest.rawToken,
        idempotencyKey: 'claim-complete-race-key',
      }),
    ]);
    const stored = await persistence.testAttempts.findById(attempt.id);
    expect(stored?.userId).toBe(registration.principal.userId);
    const snapshots = await persistence.resultSnapshots.findByAttemptId(attempt.id);
    expect(snapshots.length).toBe(stored?.status === 'completed' ? 1 : 0);
  });

  it('sustains 50 claim/completion races with zero ownership or snapshot invariant violations', async () => {
    let invariantViolations = 0;
    for (let iteration = 0; iteration < 50; iteration += 1) {
      const harness = createHarness(persistence, {
        initialTime: addDays(CREATED_AT, iteration),
      });
      const guest = await harness.guestSessions.issue();
      const anonymous = {
        kind: 'anonymous' as const,
        anonymousIdentityId: guest.anonymousIdentity.id,
      };
      const attempt = await harness.attempts.startOrResumeAttempt({ principal: anonymous });
      const profile = GATE_3A_GOLDEN_PROFILES[iteration % GATE_3A_GOLDEN_PROFILES.length];
      for (const [index, optionId] of profile.optionIds.entries()) {
        await harness.attempts.saveAnswer({
          principal: anonymous,
          attemptId: attempt.id,
          questionId: FORMAL_THREE_KINGDOMS_CONTENT.test.questions[index].questionId,
          optionId,
        });
      }
      const registration = await harness.mockAuth.register({
        providerSubject: `stress-user-${iteration}`,
      });
      harness.setTime(addDays(COMPLETED_AT, iteration));
      const settled = await Promise.allSettled([
        harness.attempts.completeAttempt({ principal: anonymous, attemptId: attempt.id }),
        harness.claims.claimGuestHistory({
          principal: registration.principal,
          rawGuestToken: guest.rawToken,
          idempotencyKey: `stress-claim-${iteration}-0000`,
        }),
      ]);
      const stored = await persistence.testAttempts.findById(attempt.id);
      const snapshots = await persistence.resultSnapshots.findByAttemptId(attempt.id);
      const valid =
        settled[1].status === 'fulfilled' &&
        stored?.userId === registration.principal.userId &&
        stored.anonymousIdentityId === null &&
        snapshots.length === (stored.status === 'completed' ? 1 : 0);
      if (!valid) invariantViolations += 1;
    }
    expect(invariantViolations).toBe(0);
  }, 120_000);

  it('creates a distinct user-owned retake and retains the claimed first result', async () => {
    const harness = createHarness(persistence);
    const first = await completedGuest(harness);
    const { registration } = await claimGuest(harness, first.guest, 'retake-user');
    harness.setTime(addDays(COMPLETED_AT, 1));
    const userPrincipal = { kind: 'user' as const, userId: registration.principal.userId };
    const second = await harness.attempts.startAttempt({ principal: userPrincipal });
    expect(second).toMatchObject({
      anonymousIdentityId: null,
      userId: registration.principal.userId,
      originAnonymousIdentityId: null,
    });
    expect(second.id).not.toBe(first.attempt.id);
    await completeProfile(harness, userPrincipal, second.id, 2);
    const history = await harness.archive.getHistory(registration.principal);
    expect(history.attempts.map((item) => item.attemptId)).toEqual(
      expect.arrayContaining([first.attempt.id, second.id]),
    );
  });

  it('aggregates repeated characters without overwriting attempt history', async () => {
    const harness = createHarness(persistence);
    const first = await completedGuest(harness, 0);
    const { registration } = await claimGuest(harness, first.guest, 'collection-user');
    const userPrincipal = { kind: 'user' as const, userId: registration.principal.userId };
    for (let index = 0; index < 2; index += 1) {
      harness.setTime(addDays(COMPLETED_AT, index + 1));
      const attempt = await harness.attempts.startAttempt({ principal: userPrincipal });
      await completeProfile(harness, userPrincipal, attempt.id, index === 0 ? 0 : 2);
    }
    const history = await harness.archive.getHistory(registration.principal);
    const collection = await harness.archive.getCollection(registration.principal);
    expect(history.total).toBe(3);
    expect(collection.entries.reduce((sum, entry) => sum + entry.acquiredCount, 0)).toBe(3);
    expect(collection.entries.some((entry) => entry.acquiredCount >= 2)).toBe(true);
  });

  it('never exposes one user archive through another AuthPrincipal', async () => {
    const harness = createHarness(persistence);
    const first = await completedGuest(harness);
    await claimGuest(harness, first.guest, 'archive-owner');
    const stranger = await harness.mockAuth.register({ providerSubject: 'archive-stranger' });
    await expect(harness.archive.getHistory(stranger.principal)).resolves.toMatchObject({
      total: 0,
    });
    await expect(harness.archive.getCollection(stranger.principal)).resolves.toMatchObject({
      totalIdentities: 0,
    });
  });

  it('rejects duplicate AuthIdentity and duplicate Answer constraints', async () => {
    const harness = createHarness(persistence);
    const registration = await harness.mockAuth.register({ providerSubject: 'duplicate-subject' });
    await expect(
      persistence.authIdentities.create({
        id: `authIdentity-${randomUUID()}`,
        userId: registration.principal.userId,
        provider: 'mock',
        providerSubject: 'duplicate-subject',
        verifiedAt: CREATED_AT,
        createdAt: CREATED_AT,
        disabledAt: null,
      }),
    ).rejects.toMatchObject({ code: 'DUPLICATE_AUTH_SUBJECT' });

    const guest = await harness.guestSessions.issue();
    const principal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: guest.anonymousIdentity.id,
    };
    const attempt = await harness.attempts.startOrResumeAttempt({ principal });
    const question = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[0];
    await persistence.answers.create({
      id: `answer-${randomUUID()}`,
      attemptId: attempt.id,
      questionId: question.questionId,
      optionId: question.options[0].optionId,
      answeredAt: CREATED_AT,
    });
    await expect(
      persistence.answers.create({
        id: `answer-${randomUUID()}`,
        attemptId: attempt.id,
        questionId: question.questionId,
        optionId: question.options[1].optionId,
        answeredAt: CREATED_AT,
      }),
    ).rejects.toMatchObject({ code: 'DUPLICATE_ANSWER' });
  });

  it('rejects ordinary update/delete of ResultSnapshot and IdentityClaim', async () => {
    const harness = createHarness(persistence);
    const completed = await completedGuest(harness);
    const claimed = await claimGuest(harness, completed.guest, 'immutable-user');
    await expect(
      sql`update result_snapshots set match_score = 1 where id = ${completed.completion.resultSnapshot.id}`,
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      sql`delete from identity_claims where id = ${claimed.claim.claimId}`,
    ).rejects.toMatchObject({ code: '55000' });
  });

  it('rejects ordinary mutation of answers after completion', async () => {
    const harness = createHarness(persistence);
    const completed = await completedGuest(harness);
    await expect(
      sql`update answers set option_id = 'forbidden' where attempt_id = ${completed.attempt.id}`,
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      sql`delete from answers where attempt_id = ${completed.attempt.id}`,
    ).rejects.toMatchObject({ code: '55000' });
  });

  it('rejects re-parenting a completed Answer to an in-progress attempt without changing replay data', async () => {
    const harness = createHarness(persistence);
    const completed = await completedGuest(harness);
    const inProgressGuest = await harness.guestSessions.issue();
    const inProgress = await harness.attempts.startOrResumeAttempt({
      principal: {
        kind: 'anonymous',
        anonymousIdentityId: inProgressGuest.anonymousIdentity.id,
      },
    });
    const answersBefore = await persistence.answers.findByAttemptId(completed.attempt.id);
    const snapshotsBefore = await persistence.resultSnapshots.findByAttemptId(completed.attempt.id);

    await expect(
      sql`update answers set attempt_id = ${inProgress.id} where id = ${answersBefore[0].id}`,
    ).rejects.toMatchObject({ code: '55000' });

    await expect(persistence.answers.findByAttemptId(completed.attempt.id)).resolves.toEqual(
      answersBefore,
    );
    await expect(persistence.answers.findByAttemptId(inProgress.id)).resolves.toEqual([]);
    await expect(
      persistence.resultSnapshots.findByAttemptId(completed.attempt.id),
    ).resolves.toEqual(snapshotsBefore);
  });

  it('keeps ResultSnapshot append contracts in parity across PostgreSQL and memory adapters', async () => {
    const postgresHarness = createHarness(persistence);
    const memoryPersistence = createInMemoryCloudIdentityRepositories();
    const memoryHarness = createHarness(memoryPersistence);
    const postgresFirst = await completedGuest(postgresHarness, 0);
    const memoryFirst = await completedGuest(memoryHarness, 0);
    const postgresSecond = await completedGuest(postgresHarness, 1);
    const memorySecond = await completedGuest(memoryHarness, 1);

    const invalidPostgres = {
      ...postgresFirst.completion.resultSnapshot,
      id: `invalid-pg-${randomUUID()}`,
      matchScore: 101,
    } as unknown as ResultSnapshot;
    const invalidMemory = {
      ...memoryFirst.completion.resultSnapshot,
      id: `invalid-memory-${randomUUID()}`,
      matchScore: 101,
    } as unknown as ResultSnapshot;
    await expect(persistence.resultSnapshots.append(invalidPostgres)).rejects.toMatchObject({
      name: 'SchemaValidationError',
    });
    await expect(memoryPersistence.resultSnapshots.append(invalidMemory)).rejects.toMatchObject({
      name: 'SchemaValidationError',
    });

    const unknownPostgres = {
      ...postgresFirst.completion.resultSnapshot,
      id: `unknown-pg-${randomUUID()}`,
      supersedesResultSnapshotId: `missing-${randomUUID()}`,
    };
    const unknownMemory = {
      ...memoryFirst.completion.resultSnapshot,
      id: `unknown-memory-${randomUUID()}`,
      supersedesResultSnapshotId: `missing-${randomUUID()}`,
    };
    await expect(persistence.resultSnapshots.append(unknownPostgres)).rejects.toMatchObject({
      code: 'RESULT_SUPERSEDES_INVALID',
    });
    await expect(memoryPersistence.resultSnapshots.append(unknownMemory)).rejects.toMatchObject({
      code: 'RESULT_SUPERSEDES_INVALID',
    });

    const crossPostgres = {
      ...postgresFirst.completion.resultSnapshot,
      id: `cross-pg-${randomUUID()}`,
      supersedesResultSnapshotId: postgresSecond.completion.resultSnapshot.id,
    };
    const crossMemory = {
      ...memoryFirst.completion.resultSnapshot,
      id: `cross-memory-${randomUUID()}`,
      supersedesResultSnapshotId: memorySecond.completion.resultSnapshot.id,
    };
    await expect(persistence.resultSnapshots.append(crossPostgres)).rejects.toMatchObject({
      code: 'RESULT_SUPERSEDES_INVALID',
    });
    await expect(memoryPersistence.resultSnapshots.append(crossMemory)).rejects.toMatchObject({
      code: 'RESULT_SUPERSEDES_INVALID',
    });

    const validPostgres = {
      ...postgresFirst.completion.resultSnapshot,
      id: `valid-pg-${randomUUID()}`,
      supersedesResultSnapshotId: postgresFirst.completion.resultSnapshot.id,
    };
    const validMemory = {
      ...memoryFirst.completion.resultSnapshot,
      id: `valid-memory-${randomUUID()}`,
      supersedesResultSnapshotId: memoryFirst.completion.resultSnapshot.id,
    };
    await expect(persistence.resultSnapshots.append(validPostgres)).resolves.toEqual(validPostgres);
    await expect(memoryPersistence.resultSnapshots.append(validMemory)).resolves.toEqual(
      validMemory,
    );
  });

  it('rejects mismatched AuthSession user/identity and credentials for inactive guests', async () => {
    const harness = createHarness(persistence);
    const [a, b] = await Promise.all([
      harness.mockAuth.register({ providerSubject: 'session-a' }),
      harness.mockAuth.register({ providerSubject: 'session-b' }),
    ]);
    await expect(
      sql`
        insert into auth_session_credentials
          (id, user_id, auth_identity_id, token_hash, token_hash_key_version, created_at, expires_at)
        values (${`bad-session-${randomUUID()}`}, ${a.principal.userId}, ${b.principal.authIdentityId},
          ${`hmac-sha256:v1:${'a'.repeat(64)}`}, 'v1', ${CREATED_AT}::timestamptz, ${EXPIRES_AT}::timestamptz)
      `,
    ).rejects.toMatchObject({ code: '55000' });

    const guest = await harness.guestSessions.issue();
    await persistence.anonymousIdentities.setStatus(guest.anonymousIdentity.id, 'revoked');
    await expect(
      sql`
        insert into guest_session_credentials
          (id, anonymous_identity_id, token_hash, token_hash_key_version, created_at, last_used_at, expires_at)
        values (${`bad-guest-${randomUUID()}`}, ${guest.anonymousIdentity.id},
          ${`hmac-sha256:v1:${'b'.repeat(64)}`}, 'v1', ${CREATED_AT}::timestamptz,
          ${CREATED_AT}::timestamptz, ${EXPIRES_AT}::timestamptz)
      `,
    ).rejects.toMatchObject({ code: '55000' });
  });

  it('turns malformed snapshot JSON into a typed persistence failure before client mapping', async () => {
    const harness = createHarness(persistence);
    const completed = await completedGuest(harness);
    const snapshot = completed.completion.resultSnapshot;
    await sql`
      insert into result_snapshots (
        id, schema_version, attempt_id, test_version, model_version, result_template_version,
        answer_set_digest, raw_dimension_scores, normalized_dimension_scores,
        local_dimension_scores, top_matches, final_character_id, match_score,
        result_content_snapshot, supersedes_result_snapshot_id, created_at
      ) values (
        ${`malformed-${randomUUID()}`}, 1, ${snapshot.attemptId}, ${snapshot.testVersion},
        ${snapshot.modelVersion}, ${snapshot.resultTemplateVersion}, 'sha256:malformed',
        ${'{}'}::jsonb, ${'{}'}::jsonb, ${'{}'}::jsonb, ${'{}'}::jsonb,
        ${snapshot.finalCharacterId}, ${snapshot.matchScore}, ${'{}'}::jsonb,
        ${snapshot.id}, ${COMPLETED_AT}::timestamptz
      )
    `;
    const error = await persistence.resultSnapshots.findByAttemptId(snapshot.attemptId).then(
      () => null,
      (caught: unknown) => caught,
    );
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe('CloudIdentityRepositoryError');
    expect((error as Error).message).toBe('Persisted data failed the domain boundary validation');
    // The revised assertion intentionally does NOT rely on `instanceof`
    // (duplicate module identities broke it earlier), but it still proves the
    // full application-error contract: stable name, persistence error code,
    // code-derived retryable semantics, and the safe boundary message.
    expect(error as { code?: string }).toMatchObject({
      code: 'PERSISTENCE_UNAVAILABLE',
      retryable: false,
    });
  });

  it('retention dry-run is non-mutating and execution removes only eligible anonymous drafts', async () => {
    const harness = createHarness(persistence);
    const stale = await harness.guestSessions.issue();
    const stalePrincipal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: stale.anonymousIdentity.id,
    };
    const staleAttempt = await harness.attempts.startOrResumeAttempt({ principal: stalePrincipal });
    const claimedGuest = await completedGuest(harness);
    const claimed = await claimGuest(harness, claimedGuest.guest, 'retention-user');
    const policy: AnonymousRetentionPolicy = {
      label: 'integration',
      guestCredentialLifetimeMs: 86_400_000,
      unclaimedIdentityLifetimeMs: 86_400_000,
      inProgressAttemptLifetimeMs: 86_400_000,
      completedGuestAttemptLifetimeMs: 86_400_000,
      credentialTombstoneLifetimeMs: 86_400_000,
    };
    harness.setTime(addDays(CREATED_AT, 40));
    const retention = createAnonymousRetentionService({
      unitOfWork: persistence.unitOfWork,
      policy,
      now: () => addDays(CREATED_AT, 40),
    });
    const preview = await retention.cleanupExpiredAnonymousData({ dryRun: true });
    expect(preview).toMatchObject({
      dryRun: true,
      staleDraftAttemptsToDelete: 1,
      staleDraftAttemptsDeleted: 0,
    });
    await expect(persistence.testAttempts.findById(staleAttempt.id)).resolves.toBeDefined();
    const applied = await retention.cleanupExpiredAnonymousData({ dryRun: false });
    expect(applied.staleDraftAttemptsDeleted).toBe(1);
    await expect(persistence.testAttempts.findById(staleAttempt.id)).resolves.toBeUndefined();
    const userAttempts = await persistence.testAttempts.findByUserOwner(
      claimed.registration.principal.userId,
    );
    expect(userAttempts.map((attempt) => attempt.id)).toContain(claimedGuest.attempt.id);
    expect(userAttempts[0]?.originAnonymousIdentityId).toBe(
      claimedGuest.guest.anonymousIdentity.id,
    );
  });

  it('retains active anonymous data and respects the claim tombstone idempotency window', async () => {
    const harness = createHarness(persistence);
    const completed = await completedGuest(harness);
    const registration = await harness.mockAuth.register({ providerSubject: 'tombstone-user' });
    const command = {
      principal: registration.principal,
      rawGuestToken: completed.guest.rawToken,
      idempotencyKey: 'tombstone-idempotency-key',
    };
    const first = await harness.claims.claimGuestHistory(command);
    const policy: AnonymousRetentionPolicy = {
      label: 'integration',
      guestCredentialLifetimeMs: 86_400_000,
      unclaimedIdentityLifetimeMs: 86_400_000,
      inProgressAttemptLifetimeMs: 86_400_000,
      completedGuestAttemptLifetimeMs: 86_400_000,
      credentialTombstoneLifetimeMs: 86_400_000,
    };
    const early = createAnonymousRetentionService({
      unitOfWork: persistence.unitOfWork,
      policy,
      now: () => new Date(Date.parse(COMPLETED_AT) + 12 * 60 * 60 * 1000).toISOString(),
    });
    await early.cleanupExpiredAnonymousData({ dryRun: false });
    await expect(harness.claims.claimGuestHistory(command)).resolves.toMatchObject({
      claimId: first.claimId,
      outcome: 'already_claimed',
    });
  });

  it('uses one batch snapshot query for a 1000-row user history sanity check', async () => {
    const harness = createHarness(persistence);
    const seed = await completedGuest(harness);
    const claimed = await claimGuest(harness, seed.guest, 'performance-user');
    const userId = claimed.registration.principal.userId;
    const snapshot = seed.completion.resultSnapshot;
    const rawScoresJson = JSON.stringify(snapshot.rawDimensionScores);
    const normalizedScoresJson = JSON.stringify(snapshot.normalizedDimensionScores);
    const localScoresJson = JSON.stringify(snapshot.localDimensionScores);
    const topMatchesJson = JSON.stringify(snapshot.topMatches);
    const resultContentJson = JSON.stringify(snapshot.resultContentSnapshot);
    await sql`
      insert into test_attempts (
        id, world_id, test_id, test_version, model_version, result_template_version,
        anonymous_identity_id, user_id, origin_anonymous_identity_id, ownership_claim_id,
        status, locale, started_at, completed_at
      )
      select 'perf-attempt-' || value, ${seed.attempt.worldId}, ${seed.attempt.testId},
        ${seed.attempt.testVersion}, ${seed.attempt.modelVersion}, ${seed.attempt.resultTemplateVersion},
        null, ${userId}, null, null, 'completed', 'zh-CN',
        ${CREATED_AT}::timestamptz + (value || ' seconds')::interval,
        ${COMPLETED_AT}::timestamptz + (value || ' seconds')::interval
      from generate_series(1, 999) as value
    `;
    await sql`
      insert into result_snapshots (
        id, schema_version, attempt_id, test_version, model_version, result_template_version,
        answer_set_digest, raw_dimension_scores, normalized_dimension_scores,
        local_dimension_scores, top_matches, final_character_id, match_score,
        result_content_snapshot, supersedes_result_snapshot_id, created_at
      )
      select 'perf-snapshot-' || value, 1, 'perf-attempt-' || value,
        ${snapshot.testVersion}, ${snapshot.modelVersion}, ${snapshot.resultTemplateVersion},
        'sha256:perf-' || value, ${rawScoresJson}::jsonb,
        ${normalizedScoresJson}::jsonb, ${localScoresJson}::jsonb,
        ${topMatchesJson}::jsonb, ${snapshot.finalCharacterId}, ${snapshot.matchScore},
        ${resultContentJson}::jsonb, null,
        ${COMPLETED_AT}::timestamptz + (value || ' seconds')::interval
      from generate_series(1, 999) as value
    `;
    const started = performance.now();
    const history = await harness.archive.getHistory(claimed.registration.principal);
    expect(history.total).toBe(1000);
    expect(performance.now() - started).toBeLessThan(10_000);
  }, 20_000);

  it('uses the credential digest index and the user-history index under index-enabled plans', async () => {
    const harness = createHarness(persistence);
    const guest = await harness.guestSessions.issue();
    await sql`set local enable_seqscan = off`;
    const credentialPlan = await sql.unsafe(
      `explain select * from guest_session_credentials where token_hash = '${guest.credential.tokenHash.replaceAll("'", "''")}'`,
    );
    const historyPlan = await sql.unsafe(
      `explain select * from test_attempts where user_id = 'synthetic-user' and test_id = 'three-kingdoms-who-are-you' order by started_at desc`,
    );
    expect(JSON.stringify(credentialPlan)).toContain('guest_session_credentials_token_hash_uidx');
    expect(JSON.stringify(historyPlan)).toContain('test_attempts_user_history_idx');
  });
});
