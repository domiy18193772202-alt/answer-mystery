import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  StudioUserDirectoryService,
  createUserArchiveService,
} from '../../packages/application/src';
import type { GrowthOwner } from '../../packages/domain/src/growth';
import type { StudioActor } from '../../packages/domain/src/studio-authoring';
import { gate6Harness, publishGate6Worlds } from '../fixtures/gate-6-harness';
import {
  GATE6_ROOT_DATABASE_URL,
  openGate6Database,
  type Gate6Database,
} from '../fixtures/gate-6-postgres';

const postgresSuite = GATE6_ROOT_DATABASE_URL ? describe : describe.skip;
const PASSWORD = 'f1-local-review-password-2026';
const userOwner = (id: string): GrowthOwner => ({ kind: 'user', id });
const guestOwner = (id: string): GrowthOwner => ({ kind: 'anonymous', id });

postgresSuite.sequential('Gate 8 F1 real PostgreSQL productization', () => {
  let db: Gate6Database;
  let actor: StudioActor;
  let h: ReturnType<typeof gate6Harness>;
  let users: StudioUserDirectoryService;

  beforeAll(async () => {
    db = await openGate6Database();
    const fixture = await publishGate6Worlds(db.studio);
    actor = fixture.actor;
    h = gate6Harness(db.cloud.unitOfWork, db.growth.unitOfWork, fixture.published);
    users = new StudioUserDirectoryService(db.growth.unitOfWork);
  }, 90_000);

  beforeEach(() => {
    h.advance(1_000);
  });

  afterAll(async () => {
    await db?.close();
  });

  it('migrates secure local credentials and resolves a returning login to the same identity', async () => {
    const registration = await h.mockAuth.registerLocal({
      displayName: '归岚',
      loginName: 'F1.Returning',
      password: PASSWORD,
    });
    const [credential] = await db.sql<
      {
        auth_identity_id: string;
        login_name_normalized: string;
        password_hash: string;
        password_salt: string;
        password_hash_algorithm: string;
      }[]
    >`
      select auth_identity_id,login_name_normalized,password_hash,password_salt,password_hash_algorithm
      from local_mock_credentials where auth_identity_id=${registration.principal.authIdentityId}
    `;
    expect(credential).toMatchObject({
      auth_identity_id: registration.principal.authIdentityId,
      login_name_normalized: 'f1.returning',
      password_hash_algorithm: 'scrypt-v1',
    });
    expect(credential?.password_hash).not.toContain(PASSWORD);
    expect(credential?.password_salt).not.toContain(PASSWORD);
    expect(credential?.password_hash).not.toBe(credential?.password_salt);

    await h.mockAuth.revoke(registration.rawSessionToken);
    await expect(h.mockAuth.resolve(registration.rawSessionToken)).resolves.toBeNull();
    const returning = await h.mockAuth.loginLocal({
      loginName: 'f1.returning',
      password: PASSWORD,
    });
    expect(returning.principal).toEqual(registration.principal);
    expect(returning.rawSessionToken).not.toBe(registration.rawSessionToken);
    const sessions = await db.sql<{ token_hash: string; revoked_at: Date | null }[]>`
      select token_hash,revoked_at from auth_session_credentials
      where user_id=${registration.principal.userId} order by created_at
    `;
    expect(sessions).toHaveLength(2);
    expect(sessions[0]?.revoked_at).not.toBeNull();
    expect(JSON.stringify(sessions)).not.toContain(registration.rawSessionToken);
    expect(JSON.stringify(sessions)).not.toContain(returning.rawSessionToken);
  });

  it('requires dedicated user-list and lifecycle permissions beyond content access', async () => {
    await expect(
      users.list({ ...actor, permissions: ['VIEW_CONTENT'] }, { limit: 1 }),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    await expect(
      users.detail({ ...actor, permissions: ['VIEW_USERS'] }, 'user', 'not-readable'),
    ).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
  });

  it('claims a guest result without mutation and exposes a privacy-bounded Studio lifecycle', async () => {
    const guest = await h.guestSessions.issue();
    const guestIdentity = guest.anonymousIdentity.id;
    const completed = await h.complete(guestOwner(guestIdentity), 'three-kingdoms', 1);
    const [snapshotBefore] = await db.sql<
      { id: string; payload: unknown; final_character_id: string; match_score: number }[]
    >`
      select id,result_content_snapshot as payload,final_character_id,match_score
      from result_snapshots where id=${completed.resultSnapshot.id}
    `;
    const account = await h.mockAuth.registerLocal({
      displayName: '门庭审阅者',
      loginName: `claim-${randomUUID().slice(0, 8)}`,
      password: PASSWORD,
    });
    const claim = await h.claims.claimGuestHistory({
      principal: account.principal,
      rawGuestToken: guest.rawToken,
      idempotencyKey: randomUUID(),
    });
    await h.growth.lifecycle.reconcileUser(account.principal.userId, 'CLAIM_RECONCILIATION');

    const [attempt] = await db.sql<
      {
        user_id: string;
        anonymous_identity_id: string | null;
        origin_anonymous_identity_id: string;
        ownership_claim_id: string;
      }[]
    >`
      select user_id,anonymous_identity_id,origin_anonymous_identity_id,ownership_claim_id
      from test_attempts where id=${completed.attempt.id}
    `;
    expect(attempt).toEqual({
      user_id: account.principal.userId,
      anonymous_identity_id: null,
      origin_anonymous_identity_id: guestIdentity,
      ownership_claim_id: claim.claimId,
    });
    const [snapshotAfter] = await db.sql<
      { id: string; payload: unknown; final_character_id: string; match_score: number }[]
    >`
      select id,result_content_snapshot as payload,final_character_id,match_score
      from result_snapshots where id=${completed.resultSnapshot.id}
    `;
    expect(snapshotAfter).toEqual(snapshotBefore);
    await expect(
      db.sql`update result_snapshots set match_score=0 where id=${completed.resultSnapshot.id}`,
    ).rejects.toMatchObject({ code: '55000' });

    const page = await users.list(actor, {
      query: account.principal.userId,
      status: 'REGISTERED',
      limit: 10,
      offset: 0,
    });
    expect(page.total).toBe(1);
    expect(page.entries[0]).toMatchObject({
      ownerKind: 'user',
      ownerId: account.principal.userId,
      lifecycleStatus: 'REGISTERED',
      displayName: '门庭审阅者',
      completedTestCount: 1,
      completedWorldCount: 1,
      claimedGuestCount: 1,
    });
    const detail = await users.detail(actor, 'user', account.principal.userId);
    expect(detail.privacy).toEqual({
      answersExposed: false,
      credentialsExposed: false,
      sessionSecretsExposed: false,
    });
    expect(detail.lifecycle).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'TEST_COMPLETED', attemptId: completed.attempt.id }),
        expect.objectContaining({ type: 'CLAIM_CONTINUITY', claimedAttemptCount: 1 }),
        expect.objectContaining({ type: 'PROFILE_CHECKPOINT' }),
      ]),
    );
    const serialized = JSON.stringify(detail);
    expect(serialized).not.toContain(credentialMaterial(account.rawSessionToken));
    expect(serialized).not.toContain(PASSWORD);
  });

  it('keeps two registered users histories, profiles, collections, rewards and results isolated', async () => {
    const accountA = await h.mockAuth.registerLocal({
      displayName: '甲用户',
      loginName: `isolation-a-${randomUUID().slice(0, 8)}`,
      password: PASSWORD,
    });
    const accountB = await h.mockAuth.registerLocal({
      displayName: '乙用户',
      loginName: `isolation-b-${randomUUID().slice(0, 8)}`,
      password: PASSWORD,
    });
    const resultA = await h.complete(userOwner(accountA.principal.userId), 'three-kingdoms', 0);
    h.advance(1_000);
    const resultB = await h.complete(userOwner(accountB.principal.userId), 'shanhai-spirit', 2);
    const archive = createUserArchiveService(db.cloud.unitOfWork);
    const [historyA, historyB, collectionA, collectionB, detailA, detailB] = await Promise.all([
      archive.getHistory(accountA.principal),
      archive.getHistory(accountB.principal),
      archive.getCollection(accountA.principal),
      archive.getCollection(accountB.principal),
      users.detail(actor, 'user', accountA.principal.userId),
      users.detail(actor, 'user', accountB.principal.userId),
    ]);
    expect(historyA.attempts.map((entry) => entry.attemptId)).toContain(resultA.attempt.id);
    expect(historyA.attempts.map((entry) => entry.attemptId)).not.toContain(resultB.attempt.id);
    expect(historyB.attempts.map((entry) => entry.attemptId)).toContain(resultB.attempt.id);
    expect(historyB.attempts.map((entry) => entry.attemptId)).not.toContain(resultA.attempt.id);
    expect(collectionA.entries.map((entry) => entry.worldId)).toContain(resultA.attempt.worldId);
    expect(collectionA.entries.map((entry) => entry.worldId)).not.toContain(
      resultB.attempt.worldId,
    );
    expect(collectionB.entries.map((entry) => entry.worldId)).toContain(resultB.attempt.worldId);
    expect(
      detailA.lifecycle.some(
        (entry) => 'attemptId' in entry && entry.attemptId === resultB.attempt.id,
      ),
    ).toBe(false);
    expect(
      detailB.lifecycle.some(
        (entry) => 'attemptId' in entry && entry.attemptId === resultA.attempt.id,
      ),
    ).toBe(false);
    expect(detailA.rewards).toEqual([]);
    expect(detailB.rewards).toEqual([]);
    expect(detailA.profile.available).toBe(true);
    expect(detailB.profile.available).toBe(true);

    const ownership = await db.sql<{ attempt_id: string; user_id: string }[]>`
      select id as attempt_id,user_id from test_attempts
      where id in (${resultA.attempt.id},${resultB.attempt.id}) order by id
    `;
    expect(new Map(ownership.map((entry) => [entry.attempt_id, entry.user_id]))).toEqual(
      new Map([
        [resultA.attempt.id, accountA.principal.userId],
        [resultB.attempt.id, accountB.principal.userId],
      ]),
    );
  });
});

function credentialMaterial(rawToken: string): string {
  return rawToken.slice(0, Math.min(rawToken.length, 24));
}
