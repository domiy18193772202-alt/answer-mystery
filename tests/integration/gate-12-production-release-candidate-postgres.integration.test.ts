import { createHash } from 'node:crypto';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServerRuntime } from '../../apps/client/app/_server/runtime';
import { loadServerRuntimeConfig } from '../../apps/client/app/_server/config';
import { PostgresRateLimitStore } from '../../packages/database/src';
import {
  GATE6_ROOT_DATABASE_URL,
  openGate6Database,
  type Gate6Database,
} from '../fixtures/gate-6-postgres';

const postgresSuite = GATE6_ROOT_DATABASE_URL ? describe : describe.skip;
const NOW = '2026-09-10T08:00:00.000Z';

function keyHash(value: string) {
  return createHash('sha256').update(value).digest('hex');
}

postgresSuite.sequential('Gate 12 real PostgreSQL production RC', () => {
  let db: Gate6Database;

  beforeAll(async () => {
    db = await openGate6Database();
  }, 60_000);

  afterAll(async () => {
    await db?.close();
  });

  it('keeps the Gate 12 schema compatible through the current additive migrations', async () => {
    const before = await db.sql`
      select created_at as "createdAt"
      from drizzle.__drizzle_migrations
      order by created_at
    `;
    expect(before).toHaveLength(18);
    expect(before.map((row) => Number(row.createdAt))).toContain(1789874359958);
    expect(before.map((row) => Number(row.createdAt))).toContain(1789910577185);
    expect(before.map((row) => Number(row.createdAt))).toContain(1789953108335);
    expect(Number(before.at(-1)?.createdAt)).toBe(1790899200000);

    await db.upgrade();
    await db.upgrade();

    const after = await db.sql`
      select created_at as "createdAt"
      from drizzle.__drizzle_migrations
      order by created_at
    `;
    expect(after).toEqual(before);
    await expect(db.cloud.schemaCompatibility()).resolves.toMatchObject({
      compatible: true,
      requiredMigrationTag: '0017_gate14a_admin_governance',
      requiredMigrationTimestamp: 1790899200000,
      currentMigrationTimestamp: 1790899200000,
      appliedMigrationCount: 18,
    });
  });

  it('enforces exact limits across multiple connections and bypasses the namespace lock for an existing bucket', async () => {
    const clientA = postgres(db.url, { max: 2, onnotice: () => {} });
    const clientB = postgres(db.url, { max: 2, onnotice: () => {} });
    try {
      const namespace = 'gate12-concurrency';
      const storeA = new PostgresRateLimitStore(clientA, { namespace });
      const storeB = new PostgresRateLimitStore(clientB, { namespace });
      expect(await storeA.consume('shared-subject', 25, 5_000)).toBe(true);
      const outcomes = await Promise.all(
        Array.from({ length: 39 }, (_, index) =>
          (index % 2 ? storeA : storeB).consume('shared-subject', 25, 5_000),
        ),
      );
      expect(outcomes.filter(Boolean)).toHaveLength(24);
      expect(outcomes.filter((allowed) => !allowed)).toHaveLength(15);
      const rows = await db.sql`
        select request_count as "requestCount"
        from rate_limit_buckets
        where namespace = ${namespace} and key_hash = ${keyHash('shared-subject')}
      `;
      expect(rows[0]?.requestCount).toBe(26);

      const fastNamespace = 'gate12-existing-fast-path';
      const fastStore = new PostgresRateLimitStore(clientB, { namespace: fastNamespace });
      expect(await fastStore.consume('existing-subject', 5, 5_000)).toBe(true);
      let releaseLock!: () => void;
      let confirmLock!: () => void;
      const releaseSignal = new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
      const lockSignal = new Promise<void>((resolve) => {
        confirmLock = resolve;
      });
      const heldLock = db.sql.begin(async (transaction) => {
        await transaction`select pg_advisory_xact_lock(hashtext(${fastNamespace}))`;
        confirmLock();
        await releaseSignal;
      });
      await lockSignal;
      let fastResult: boolean | 'timeout';
      try {
        fastResult = await Promise.race([
          fastStore.consume('existing-subject', 5, 5_000),
          new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 750)),
        ]);
      } finally {
        releaseLock();
        await heldLock;
      }
      expect(fastResult).toBe(true);
    } finally {
      await Promise.all([clientA.end({ timeout: 5 }), clientB.end({ timeout: 5 })]);
    }
  });

  it('honors TTL, fixed windows, and namespace capacity with expired-row cleanup', async () => {
    const client = postgres(db.url, { max: 3, onnotice: () => {} });
    try {
      const ttlStore = new PostgresRateLimitStore(client, { namespace: 'gate12-ttl' });
      expect(await ttlStore.consume('subject', 1, 80)).toBe(true);
      expect(await ttlStore.consume('subject', 1, 80)).toBe(false);
      await new Promise((resolve) => setTimeout(resolve, 140));
      expect(await ttlStore.consume('subject', 1, 80)).toBe(true);

      const capacityNamespace = 'gate12-capacity';
      const capacityStore = new PostgresRateLimitStore(client, {
        namespace: capacityNamespace,
        maximumRows: 2,
        cleanupBatchSize: 10,
      });
      expect(await capacityStore.consume('one', 3, 5_000)).toBe(true);
      expect(await capacityStore.consume('two', 3, 5_000)).toBe(true);
      await expect(capacityStore.consume('three', 3, 5_000)).rejects.toThrow(
        'RATE_LIMIT_STORE_CAPACITY_EXCEEDED',
      );
      await db.sql`
        update rate_limit_buckets
        set window_started_at = now() - interval '2 seconds',
          expires_at = now() - interval '1 second'
        where namespace = ${capacityNamespace} and key_hash = ${keyHash('one')}
      `;
      expect(await capacityStore.consume('three', 3, 5_000)).toBe(true);
    } finally {
      await client.end({ timeout: 5 });
    }
  });

  it('isolates User A and User B exports and redacts cross-account referral internals', async () => {
    await db.sql`
      insert into users (id, status, created_at) values
        ('gate12-export-user-a', 'active', ${NOW}),
        ('gate12-export-user-b', 'active', ${NOW})
    `;
    await db.sql`
      insert into anonymous_identities (id, status, created_at, last_seen_at, expires_at)
      values (
        'gate12-export-anonymous-b', 'claimed', ${NOW}, ${NOW},
        '2026-10-10T08:00:00.000Z'
      )
    `;
    await db.sql`
      insert into identity_claims (
        id, anonymous_identity_id, target_user_id, idempotency_key,
        request_fingerprint, claimed_attempt_count, completed_at
      ) values (
        'gate12-export-claim-b', 'gate12-export-anonymous-b', 'gate12-export-user-b',
        'gate12-export-claim-request-b', 'sha256:gate12-export-claim-b', 1, ${NOW}
      )
    `;
    await db.sql`
      insert into test_attempts (
        id, world_id, test_id, test_version, model_version, result_template_version,
        anonymous_identity_id, user_id, origin_anonymous_identity_id, ownership_claim_id,
        status, locale, started_at, completed_at
      ) values (
        'gate12-export-attempt-b', 'world-b', 'test-b', 'v1', 'model-v1', 'template-v1',
        null, 'gate12-export-user-b', 'gate12-export-anonymous-b', 'gate12-export-claim-b',
        'completed', 'zh-CN', ${NOW}, ${NOW}
      )
    `;
    await db.sql`
      insert into result_snapshots (
        id, schema_version, attempt_id, test_version, model_version,
        result_template_version, answer_set_digest, raw_dimension_scores,
        normalized_dimension_scores, local_dimension_scores, top_matches,
        final_character_id, match_score, result_content_snapshot,
        supersedes_result_snapshot_id, created_at
      ) values (
        'gate12-export-result-b', 1, 'gate12-export-attempt-b', 'v1', 'model-v1',
        'template-v1', 'sha256:gate12-export-answer-b', '{}'::jsonb, '{}'::jsonb,
        '{}'::jsonb, '[]'::jsonb, 'character-b', 88, '{}'::jsonb, null, ${NOW}
      )
    `;
    await db.sql`
      insert into share_links (
        id, public_code, owner_id, anonymous_owner_id, request_id, fingerprint,
        snapshot, source_result_id, source_profile_id, created_at
      ) values (
        'gate12-export-share-a', ${'S'.repeat(43)}, 'gate12-export-user-a', null,
        'gate12-export-share-request-a', 'sha256:gate12-export-share-a',
        '{"kind":"RESULT","schemaVersion":1}'::jsonb, null, null, ${NOW}
      )
    `;
    await db.sql`
      insert into referral_attributions (
        id, source_share_id, inviter_id, invitee_anonymous_id, invitee_id,
        attributed_at, qualified_at, qualifying_attempt_id, status
      ) values (
        'gate12-export-referral', 'gate12-export-share-a', 'gate12-export-user-a',
        'gate12-export-anonymous-b', 'gate12-export-user-b', ${NOW}, ${NOW},
        'gate12-export-attempt-b', 'QUALIFIED'
      )
    `;

    const options = { maximumRecordsPerCollection: 100 };
    const exportA = await db.cloud.dataExport.readUserData('gate12-export-user-a', options);
    const exportB = await db.cloud.dataExport.readUserData('gate12-export-user-b', options);
    expect(exportA?.referrals).toEqual([
      expect.objectContaining({
        relationship: 'INVITER',
        sourceShareId: 'gate12-export-share-a',
        qualifyingAttemptId: null,
      }),
    ]);
    expect(JSON.stringify(exportA)).not.toContain('gate12-export-attempt-b');
    expect(exportB?.referrals).toEqual([
      expect.objectContaining({
        relationship: 'INVITEE',
        sourceShareId: null,
        qualifyingAttemptId: 'gate12-export-attempt-b',
      }),
    ]);
    expect(JSON.stringify(exportB)).not.toContain('gate12-export-share-a');

    await db.sql`update users set status = 'deleted' where id = 'gate12-export-user-b'`;
    await expect(
      db.cloud.dataExport.readUserData('gate12-export-user-b', options),
    ).resolves.toBeUndefined();
  });

  it('reports Gate 12 schema and PostgreSQL shared-limiter readiness from the real runtime', async () => {
    const config = loadServerRuntimeConfig({
      NODE_ENV: 'test',
      ANSWER_MYSTERY_ENV: 'TEST',
      ANSWER_MYSTERY_APP_ORIGIN: 'http://localhost:3000',
      ANSWER_MYSTERY_API_ORIGIN: 'http://localhost:3000',
      ANSWER_MYSTERY_ASSET_BASE_URL: 'http://localhost:3000',
      ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'postgres',
      DATABASE_URL: db.url,
      ANSWER_MYSTERY_RATE_LIMIT_STORE: 'postgres',
      AUTH_PROVIDER: 'mock',
      LOG_LEVEL: 'error',
    });
    expect(config.databaseTlsMode).toBe('disable');
    const runtime = createServerRuntime(config);
    try {
      const readiness = await runtime.readiness();
      expect(readiness.ready).toBe(true);
      expect(readiness.checks.schemaCompatibility).toMatchObject({
        compatible: true,
        requiredMigrationTag: '0017_gate14a_admin_governance',
      });
      expect(readiness.checks.rateLimitStore).toMatchObject({
        ready: true,
        shared: true,
        kind: 'shared',
      });
    } finally {
      await runtime.close();
    }
  });
});
