import { randomUUID } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createMockAuthAdapter, createOpaqueTokenCodec } from '../../packages/auth/src';
import {
  AnonymousAttemptApplicationError,
  ContentPackService,
  PublishedContentService,
  StudioApplicationError,
  StudioAuthService,
  StudioAuthoringService,
  StudioPublicationService,
  ThreeKingdomsCanonicalImporter,
  createAnonymousAttemptService,
  createGuestSessionService,
  createIdentityClaimService,
  createUserArchiveService,
  withContentPackHash,
  type PublishedRuntimeDefinition,
} from '../../packages/application/src';
import {
  createPostgresCloudIdentityPersistence,
  createPostgresStudioPersistence,
  type PostgresCloudIdentityPersistence,
} from '../../packages/database/src';
import type { StudioActor, StudioPersistence } from '../../packages/domain/src/studio-authoring';
import { contentPackSchema, type ContentPack } from '../../packages/schemas/src';

const ROOT_DATABASE_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const describePostgres = ROOT_DATABASE_URL ? describe : describe.skip;
const MIGRATIONS_FOLDER = resolve(
  fileURLToPath(new URL('../../packages/database/drizzle', import.meta.url)),
);
const PACK_FILES = [
  'shanhai.content-pack.json',
  'journey-west.content-pack.json',
  'jianghu.content-pack.json',
  'afterlight.content-pack.json',
  'greek-myth.content-pack.json',
] as const;
const FIXED_TIME = '2026-08-24T08:00:00.000Z';
const HMAC_SECRET = 'gate5-integration-hmac-secret-v1-at-least-32-bytes';

function assertSafeRootDatabaseUrl(raw: string): URL {
  const url = new URL(raw);
  if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
    throw new Error('Gate 5 PostgreSQL tests require a loopback database');
  }
  const database = decodeURIComponent(url.pathname.slice(1)).toLowerCase();
  if (!database.includes('answer_mystery') || !database.includes('test')) {
    throw new Error('Gate 5 PostgreSQL tests require an answer_mystery test database');
  }
  return url;
}

function databaseUrl(base: URL, database: string): string {
  const next = new URL(base);
  next.pathname = `/${database}`;
  return next.toString();
}

function readPack(fileName: (typeof PACK_FILES)[number]): ContentPack {
  return contentPackSchema.parse(
    JSON.parse(readFileSync(resolve('content-packs/gate-5', fileName), 'utf8')),
  );
}

function addDays(instant: string, days: number): string {
  return new Date(Date.parse(instant) + days * 86_400_000).toISOString();
}

function tokenCodec() {
  return createOpaqueTokenCodec({
    keys: [{ version: 'v1', secret: HMAC_SECRET }],
    activeKeyVersion: 'v1',
  });
}

function createHarness(
  cloud: PostgresCloudIdentityPersistence,
  published: PublishedContentService,
) {
  let currentTime = FIXED_TIME;
  const nextId = (kind: string) => `${kind}-${randomUUID()}`;
  const guestSessions = createGuestSessionService({
    unitOfWork: cloud.unitOfWork,
    tokenCodec: tokenCodec(),
    now: () => currentTime,
    anonymousIdentityExpiresAt: (createdAt) => addDays(createdAt, 30),
    credentialExpiresAt: (createdAt) => addDays(createdAt, 30),
    nextId,
  });
  const attempts = createAnonymousAttemptService({
    unitOfWork: cloud.unitOfWork,
    publishedContent: published,
    now: () => currentTime,
    anonymousIdentityExpiresAt: (createdAt) => addDays(createdAt, 30),
    nextId,
  });
  const mockAuth = createMockAuthAdapter({
    environment: 'test',
    unitOfWork: cloud.unitOfWork,
    tokenCodec: tokenCodec(),
    now: () => currentTime,
    sessionExpiresAt: (createdAt) => addDays(createdAt, 1),
    nextId,
  });
  const claims = createIdentityClaimService({
    unitOfWork: cloud.unitOfWork,
    guestSessions,
    now: () => currentTime,
    nextId,
  });
  return {
    archive: createUserArchiveService(cloud.unitOfWork),
    attempts,
    claims,
    guestSessions,
    mockAuth,
    setTime(value: string) {
      currentTime = value;
    },
  };
}

