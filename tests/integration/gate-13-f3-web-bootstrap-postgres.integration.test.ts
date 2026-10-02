import { randomUUID } from 'node:crypto';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ContentPackService,
  PublishedContentService,
  StudioAuthService,
  StudioPublicationService,
} from '../../packages/application/src';
import {
  createPostgresCloudIdentityPersistence,
  createPostgresStudioPersistence,
} from '../../packages/database/src';
import { GATE7_KEYS, readGate7Pack } from '../../scripts/gate-7/content-fixtures';
import {
  applyGate8F3Calibration,
  readGate8F3Calibration,
} from '../../scripts/gate-8-f3/content-fixtures';
import { publishGate6Worlds } from '../fixtures/gate-6-harness';

const databaseUrl = process.env.GATE13_F3_DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;

suite.sequential('Gate 13 F3 isolated browser database bootstrap', () => {
  let studio: ReturnType<typeof createPostgresStudioPersistence>;
  let sql: Sql;
  let cloud: ReturnType<typeof createPostgresCloudIdentityPersistence>;

  beforeAll(() => {
    const url = new URL(databaseUrl!);
    if (
      url.hostname !== '127.0.0.1' ||
      url.port !== '55436' ||
      url.pathname !== '/answer_mystery_gate13_f3'
    ) {
      throw new Error('Dedicated Gate 13 F3 loopback database required');
    }
    studio = createPostgresStudioPersistence({ databaseUrl: databaseUrl!, maximumConnections: 8 });
    sql = postgres(databaseUrl!, { max: 2, onnotice: () => {} });
    cloud = createPostgresCloudIdentityPersistence({
      databaseUrl: databaseUrl!,
      maximumConnections: 2,
      applicationName: 'answer-mystery-gate13-f3-lifecycle-regression',
    });
  });

  afterAll(async () => {
    await studio?.close();
    await cloud?.close();
    await sql?.end({ timeout: 5 });
  });

  it('publishes the six accepted Gate 8 F3 worlds without production data', async () => {
    const initial = await studio.readSnapshot();
    const actor =
      initial.tests.length === 0
        ? (await publishGate6Worlds(studio)).actor
        : (
            await new StudioAuthService({
              persistence: studio,
              environment: 'test',
              mockAdminEnabled: true,
            }).createDevelopmentSession()
          ).actor;
    const content = new ContentPackService({ persistence: studio });
    const publication = new StudioPublicationService({ persistence: studio });
    const published = new PublishedContentService(studio);

    for (const key of GATE7_KEYS) {
      const pack = readGate7Pack(key);
      expect(['ready', 'already_imported']).toContain((await content.dryRun(pack)).outcome);
      await content.import(actor, pack);
      const test = (await studio.readSnapshot()).tests.find((row) => row.id === pack.test.id)!;
      expect((await publication.validate(test.id)).blockers).toEqual([]);
      if (!(await published.find(test.slug))) {
        await publication.publish(actor, {
          testId: test.id,
          expectedRevision: test.revision,
          idempotencyKey: `gate13-f3-browser-baseline-${key}`,
          notes: 'Gate 13 F3 disposable browser database only.',
          status: 'published',
        });
      }
    }

    for (const test of (await studio.readSnapshot()).tests.filter(
      (row) => !row.experience && row.status !== 'offline',
    )) {
      await publication.offline(actor, {
        testId: test.id,
        expectedRevision: test.revision,
        reason: 'Keep historical content while limiting the disposable F3 catalog to six worlds.',
      });
    }

    const calibration = readGate8F3Calibration();
    await applyGate8F3Calibration(studio, actor, calibration);
    const calibrated = await studio.readSnapshot();
    for (const world of calibration.worlds) {
      const current = await published.find(world.testSlug);
      if (
        current?.testVersion.snapshot.test.experience?.contentVersion === world.nextContentVersion
      ) {
        continue;
      }
      const test = calibrated.tests.find((row) => row.id === world.testId)!;
      expect((await publication.validate(test.id)).blockers).toEqual([]);
      await publication.publish(actor, {
        testId: test.id,
        expectedRevision: test.revision,
        idempotencyKey: `gate13-f3-browser-calibration-${world.key}`,
        notes: 'Accepted Gate 8 F3 semantics in the disposable Gate 13 F3 browser database.',
        status: 'published',
      });
    }

    const catalog = await published.catalog();
    expect(catalog).toHaveLength(6);
    expect(catalog.map((entry) => entry.world.slug).sort()).toEqual(
      [
        'afterlight',
        'greek-myth',
        'honor-of-kings',
        'journey-west',
        'shanhai',
        'three-kingdoms',
      ].sort(),
    );
    expect(
      catalog.every(
        (entry) =>
          entry.test.experience?.contentVersion?.startsWith('gate8.f3.') && entry.questionCount > 0,
      ),
    ).toBe(true);
  }, 180_000);

  it('deletes a real published attempt through the guarded binding cascade', async () => {
    const [published] = await sql<
      {
        publicationId: string;
        testVersionId: string;
        modelVersionId: string;
        resultTemplateVersionId: string;
        testId: string;
        worldId: string;
      }[]
    >`
      select publication.id as "publicationId",
             publication.test_version_id as "testVersionId",
             publication.model_version_id as "modelVersionId",
             publication.result_template_version_id as "resultTemplateVersionId",
             test.id as "testId",
             world.id as "worldId"
      from studio_current_publications current_publication
      join studio_publications publication on publication.id=current_publication.publication_id
      join studio_tests test on test.id=publication.test_id
      join studio_worlds world on world.id=test.world_id
      where world.slug='three-kingdoms'
    `;
    expect(published).toBeDefined();

    const suffix = randomUUID();
    const userId = `gate13-f3-delete-user-${suffix}`;
    const identityId = `gate13-f3-delete-identity-${suffix}`;
    const sessionId = `gate13-f3-delete-session-${suffix}`;
    const attemptId = `gate13-f3-delete-attempt-${suffix}`;
    const tokenHash = `gate13-f3-delete-token-${suffix}`;
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 86_400_000).toISOString();

    await sql.begin(async (transaction) => {
      await transaction`
        insert into users (id,status,created_at)
        values (${userId},'active',${now})
      `;
      await transaction`
        insert into auth_identities
          (id,user_id,provider,provider_subject,verified_at,created_at,disabled_at)
        values
          (${identityId},${userId},'web_credentials',${`gate13-f3-delete-subject-${suffix}`},${now},${now},null)
      `;
      await transaction`
        insert into auth_session_credentials
          (id,user_id,auth_identity_id,token_hash,token_hash_key_version,created_at,expires_at,revoked_at)
        values
          (${sessionId},${userId},${identityId},${tokenHash},'v1',${now},${expiresAt},null)
      `;
      await transaction`
        insert into test_attempts
          (id,world_id,test_id,test_version,model_version,result_template_version,
           anonymous_identity_id,user_id,origin_anonymous_identity_id,ownership_claim_id,
           status,locale,started_at,completed_at)
        values
          (${attemptId},${published!.worldId},${published!.testId},${published!.testVersionId},
           ${published!.modelVersionId},${published!.resultTemplateVersionId},null,${userId},null,null,
           'in_progress','zh-CN',${now},null)
      `;
      await transaction`
        insert into attempt_publication_bindings
          (attempt_id,publication_id,test_version_id,model_version_id,result_template_version_id,created_at)
        values
          (${attemptId},${published!.publicationId},${published!.testVersionId},${published!.modelVersionId},
           ${published!.resultTemplateVersionId},${now})
      `;
    });

    await expect(
      cloud.accountLifecycle.deleteAccount({
        userId,
        authIdentityId: identityId,
        provider: 'web_credentials',
        authorityTokenHash: tokenHash,
        idempotencyKey: `gate13-f3-delete-request-${suffix}`,
        requestFingerprint: `sha256:gate13-f3-delete-${suffix}`,
        requestedAt: now,
      }),
    ).resolves.toMatchObject({
      state: 'ACCOUNT_DELETED',
      outcome: 'deleted',
      deletedAttemptCount: 1,
      deletedResultSnapshotCount: 0,
      revokedSessionCount: 1,
    });

    const [state] = await sql<{ status: string; attempts: number; bindings: number }[]>`
      select
        (select status from users where id=${userId}) as status,
        (select count(*)::int from test_attempts where id=${attemptId}) as attempts,
        (select count(*)::int from attempt_publication_bindings where attempt_id=${attemptId}) as bindings
    `;
    expect(state).toEqual({ status: 'deleted', attempts: 0, bindings: 0 });
  }, 30_000);
});