type Harness = ReturnType<typeof createHarness>;
type AttemptPrincipal =
  | { readonly kind: 'anonymous'; readonly anonymousIdentityId: string }
  | { readonly kind: 'user'; readonly userId: string };

async function answerAll(
  harness: Harness,
  principal: AttemptPrincipal,
  attemptId: string,
  definition: PublishedRuntimeDefinition,
  optionOffset = 0,
) {
  for (const [index, question] of definition.testVersion.snapshot.questions.entries()) {
    const option = question.options[(index + optionOffset) % question.options.length]!;
    await harness.attempts.saveAnswer({
      principal,
      attemptId,
      questionId: question.id,
      optionId: option.id,
    });
  }
}

async function startGuest(harness: Harness, testSlug: string) {
  const guest = await harness.guestSessions.issue();
  const principal = {
    kind: 'anonymous' as const,
    anonymousIdentityId: guest.anonymousIdentity.id,
  };
  const attempt = await harness.attempts.startOrResumeAttempt({ principal, testSlug });
  return { guest, principal, attempt };
}

function gate4MigrationsFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'answer-mystery-gate4-migrations-'));
  const meta = join(folder, 'meta');
  mkdirSync(meta);
  const journal = JSON.parse(
    readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
  ) as { version: string; dialect: string; entries: Array<{ idx: number; tag: string }> };
  const gate4Entries = journal.entries.filter((entry) => entry.idx <= 4);
  for (const entry of gate4Entries) {
    copyFileSync(join(MIGRATIONS_FOLDER, `${entry.tag}.sql`), join(folder, `${entry.tag}.sql`));
  }
  writeFileSync(
    join(meta, '_journal.json'),
    JSON.stringify({ ...journal, entries: gate4Entries }, null, 2),
  );
  return folder;
}

describePostgres.sequential('Gate 5 multi-world real PostgreSQL matrix', () => {
  let admin: Sql;
  let sql: Sql;
  let integrationDatabase: string;
  let integrationUrl: string;
  let studio: StudioPersistence;
  let cloud: PostgresCloudIdentityPersistence;
  let actor: StudioActor;
  let contentPacks: ContentPackService;
  let publication: StudioPublicationService;
  let authoring: StudioAuthoringService;
  let published: PublishedContentService;
  let harness: Harness;

  beforeAll(async () => {
    const root = assertSafeRootDatabaseUrl(ROOT_DATABASE_URL!);
    integrationDatabase = `answer_mystery_gate5_it_${process.pid}_${Date.now()}`;
    if (!/^[a-z0-9_]+$/.test(integrationDatabase)) throw new Error('Unsafe test database name');
    admin = postgres(databaseUrl(root, 'postgres'), { max: 2 });
    await admin.unsafe(`create database "${integrationDatabase}"`);
    integrationUrl = databaseUrl(root, integrationDatabase);
    sql = postgres(integrationUrl, { max: 24 });
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS_FOLDER });
    studio = createPostgresStudioPersistence({
      databaseUrl: integrationUrl,
      maximumConnections: 16,
      applicationName: 'answer-mystery-gate5-studio-integration',
    });
    cloud = createPostgresCloudIdentityPersistence({
      databaseUrl: integrationUrl,
      maximumConnections: 20,
      applicationName: 'answer-mystery-gate5-runtime-integration',
    });
  }, 30_000);

  beforeEach(async () => {
    await sql.unsafe(`
      truncate table
        attempt_publication_bindings, studio_content_pack_imports,
        studio_current_publications, studio_audit_logs, studio_publications,
        published_result_template_versions, published_model_versions, published_test_versions,
        studio_canonical_imports, studio_commercial_configs, studio_result_templates,
        studio_local_character_vectors, studio_character_vectors, studio_test_characters,
        studio_characters, studio_option_weights, studio_options, studio_questions,
        studio_test_dimension_weights, studio_local_dimensions, studio_global_dimensions,
        studio_tests, studio_worlds, studio_assets, studio_admin_sessions, studio_admin_users,
        identity_claim_requests, result_snapshots, answers, test_attempts, identity_claims,
        auth_session_credentials, guest_session_credentials, auth_identities, users,
        anonymous_identities
      restart identity cascade
    `);
    actor = (
      await new StudioAuthService({
        persistence: studio,
        environment: 'test',
        mockAdminEnabled: true,
        now: () => new Date(FIXED_TIME),
      }).createDevelopmentSession()
    ).actor;
    await new ThreeKingdomsCanonicalImporter({ persistence: studio, now: () => FIXED_TIME }).import(
      actor,
    );
    contentPacks = new ContentPackService({ persistence: studio, now: () => FIXED_TIME });
    for (const fileName of PACK_FILES) await contentPacks.import(actor, readPack(fileName));
    publication = new StudioPublicationService({ persistence: studio, now: () => FIXED_TIME });
    authoring = new StudioAuthoringService({ persistence: studio, now: () => FIXED_TIME });
    published = new PublishedContentService(studio);
    harness = createHarness(cloud, published);
  }, 30_000);

  afterAll(async () => {
    await cloud?.close();
    await studio?.close();
    await sql?.end({ timeout: 5 });
    if (admin && integrationDatabase) {
      await admin.unsafe(`drop database if exists "${integrationDatabase}" with (force)`);
      await admin.end({ timeout: 5 });
    }
  });

  async function publishTest(testSlug: string, keySuffix = 'v1') {
    const snapshot = await studio.readSnapshot();
    const test = snapshot.tests.find((candidate) => candidate.slug === testSlug)!;
    return publication.publish(actor, {
      testId: test.id,
      expectedRevision: test.revision,
      idempotencyKey: `gate5-${testSlug}-${keySuffix}-${randomUUID()}`,
      notes: `Gate 5 integration ${keySuffix}`,
      status: 'published',
    });
  }

  async function publishAll() {
    const snapshot = await studio.readSnapshot();
    for (const test of snapshot.tests) await publishTest(test.slug);
  }

  it('1/2 fresh migration and Gate4-to-Gate5 upgrade are repeat-safe without backfilling old attempts', async () => {
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS_FOLDER });
    const counts = await sql<{ tables: number; triggers: number }[]>`
      select
        (select count(*)::int from information_schema.tables
          where table_schema = 'public' and table_type = 'BASE TABLE') as tables,
        (select count(distinct trigger_name)::int from information_schema.triggers
          where trigger_schema = 'public') as triggers
    `;
    expect(counts[0]).toEqual({ tables: 52, triggers: 39 });

    const root = assertSafeRootDatabaseUrl(ROOT_DATABASE_URL!);
    const upgradeDatabase = `answer_mystery_gate5_upgrade_${process.pid}_${Date.now()}`;
    const upgradeUrl = databaseUrl(root, upgradeDatabase);
    const gate4Folder = gate4MigrationsFolder();
    await admin.unsafe(`create database "${upgradeDatabase}"`);
    const upgradeSql = postgres(upgradeUrl, { max: 4 });
    try {
      await migrate(drizzle(upgradeSql), { migrationsFolder: gate4Folder });
      await upgradeSql`
        insert into anonymous_identities (id, status, created_at, last_seen_at, expires_at)
        values ('legacy-gate3c-owner', 'active', ${FIXED_TIME}, ${FIXED_TIME}, ${addDays(FIXED_TIME, 30)})
      `;
      await upgradeSql`
        insert into test_attempts
          (id, world_id, test_id, test_version, model_version, result_template_version,
           anonymous_identity_id, user_id, origin_anonymous_identity_id, ownership_claim_id,
           status, locale, started_at, completed_at)
        values
          ('legacy-gate3c-attempt', 'three-kingdoms', 'three-kingdoms-who-are-you',
           'three-kingdoms-test-v1', 'three-kingdoms-model-v1',
           'three-kingdoms-result-template-v1', 'legacy-gate3c-owner', null,
           'legacy-gate3c-owner', null, 'in_progress', 'zh-CN', ${FIXED_TIME}, null)
      `;
      await migrate(drizzle(upgradeSql), { migrationsFolder: MIGRATIONS_FOLDER });
      await migrate(drizzle(upgradeSql), { migrationsFolder: MIGRATIONS_FOLDER });
      const legacy = await upgradeSql<{ attempts: number; bindings: number; imports: number }[]>`
        select
          (select count(*)::int from test_attempts where id = 'legacy-gate3c-attempt') as attempts,
          (select count(*)::int from attempt_publication_bindings
            where attempt_id = 'legacy-gate3c-attempt') as bindings,
          (select count(*)::int from studio_content_pack_imports) as imports
      `;
      expect(legacy[0]).toEqual({ attempts: 1, bindings: 0, imports: 0 });
    } finally {
      await upgradeSql.end({ timeout: 5 });
      await admin.unsafe(`drop database if exists "${upgradeDatabase}" with (force)`);
      if (gate4Folder.startsWith(tmpdir())) rmSync(gate4Folder, { recursive: true, force: true });
    }
  }, 60_000);

  it('3-6 Content Pack transaction rollback, idempotency, conflict, and fresh-DB round-trip are real', async () => {
    const shanhai = readPack('shanhai.content-pack.json');
    await sql`truncate table studio_content_pack_imports, studio_audit_logs, studio_commercial_configs,
      studio_result_templates, studio_local_character_vectors, studio_character_vectors,
      studio_test_characters, studio_characters, studio_option_weights, studio_options,
      studio_questions, studio_test_dimension_weights, studio_local_dimensions,
      studio_tests, studio_worlds, studio_assets restart identity cascade`;

    const failingOptionId = shanhai.questions[1]!.options[0]!.id;
    await sql.unsafe(`
      create function gate5_test_fail_pack_option() returns trigger as $$
      begin
        if new.id = '${failingOptionId}' then raise exception 'injected Content Pack rollback'; end if;
        return new;
      end;
      $$ language plpgsql;
      create trigger gate5_test_fail_pack_option before insert on studio_options
      for each row execute function gate5_test_fail_pack_option();
    `);
    try {
      await expect(contentPacks.import(actor, shanhai)).rejects.toThrow();
    } finally {
      await sql.unsafe('drop trigger if exists gate5_test_fail_pack_option on studio_options');
      await sql.unsafe('drop function if exists gate5_test_fail_pack_option()');
    }
    let snapshot = await studio.readSnapshot();
    expect(snapshot.worlds).toEqual([]);
    expect(snapshot.tests).toEqual([]);
    expect(snapshot.contentPackImports).toEqual([]);
    expect(
      (await studio.listAudit(undefined, 50)).filter(
        (entry) => entry.action === 'IMPORT_CONTENT_PACK',
      ),
    ).toEqual([]);

    const imported = await contentPacks.import(actor, shanhai);
    expect(imported.outcome).toBe('imported');
    await expect(contentPacks.import(actor, shanhai)).resolves.toMatchObject({
      outcome: 'already_imported',
      contentHash: shanhai.contentHash,
    });
    const { contentHash: _ignored, ...withoutHash } = shanhai;
    void _ignored;
    const conflict = withContentPackHash({
      ...withoutHash,
      world: {
        ...withoutHash.world,
        shortDescription: `${withoutHash.world.shortDescription} 冲突探针`,
      },
    });
    await expect(contentPacks.import(actor, conflict)).rejects.toMatchObject({
      code: 'IDEMPOTENCY_CONFLICT',
    } satisfies Partial<StudioApplicationError>);

    const exported = await contentPacks.exportDraft(shanhai.test.id, {
      packId: 'roundtrip.shanhai',
      packRevision: 1,
      source: 'Gate 5 integration round-trip',
      rights: 'Project-owned original content',
      authoringNote: 'Fresh database semantic parity probe.',
    });
    const root = assertSafeRootDatabaseUrl(ROOT_DATABASE_URL!);
    const roundtripDatabase = `answer_mystery_gate5_roundtrip_${process.pid}_${Date.now()}`;
    await admin.unsafe(`create database "${roundtripDatabase}"`);
    const roundtripUrl = databaseUrl(root, roundtripDatabase);
    const roundtripSql = postgres(roundtripUrl, { max: 2 });
    let roundtrip: StudioPersistence | undefined;
    try {
      await migrate(drizzle(roundtripSql), { migrationsFolder: MIGRATIONS_FOLDER });
      roundtrip = createPostgresStudioPersistence({
        databaseUrl: roundtripUrl,
        maximumConnections: 4,
      });
      const roundtripActor = (
        await new StudioAuthService({
          persistence: roundtrip,
          environment: 'test',
          mockAdminEnabled: true,
        }).createDevelopmentSession()
      ).actor;
      await new ContentPackService({ persistence: roundtrip }).import(roundtripActor, exported);
      const graph = await roundtrip.readSnapshot();
      expect(graph.worlds.map((entry) => entry.name)).toEqual([shanhai.world.name]);
      expect(graph.questions.map((entry) => entry.prompt)).toEqual(
        shanhai.questions.map((entry) => entry.prompt),
      );
      expect(graph.options).toHaveLength(48);
      expect(graph.characters.map((entry) => entry.name).sort()).toEqual(
        shanhai.characters.map((entry) => entry.name).sort(),
      );
    } finally {
      await roundtrip?.close();
      await roundtripSql.end({ timeout: 5 });
      await admin.unsafe(`drop database if exists "${roundtripDatabase}" with (force)`);
    }
    snapshot = await studio.readSnapshot();
    expect(snapshot.contentPackImports).toHaveLength(1);
  }, 60_000);

  it('18-20 Draft stays private, offline leaves catalog, and all five new worlds validate and publish', async () => {
    expect(await published.catalog()).toEqual([]);
    for (const test of (await studio.readSnapshot()).tests) {
      expect((await publication.validate(test.id)).blockers).toEqual([]);
      expect(await published.find(test.slug)).toBeUndefined();
    }
    await publishAll();
    expect(await published.catalog()).toHaveLength(6);
    const newWorldSlugs = new Set(PACK_FILES.map((fileName) => readPack(fileName).world.slug));
    expect(
      (await published.catalog()).filter((entry) => newWorldSlugs.has(entry.world.slug)),
    ).toHaveLength(5);
    const shanhaiTest = (await studio.readSnapshot()).tests.find(
      (test) => test.slug === 'shanhai-spirit',
    )!;
    await publication.offline(actor, {
      testId: shanhaiTest.id,
      expectedRevision: shanhaiTest.revision,
      reason: 'Gate 5 catalog exclusion probe',
    });
    expect((await published.catalog()).map((entry) => entry.test.slug)).not.toContain(
      'shanhai-spirit',
    );
    await expect(published.find('shanhai-spirit', 1)).resolves.toBeDefined();
  }, 60_000);

  it('7-13 V1 attempt stays pinned through V2, offline, historical read, and V2 retake', async () => {
    await publishTest('shanhai-spirit');
    const v1 = (await published.find('shanhai-spirit', 1))!;
    const first = await startGuest(harness, 'shanhai-spirit');
    expect(first.attempt.testVersion).toBe(v1.testVersion.id);

    const snapshot = await studio.readSnapshot();
    const question = snapshot.questions.find(
      (candidate) => candidate.testId === v1.testVersion.testId,
    )!;
    await authoring.execute(actor, {
      action: 'updateQuestion',
      id: question.id,
      expectedRevision: question.revision,
      value: {
        stableKey: question.stableKey,
        sortOrder: question.sortOrder,
        type: question.type,
        prompt: question.prompt,
        context: question.context,
        helperText: `${question.helperText} V2 publication probe`.trim(),
        required: question.required,
        questionWeight: question.questionWeight,
      },
    });
    await publishTest('shanhai-spirit', 'v2');
    const v2 = (await published.find('shanhai-spirit'))!;
    expect(v2.publication.versionNumber).toBe(2);

    await answerAll(harness, first.principal, first.attempt.id, v1);
    const firstCompletion = await harness.attempts.completeAttempt({
      principal: first.principal,
      attemptId: first.attempt.id,
    });
    expect(firstCompletion.attempt.testVersion).toBe(v1.testVersion.id);
    expect(firstCompletion.resultSnapshot.resultContentSnapshot.publicationVersion).toBe(1);
    const frozenResult = structuredClone(firstCompletion.resultSnapshot);

    const retake = await harness.attempts.startAttempt({
      principal: first.principal,
      testSlug: 'shanhai-spirit',
    });
    expect(retake.testVersion).toBe(v2.testVersion.id);
    const fresh = await startGuest(harness, 'shanhai-spirit');
    expect(fresh.attempt.testVersion).toBe(v2.testVersion.id);

    const currentTest = (await studio.readSnapshot()).tests.find(
      (test) => test.slug === 'shanhai-spirit',
    )!;
    await publication.offline(actor, {
      testId: currentTest.id,
      expectedRevision: currentTest.revision,
      reason: 'Offline while V2 attempts remain active',
    });
    const blockedGuest = await harness.guestSessions.issue();
    await expect(
      harness.attempts.startOrResumeAttempt({
        principal: {
          kind: 'anonymous',
          anonymousIdentityId: blockedGuest.anonymousIdentity.id,
        },
        testSlug: 'shanhai-spirit',
      }),
    ).rejects.toMatchObject({
      code: 'TEST_NOT_AVAILABLE',
    } satisfies Partial<AnonymousAttemptApplicationError>);

    await answerAll(harness, first.principal, retake.id, v2, 1);
    await answerAll(harness, fresh.principal, fresh.attempt.id, v2, 2);
    await expect(
      harness.attempts.completeAttempt({ principal: first.principal, attemptId: retake.id }),
    ).resolves.toMatchObject({ attempt: { testVersion: v2.testVersion.id } });
    await expect(
      harness.attempts.completeAttempt({ principal: fresh.principal, attemptId: fresh.attempt.id }),
    ).resolves.toMatchObject({ attempt: { testVersion: v2.testVersion.id } });
    await expect(published.find('shanhai-spirit')).resolves.toBeUndefined();
    await expect(published.find('shanhai-spirit', 1)).resolves.toEqual(v1);
    const stored = await cloud.unitOfWork.run((repositories) =>
      repositories.resultSnapshots.findByAttemptId(first.attempt.id),
    );
    expect(stored).toEqual([frozenResult]);
  }, 60_000);

  it('14-17 multi-world attempts claim once, reject cross-user takeover, and preserve archive snapshots', async () => {
    await publishAll();
    const guest = await harness.guestSessions.issue();
    const principal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: guest.anonymousIdentity.id,
    };
    const [shanhaiAttempt, jianghuAttempt] = await Promise.all([
      harness.attempts.startOrResumeAttempt({ principal, testSlug: 'shanhai-spirit' }),
      harness.attempts.startOrResumeAttempt({ principal, testSlug: 'jianghu-role' }),
    ]);
    expect(shanhaiAttempt.id).not.toBe(jianghuAttempt.id);
    const shanhai = (await published.find('shanhai-spirit'))!;
    const jianghu = (await published.find('jianghu-role'))!;
    await Promise.all([
      answerAll(harness, principal, shanhaiAttempt.id, shanhai),
      answerAll(harness, principal, jianghuAttempt.id, jianghu, 1),
    ]);
    const [shanhaiResult, jianghuResult] = await Promise.all([
      harness.attempts.completeAttempt({ principal, attemptId: shanhaiAttempt.id }),
      harness.attempts.completeAttempt({ principal, attemptId: jianghuAttempt.id }),
    ]);
    const frozen = [
      structuredClone(shanhaiResult.resultSnapshot),
      structuredClone(jianghuResult.resultSnapshot),
    ];

    const firstUser = await harness.mockAuth.register({ providerSubject: 'gate5-claim-user-a' });
    const secondUser = await harness.mockAuth.register({ providerSubject: 'gate5-claim-user-b' });
    const claims = await Promise.allSettled([
      harness.claims.claimGuestHistory({
        principal: firstUser.principal,
        rawGuestToken: guest.rawToken,
        idempotencyKey: 'gate5-multi-world-claim-a',
      }),
      harness.claims.claimGuestHistory({
        principal: secondUser.principal,
        rawGuestToken: guest.rawToken,
        idempotencyKey: 'gate5-multi-world-claim-b',
      }),
    ]);
    expect(claims.filter((entry) => entry.status === 'fulfilled')).toHaveLength(1);
    expect(claims.filter((entry) => entry.status === 'rejected')).toHaveLength(1);
    const winner = claims[0]!.status === 'fulfilled' ? firstUser.principal : secondUser.principal;
    const history = await harness.archive.getHistory(winner);
    const collection = await harness.archive.getCollection(winner);
    expect(history.total).toBe(2);
    expect(history.exploredWorldCount).toBe(2);
    expect(new Set(history.attempts.map((attempt) => attempt.worldSlug))).toEqual(
      new Set(['shanhai', 'jianghu']),
    );
    expect(collection.totalIdentities).toBe(2);
    expect(new Set(collection.entries.map((entry) => entry.worldSlug))).toEqual(
      new Set(['shanhai', 'jianghu']),
    );
    await expect(
      sql`update result_snapshots set match_score = 1 where attempt_id = ${shanhaiAttempt.id}`,
    ).rejects.toThrow();
    const persisted = await cloud.unitOfWork.run((repositories) =>
      repositories.resultSnapshots.findByAttemptIds([shanhaiAttempt.id, jianghuAttempt.id]),
    );
    expect(persisted).toEqual(expect.arrayContaining(frozen));
  }, 60_000);

  it('concurrency: two tabs, start/complete/claim, publish/start, publish/complete, offline/start and offline/complete settle safely', async () => {
    await publishTest('shanhai-spirit');
    const v1 = (await published.find('shanhai-spirit'))!;
    const guest = await harness.guestSessions.issue();
    const principal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: guest.anonymousIdentity.id,
    };
    const duplicateStarts = await Promise.all(
      Array.from({ length: 6 }, () =>
        harness.attempts.startOrResumeAttempt({ principal, testSlug: 'shanhai-spirit' }),
      ),
    );
    expect(new Set(duplicateStarts.map((attempt) => attempt.id)).size).toBe(1);
    const attempt = duplicateStarts[0]!;
    await answerAll(harness, principal, attempt.id, v1);
    const duplicateCompletions = await Promise.all(
      Array.from({ length: 5 }, () =>
        harness.attempts.completeAttempt({ principal, attemptId: attempt.id }),
      ),
    );
    expect(new Set(duplicateCompletions.map((entry) => entry.resultSnapshot.id)).size).toBe(1);

    const registered = await harness.mockAuth.register({ providerSubject: 'gate5-claim-race' });
    const duplicateClaims = await Promise.all(
      Array.from({ length: 5 }, () =>
        harness.claims.claimGuestHistory({
          principal: registered.principal,
          rawGuestToken: guest.rawToken,
          idempotencyKey: 'gate5-concurrent-claim-key',
        }),
      ),
    );
    expect(new Set(duplicateClaims.map((entry) => entry.claimId)).size).toBe(1);

    const snapshot = await studio.readSnapshot();
    const question = snapshot.questions.find(
      (candidate) => candidate.testId === v1.testVersion.testId,
    )!;
    await authoring.execute(actor, {
      action: 'updateQuestion',
      id: question.id,
      expectedRevision: question.revision,
      value: {
        stableKey: question.stableKey,
        sortOrder: question.sortOrder,
        type: question.type,
        prompt: question.prompt,
        context: question.context,
        helperText: 'concurrent V2',
        required: question.required,
        questionWeight: question.questionWeight,
      },
    });
    const raceGuest = await harness.guestSessions.issue();
    const racePrincipal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: raceGuest.anonymousIdentity.id,
    };
    const [publishedV2, racedAttempt] = await Promise.all([
      publishTest('shanhai-spirit', 'concurrent-v2'),
      harness.attempts.startOrResumeAttempt({
        principal: racePrincipal,
        testSlug: 'shanhai-spirit',
      }),
    ]);
    const racedDefinition = await published.findByBinding({
      testId: racedAttempt.testId,
      testVersionId: racedAttempt.testVersion,
      modelVersionId: racedAttempt.modelVersion,
      resultTemplateVersionId: racedAttempt.resultTemplateVersion,
    });
    expect(racedDefinition).toBeDefined();
    expect([v1.testVersion.id, publishedV2.publication.testVersionId]).toContain(
      racedAttempt.testVersion,
    );
    await answerAll(harness, racePrincipal, racedAttempt.id, racedDefinition!);

    const currentTest = (await studio.readSnapshot()).tests.find(
      (test) => test.slug === 'shanhai-spirit',
    )!;
    const completeAndOffline = await Promise.allSettled([
      harness.attempts.completeAttempt({ principal: racePrincipal, attemptId: racedAttempt.id }),
      publication.offline(actor, {
        testId: currentTest.id,
        expectedRevision: currentTest.revision,
        reason: 'concurrent offline versus existing completion',
      }),
    ]);
    expect(completeAndOffline.every((entry) => entry.status === 'fulfilled')).toBe(true);

    await publishTest('shanhai-spirit', 'reopen-v3');
    const offlineRaceGuest = await harness.guestSessions.issue();
    const offlineRacePrincipal = {
      kind: 'anonymous' as const,
      anonymousIdentityId: offlineRaceGuest.anonymousIdentity.id,
    };
    const beforeOffline = (await studio.readSnapshot()).tests.find(
      (test) => test.slug === 'shanhai-spirit',
    )!;
    const startAndOffline = await Promise.allSettled([
      harness.attempts.startOrResumeAttempt({
        principal: offlineRacePrincipal,
        testSlug: 'shanhai-spirit',
      }),
      publication.offline(actor, {
        testId: beforeOffline.id,
        expectedRevision: beforeOffline.revision,
        reason: 'concurrent offline versus new start',
      }),
    ]);
    const startOutcome = startAndOffline[0]!;
    expect(startAndOffline[1]!.status).toBe('fulfilled');
    if (startOutcome.status === 'fulfilled') {
      const definition = await published.findByBinding({
        testId: startOutcome.value.testId,
        testVersionId: startOutcome.value.testVersion,
        modelVersionId: startOutcome.value.modelVersion,
        resultTemplateVersionId: startOutcome.value.resultTemplateVersion,
      });
      expect(definition).toBeDefined();
      await answerAll(harness, offlineRacePrincipal, startOutcome.value.id, definition!);
      await expect(
        harness.attempts.completeAttempt({
          principal: offlineRacePrincipal,
          attemptId: startOutcome.value.id,
        }),
      ).resolves.toBeDefined();
    } else {
      expect(startOutcome.reason).toMatchObject({ code: 'TEST_NOT_AVAILABLE' });
    }
  }, 90_000);
});
