import { worldUpdateFields } from '../fixtures/gate14a-content-operations';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createOpaqueTokenCodec } from '../../packages/auth/src';
import {
  FORMAL_THREE_KINGDOMS_CONTENT,
  PublishedContentService,
  StudioAuthService,
  StudioAuthoringService,
  StudioPublicationService,
  StudioSimulationService,
  THREE_KINGDOMS_ENGINE_MODEL,
  ThreeKingdomsCanonicalImporter,
  THREE_KINGDOMS_CANONICAL_SOURCE_HASH,
  createAnonymousAttemptService,
  createGuestSessionService,
  testGraphFromSnapshot,
  validateStudioGraph,
  type PublicationFailureCheckpoint,
} from '../../packages/application/src';
import {
  createPostgresCloudIdentityPersistence,
  createPostgresStudioPersistence,
} from '../../packages/database/src';
import type { StudioActor, StudioPersistence } from '../../packages/domain/src/studio-authoring';
import { scoreAttempt, type AnswerInput } from '../../packages/personality-engine/src';
import { GATE_3A_GOLDEN_PROFILES, answersForOptionIds } from '../gate-3a-three-kingdoms-helpers';

const ROOT_DATABASE_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const describePostgres = ROOT_DATABASE_URL ? describe : describe.skip;
const MIGRATIONS_FOLDER = resolve(
  fileURLToPath(new URL('../../packages/database/drizzle', import.meta.url)),
);
const TEST_ID = FORMAL_THREE_KINGDOMS_CONTENT.versions.testId;
const TEST_SLUG = 'three-kingdoms';
const FIXED_TIME = '2026-08-24T06:00:00.000Z';

function assertSafeRootDatabaseUrl(raw: string): URL {
  const url = new URL(raw);
  if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
    throw new Error('Gate 4 PostgreSQL tests require a loopback database');
  }
  const database = decodeURIComponent(url.pathname.slice(1)).toLowerCase();
  if (!database.includes('answer_mystery') || !database.includes('test')) {
    throw new Error('Gate 4 PostgreSQL tests require an answer_mystery test database');
  }
  return url;
}

function databaseUrl(base: URL, database: string): string {
  const next = new URL(base);
  next.pathname = `/${database}`;
  return next.toString();
}

function actorPermissions(): StudioActor['permissions'] {
  return [
    'VIEW_CONTENT',
    'EDIT_CONTENT',
    'PUBLISH_CONTENT',
    'VIEW_USERS',
    'VIEW_USER_LIFECYCLE',
    'VIEW_AUDIT',
  ];
}

function finiteNumbers(value: unknown): boolean {
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(finiteNumbers);
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).every(finiteNumbers);
  }
  return true;
}

function publicScoreShape(value: ReturnType<typeof scoreAttempt>) {
  return {
    globalVector: value.globalVector,
    localVector: value.localVector,
    matchVector: value.matchVector,
    finalCharacterId: value.finalCharacterId,
    matchScore: value.matchScore,
    topMatches: value.topMatches,
  };
}

describePostgres.sequential('Gate 4 Studio real PostgreSQL closure', () => {
  let admin: Sql;
  let sql: Sql;
  let integrationUrl: string;
  let integrationDatabase: string;
  let persistence: StudioPersistence;
  let actor: StudioActor;
  let authoring: StudioAuthoringService;
  let publication: StudioPublicationService;

  beforeAll(async () => {
    const root = assertSafeRootDatabaseUrl(ROOT_DATABASE_URL!);
    integrationDatabase = `answer_mystery_gate4_it_${process.pid}_${Date.now()}`;
    if (!/^[a-z0-9_]+$/.test(integrationDatabase)) throw new Error('Unsafe test database name');
    admin = postgres(databaseUrl(root, 'postgres'), { max: 1 });
    await admin.unsafe(`create database "${integrationDatabase}"`);
    integrationUrl = databaseUrl(root, integrationDatabase);
    sql = postgres(integrationUrl, { max: 16 });
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS_FOLDER });
    persistence = createPostgresStudioPersistence({
      databaseUrl: integrationUrl,
      maximumConnections: 12,
      applicationName: 'answer-mystery-gate4-integration',
    });
  }, 30_000);

  beforeEach(async () => {
    await sql.unsafe(`
      truncate table
        studio_current_publications, studio_audit_logs, studio_publications,
        published_result_template_versions, published_model_versions, published_test_versions,
        studio_canonical_imports, studio_commercial_configs, studio_result_templates,
        studio_local_character_vectors, studio_character_vectors, studio_test_characters,
        studio_characters, studio_option_weights, studio_options, studio_questions,
        studio_test_dimension_weights,
        studio_local_dimensions, studio_global_dimensions, studio_tests, studio_worlds,
        studio_assets, studio_admin_sessions, studio_admin_users,
        result_snapshots, answers, test_attempts, identity_claim_requests, identity_claims,
        auth_session_credentials, guest_session_credentials, auth_identities, users,
        anonymous_identities
      restart identity cascade
    `);
    const auth = new StudioAuthService({
      persistence,
      environment: 'test',
      mockAdminEnabled: true,
      now: () => new Date(FIXED_TIME),
    });
    actor = (await auth.createDevelopmentSession()).actor;
    expect(actor.permissions).toEqual(actorPermissions());
    const importer = new ThreeKingdomsCanonicalImporter({
      persistence,
      now: () => FIXED_TIME,
    });
    await importer.import(actor);
    authoring = new StudioAuthoringService({ persistence });
    publication = new StudioPublicationService({ persistence });
  });

  afterAll(async () => {
    await persistence?.close();
    await sql?.end({ timeout: 5 });
    if (admin && integrationDatabase) {
      await admin.unsafe(`drop database if exists "${integrationDatabase}" with (force)`);
      await admin.end({ timeout: 5 });
    }
  });

  it('migrates and repeat-migrates all 52 tables with 39 database protection triggers', async () => {
    await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS_FOLDER });
    const tables = await sql<{ count: number }[]>`
      select count(*)::int as count from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
    `;
    const triggers = await sql<{ count: number }[]>`
      select count(distinct trigger_name)::int as count
      from information_schema.triggers where trigger_schema = 'public'
    `;
    expect(tables[0]?.count).toBe(52);
    // The original 37 guards plus Gate 7's explicit-preference guard and Gate 11's deletion-receipt guard.
    expect(triggers[0]?.count).toBe(39);
    await expect(persistence.ping()).resolves.toBeUndefined();
  });

  it('imports canonical content idempotently with exact IDs, ordering, weights, vectors, and restart durability', async () => {
    const snapshot = await persistence.readSnapshot();
    const source = FORMAL_THREE_KINGDOMS_CONTENT;
    expect(snapshot.worlds).toHaveLength(1);
    expect(snapshot.tests).toHaveLength(1);
    expect(snapshot.questions.map((question) => question.id)).toEqual(
      source.test.questions.map((question) => question.questionId),
    );
    expect(snapshot.options).toHaveLength(48);
    expect(
      snapshot.testCharacters
        .filter((link) => link.testId === TEST_ID)
        .sort((left, right) => left.sortOrder - right.sortOrder)
        .map((link) => link.characterId),
    ).toEqual(source.characters.map((character) => character.characterId));
    expect(snapshot.canonicalImports).toMatchObject([
      {
        sourceHash: THREE_KINGDOMS_CANONICAL_SOURCE_HASH,
        provenance: 'packages/domain/src/three-kingdoms/v1.ts#THREE_KINGDOMS_V1_CANDIDATE',
      },
    ]);

    const localIdByStableKey = new Map(
      snapshot.localDimensions.map((dimension) => [dimension.stableKey, dimension.id]),
    );
    for (const [questionIndex, question] of source.test.questions.entries()) {
      expect(snapshot.questions[questionIndex]?.sortOrder).toBe(questionIndex);
      const storedOptions = snapshot.options.filter(
        (option) => option.questionId === question.questionId,
      );
      expect(storedOptions.map((option) => option.id)).toEqual(
        question.options.map((option) => option.optionId),
      );
      for (const [optionIndex, option] of question.options.entries()) {
        expect(storedOptions[optionIndex]?.sortOrder).toBe(optionIndex);
        const actual = snapshot.optionWeights
          .filter((weight) => weight.optionId === option.optionId)
          .map((weight) => [weight.dimensionId, weight.weight] as const)
          .sort(([left], [right]) => left.localeCompare(right));
        const expected = option.effects
          .map(
            (effect) =>
              [
                localIdByStableKey.get(effect.dimensionId) ?? effect.dimensionId,
                effect.effect,
              ] as const,
          )
          .sort(([left], [right]) => left.localeCompare(right));
        expect(actual).toEqual(expected);
      }
    }
    for (const character of source.characters) {
      const global = Object.fromEntries(
        snapshot.characterVectors
          .filter((vector) => vector.characterId === character.characterId)
          .map((vector) => [vector.dimensionId, vector.value]),
      );
      const local = Object.fromEntries(
        snapshot.localCharacterVectors
          .filter((vector) => vector.characterId === character.characterId)
          .map((vector) => [
            snapshot.localDimensions.find((dimension) => dimension.id === vector.dimensionId)
              ?.stableKey,
            vector.value,
          ]),
      );
      expect(global).toEqual(character.globalVector);
      expect(local).toEqual(character.localVector);
    }

    const repeated = await new ThreeKingdomsCanonicalImporter({ persistence }).import(actor);
    expect(repeated.outcome).toBe('already_imported');
    const restarted = createPostgresStudioPersistence({
      databaseUrl: integrationUrl,
      maximumConnections: 2,
    });
    try {
      await expect(restarted.readSnapshot()).resolves.toMatchObject({
        worlds: [{ id: source.versions.worldId }],
        tests: [{ id: source.versions.testId }],
      });
    } finally {
      await restarted.close();
    }
  });

  it('protects frozen worlds and propagates isolated draft world edits without touching canonical content', async () => {
    const before = await persistence.readSnapshot();
    const frozenWorld = before.worlds[0]!;
    const { id: frozenId, revision: frozenRevision } = frozenWorld;
    const frozenValue = worldUpdateFields(frozenWorld);
    await expect(
      authoring.execute(actor, {
        action: 'updateWorld',
        id: frozenId,
        expectedRevision: frozenRevision,
        value: { ...frozenValue, name: 'must not change frozen content' },
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    const world = (await authoring.execute(actor, {
      action: 'createWorld',
      value: {
        slug: 'draft-world-revision-probe',
        name: 'Draft world revision probe',
        shortDescription: '',
        longDescription: '',
        status: 'draft',
        themeKey: 'fixture-theme',
        coverAsset: null,
        heroAsset: null,
        sortOrder: 99,
      },
    })) as typeof frozenWorld;
    const sibling = (await authoring.execute(actor, {
      action: 'createTest',
      value: {
        worldId: world.id,
        slug: 'same-world-revision-probe',
        name: 'Same-world revision probe',
        subtitle: '',
        description: '',
        testType: 'side',
        estimatedMinutes: 2,
        coverAsset: null,
        heroAsset: null,
        locale: 'zh-CN',
        algorithmVersion: 'answer-mystery-weighted-rms-v1',
      },
    })) as { readonly id: string; readonly status: string; readonly revision: number };
    expect(sibling).toMatchObject({ status: 'draft', revision: 1 });
    const second = (await authoring.execute(actor, {
      action: 'duplicateTest',
      id: sibling.id,
      expectedRevision: 1,
      newName: 'Second revision probe',
      newSlug: 'second-world-revision-probe',
    })) as { readonly id: string };

    await authoring.execute(actor, {
      action: 'updateWorld',
      id: world.id,
      expectedRevision: world.revision,
      value: {
        slug: world.slug,
        name: `${world.name} · F1`,
        shortDescription: 'F1 world revision propagation',
        longDescription: world.longDescription,
        status: world.status,
        themeKey: world.themeKey,
        coverAsset: world.coverAsset,
        heroAsset: world.heroAsset,
        sortOrder: world.sortOrder,
      },
    });
    const changed = await persistence.readSnapshot();
    expect(changed.tests.find((test) => test.id === second.id)?.revision).toBe(2);
    expect(changed.tests.find((test) => test.id === sibling.id)?.revision).toBe(2);
    expect(changed.worlds.find((entry) => entry.id === frozenWorld.id)).toEqual(frozenWorld);
    expect(changed.tests.find((test) => test.id === TEST_ID)?.revision).toBe(1);

    await expect(
      publication.publish(actor, {
        testId: sibling.id,
        expectedRevision: 1,
        idempotencyKey: 'stale-after-world-change',
        notes: 'must not create partial artifacts',
        status: 'published',
      }),
    ).rejects.toMatchObject({ code: 'EDIT_CONFLICT' });
    const counts = await sql<
      {
        tests: number;
        models: number;
        results: number;
        publications: number;
        pointers: number;
      }[]
    >`
      select
        (select count(*)::int from published_test_versions) as tests,
        (select count(*)::int from published_model_versions) as models,
        (select count(*)::int from published_result_template_versions) as results,
        (select count(*)::int from studio_publications) as publications,
        (select count(*)::int from studio_current_publications) as pointers
    `;
    expect(counts[0]).toEqual({ tests: 0, models: 0, results: 0, publications: 0, pointers: 0 });

    const refreshed = await publication.publish(actor, {
      testId: TEST_ID,
      expectedRevision: 1,
      idempotencyKey: 'refreshed-after-world-change',
      notes: 'publish the refreshed graph',
      status: 'published',
    });
    expect(refreshed.publication.versionNumber).toBe(1);
    const definition = await new PublishedContentService(persistence).find(TEST_SLUG);
    expect(definition?.testVersion.sourceDraftRevision).toBe(1);
    expect(definition?.testVersion.snapshot.world).toMatchObject({
      name: frozenWorld.name,
      shortDescription: frozenWorld.shortDescription,
    });
  });

  it('forces new tests to draft and preserves lifecycle and world in ordinary application edits', async () => {
    const snapshot = await persistence.readSnapshot();
    const originalWorld = snapshot.worlds[0]!;
    const otherWorld = (await authoring.execute(actor, {
      action: 'createWorld',
      value: {
        slug: 'lifecycle-other-world',
        name: 'Lifecycle other world',
        shortDescription: '',
        longDescription: '',
        status: 'draft',
        themeKey: 'echo-threshold',
        coverAsset: null,
        heroAsset: null,
        sortOrder: 1,
      },
    })) as { readonly id: string };
    const forgedCreate = {
      action: 'createTest',
      value: {
        worldId: originalWorld.id,
        slug: 'lifecycle-guard-test',
        name: 'Lifecycle guard test',
        subtitle: '',
        description: '',
        testType: 'side',
        status: 'published',
        estimatedMinutes: 2,
        coverAsset: null,
        heroAsset: null,
        locale: 'zh-CN',
        algorithmVersion: 'answer-mystery-weighted-rms-v1',
      },
    } as unknown as Parameters<typeof authoring.execute>[1];
    const created = (await authoring.execute(actor, forgedCreate)) as {
      readonly id: string;
      readonly worldId: string;
      readonly status: string;
      readonly revision: number;
    };
    expect(created).toMatchObject({ worldId: originalWorld.id, status: 'draft' });

    const forgedUpdate = {
      action: 'updateTest',
      id: created.id,
      expectedRevision: created.revision,
      value: {
        worldId: otherWorld.id,
        status: 'offline',
        slug: 'lifecycle-guard-test',
        name: 'Lifecycle guard test updated',
        subtitle: '',
        description: '',
        testType: 'side',
        estimatedMinutes: 2,
        coverAsset: null,
        heroAsset: null,
        locale: 'zh-CN',
        algorithmVersion: 'answer-mystery-weighted-rms-v1',
      },
    } as unknown as Parameters<typeof authoring.execute>[1];
    const updated = (await authoring.execute(actor, forgedUpdate)) as {
      readonly worldId: string;
      readonly status: string;
      readonly name: string;
    };
    expect(updated).toMatchObject({
      worldId: originalWorld.id,
      status: 'draft',
      name: 'Lifecycle guard test updated',
    });
  });

  it('protects optimistic edits and duplicates a draft without reusing question, option, or stable IDs', async () => {
    const before = await persistence.readSnapshot();
    const question = before.questions[0]!;
    const first = authoring.execute(actor, {
      action: 'updateQuestion',
      id: question.id,
      expectedRevision: question.revision,
      value: {
        stableKey: question.stableKey,
        sortOrder: question.sortOrder,
        type: question.type,
        prompt: `${question.prompt} A`,
        context: question.context,
        helperText: question.helperText,
        required: question.required,
        questionWeight: question.questionWeight,
      },
    });
    const second = authoring.execute(actor, {
      action: 'updateQuestion',
      id: question.id,
      expectedRevision: question.revision,
      value: {
        stableKey: question.stableKey,
        sortOrder: question.sortOrder,
        type: question.type,
        prompt: `${question.prompt} B`,
        context: question.context,
        helperText: question.helperText,
        required: question.required,
        questionWeight: question.questionWeight,
      },
    });
    const settled = await Promise.allSettled([first, second]);
    expect(settled.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(settled.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(settled.find((result) => result.status === 'rejected')).toMatchObject({
      reason: { code: 'EDIT_CONFLICT' },
    });
    const afterConflict = await persistence.readSnapshot();
    expect(
      afterConflict.questions.find((candidate) => candidate.id === question.id)?.prompt,
    ).toMatch(/ A$| B$/);

    const sourceTest = afterConflict.tests.find((test) => test.id === TEST_ID)!;
    const duplicate = (await authoring.execute(actor, {
      action: 'duplicateTest',
      id: sourceTest.id,
      expectedRevision: sourceTest.revision,
      newName: '三国角色测试副本',
      newSlug: 'three-kingdoms-copy',
    })) as { readonly id: string };
    const copied = await persistence.readSnapshot();
    const sourceQuestions = copied.questions.filter((entry) => entry.testId === TEST_ID);
    const copiedQuestions = copied.questions.filter((entry) => entry.testId === duplicate.id);
    expect(copiedQuestions).toHaveLength(sourceQuestions.length);
    expect(new Set(copiedQuestions.map((entry) => entry.id))).not.toEqual(
      new Set(sourceQuestions.map((entry) => entry.id)),
    );
    expect(new Set(copiedQuestions.map((entry) => entry.stableKey)).size).toBe(
      copiedQuestions.length,
    );
    const copiedOptionIds = new Set(
      copied.options
        .filter((option) => copiedQuestions.some((entry) => entry.id === option.questionId))
        .map((option) => option.id),
    );
    expect(
      [...copiedOptionIds].some((id) => before.options.some((option) => option.id === id)),
    ).toBe(false);
    const sourceLocalVectors = copied.localCharacterVectors.filter(
      (vector) => vector.testId === TEST_ID,
    );
    const copiedLocalVectors = copied.localCharacterVectors.filter(
      (vector) => vector.testId === duplicate.id,
    );
    const sourceLocalDimensionIds = new Set(
      copied.localDimensions
        .filter((dimension) => dimension.testId === TEST_ID)
        .map((dimension) => dimension.id),
    );
    const copiedLocalDimensionIds = new Set(
      copied.localDimensions
        .filter((dimension) => dimension.testId === duplicate.id)
        .map((dimension) => dimension.id),
    );
    expect(sourceLocalVectors).toHaveLength(before.localCharacterVectors.length);
    expect(copiedLocalVectors).toHaveLength(sourceLocalVectors.length);
    expect(
      sourceLocalVectors.every((vector) => sourceLocalDimensionIds.has(vector.dimensionId)),
    ).toBe(true);
    expect(
      copiedLocalVectors.every((vector) => copiedLocalDimensionIds.has(vector.dimensionId)),
    ).toBe(true);
    expect([...copiedLocalDimensionIds].some((id) => sourceLocalDimensionIds.has(id))).toBe(false);
    expect(copied.publications.filter((entry) => entry.testId === duplicate.id)).toEqual([]);

    const freshTest = (await authoring.execute(actor, {
      action: 'createTest',
      value: {
        worldId: sourceTest.worldId,
        slug: 'dimension-defaults-test',
        name: 'Dimension defaults test',
        subtitle: '',
        description: '',
        testType: 'side',
        estimatedMinutes: 1,
        coverAsset: null,
        heroAsset: null,
        locale: 'zh-CN',
        algorithmVersion: 'answer-mystery-weighted-rms-v1',
      },
    })) as { readonly id: string; readonly revision: number };
    let afterFreshCreate = await persistence.readSnapshot();
    expect(
      afterFreshCreate.testDimensionWeights.filter((weight) => weight.testId === freshTest.id),
    ).toHaveLength(8);
    await sql`delete from studio_test_dimension_weights where test_id = ${freshTest.id} and dimension_id = 'risk'`;
    await authoring.execute(actor, {
      action: 'updateTest',
      id: freshTest.id,
      expectedRevision: freshTest.revision,
      value: {
        slug: 'dimension-defaults-test',
        name: 'Dimension defaults test',
        subtitle: '',
        description: '',
        testType: 'side',
        estimatedMinutes: 1,
        coverAsset: null,
        heroAsset: null,
        locale: 'zh-CN',
        algorithmVersion: 'answer-mystery-weighted-rms-v1',
      },
    });
    afterFreshCreate = await persistence.readSnapshot();
    expect(
      afterFreshCreate.testDimensionWeights.filter((weight) => weight.testId === freshTest.id),
    ).toHaveLength(8);
  });

  it('advances the owning test revision for every mutable publication dependency', async () => {
    const revision = async (testId: string = TEST_ID) =>
      (await persistence.readSnapshot()).tests.find((test) => test.id === testId)!.revision;
    const expectSourceTouch = async (work: () => Promise<unknown>) => {
      const beforeRevision = await revision();
      await work();
      expect(await revision()).toBe(beforeRevision + 1);
    };

    let snapshot = await persistence.readSnapshot();
    let test = snapshot.tests.find((candidate) => candidate.id === TEST_ID)!;
    await expectSourceTouch(() =>
      authoring.execute(actor, {
        action: 'updateTest',
        id: test.id,
        expectedRevision: test.revision,
        value: {
          slug: test.slug,
          name: test.name,
          subtitle: `${test.subtitle} F1`,
          description: test.description,
          testType: test.testType,
          estimatedMinutes: test.estimatedMinutes,
          coverAsset: test.coverAsset,
          heroAsset: test.heroAsset,
          locale: test.locale,
          algorithmVersion: 'answer-mystery-weighted-rms-v1',
        },
      }),
    );

    snapshot = await persistence.readSnapshot();
    const question = snapshot.questions[0]!;
    await expectSourceTouch(() =>
      authoring.execute(actor, {
        action: 'updateQuestion',
        id: question.id,
        expectedRevision: question.revision,
        value: {
          stableKey: question.stableKey,
          sortOrder: question.sortOrder,
          type: question.type,
          prompt: question.prompt,
          context: `${question.context} F1`,
          helperText: question.helperText,
          required: question.required,
          questionWeight: question.questionWeight,
        },
      }),
    );

    snapshot = await persistence.readSnapshot();
    let option = snapshot.options.find((candidate) => candidate.questionId === question.id)!;
    await expectSourceTouch(() =>
      authoring.execute(actor, {
        action: 'updateOption',
        id: option.id,
        expectedRevision: option.revision,
        value: {
          stableKey: option.stableKey,
          sortOrder: option.sortOrder,
          label: option.label,
          description: `${option.description} F1`,
          asset: option.asset,
        },
      }),
    );

    snapshot = await persistence.readSnapshot();
    option = snapshot.options.find((candidate) => candidate.id === option.id)!;
    const weights = snapshot.optionWeights
      .filter((weight) => weight.optionId === option.id)
      .map((weight) => ({ dimensionId: weight.dimensionId, weight: weight.weight }));
    await expectSourceTouch(() =>
      authoring.execute(actor, {
        action: 'replaceOptionWeights',
        optionId: option.id,
        expectedRevision: option.revision,
        weights,
      }),
    );

    await expectSourceTouch(() =>
      authoring.execute(actor, {
        action: 'createLocalDimension',
        testId: TEST_ID,
        value: {
          stableKey: 'f1-revision-probe',
          label: 'F1 revision probe',
          lowLabel: 'Low',
          highLabel: 'High',
          modelWeight: 1,
          sortOrder: 99,
        },
      }),
    );

    snapshot = await persistence.readSnapshot();
    test = snapshot.tests.find((candidate) => candidate.id === TEST_ID)!;
    const duplicate = (await authoring.execute(actor, {
      action: 'duplicateTest',
      id: TEST_ID,
      expectedRevision: test.revision,
      newSlug: 'revision-propagation-copy',
      newName: 'Revision propagation copy',
    })) as { readonly id: string };
    const expectSharedCharacterTouch = async (work: () => Promise<unknown>) => {
      const sourceBefore = await revision(TEST_ID);
      const copyBefore = await revision(duplicate.id);
      await work();
      expect(await revision(TEST_ID)).toBe(sourceBefore + 1);
      expect(await revision(duplicate.id)).toBe(copyBefore + 1);
    };

    snapshot = await persistence.readSnapshot();
    let character = snapshot.characters.find((candidate) =>
      snapshot.testCharacters.some(
        (link) => link.testId === TEST_ID && link.characterId === candidate.id,
      ),
    )!;
    await expectSharedCharacterTouch(() =>
      authoring.execute(actor, {
        action: 'updateCharacter',
        id: character.id,
        expectedRevision: character.revision,
        value: {
          stableKey: character.stableKey,
          name: character.name,
          shortTitle: `${character.shortTitle} F1`,
          summary: character.summary,
          keywords: [...character.keywords],
          freeExplanation: character.freeExplanation,
          portraitAsset: character.portraitAsset,
          shareAsset: character.shareAsset,
          status: character.status,
        },
      }),
    );

    snapshot = await persistence.readSnapshot();
    character = snapshot.characters.find((candidate) => candidate.id === character.id)!;
    const globalVectors = snapshot.characterVectors
      .filter((vector) => vector.characterId === character.id)
      .map((vector) => ({ dimensionId: vector.dimensionId, value: vector.value }));
    const localVectors = snapshot.localCharacterVectors
      .filter((vector) => vector.characterId === character.id && vector.testId === TEST_ID)
      .map((vector) => ({ dimensionId: vector.dimensionId, value: vector.value }));
    await expectSharedCharacterTouch(() =>
      authoring.execute(actor, {
        action: 'replaceCharacterVectors',
        characterId: character.id,
        testId: TEST_ID,
        expectedRevision: character.revision,
        globalVectors,
        localVectors,
      }),
    );

    snapshot = await persistence.readSnapshot();
    const template = snapshot.resultTemplates.find(
      (candidate) => candidate.characterId === character.id && candidate.locale === test.locale,
    )!;
    await expectSharedCharacterTouch(() =>
      authoring.execute(actor, {
        action: 'upsertResultTemplate',
        characterId: character.id,
        locale: template.locale,
        expectedRevision: template.revision,
        value: {
          headline: template.headline,
          tagline: `${template.tagline} F1`,
          keywords: [...template.keywords],
          whyLines: [...template.whyLines],
          freeSummary: template.freeSummary,
          deepReportPreview: template.deepReportPreview,
          shareLine: template.shareLine,
        },
      }),
    );

    snapshot = await persistence.readSnapshot();
    const commercial = snapshot.commercialConfigs.find(
      (candidate) => candidate.testId === TEST_ID,
    )!;
    await expectSourceTouch(() =>
      authoring.execute(actor, {
        action: 'upsertCommercialConfig',
        testId: TEST_ID,
        expectedRevision: commercial.revision,
        value: {
          freeResultEnabled: commercial.freeResultEnabled,
          deepReportEnabled: commercial.deepReportEnabled,
          displayPrice: commercial.displayPrice,
          currency: 'CNY',
          paywallTitle: commercial.paywallTitle,
          paywallDescription: `${commercial.paywallDescription} F1`,
        },
      }),
    );
  });

  it('enforces multi-world character and local-vector integrity in the app, validator, and database', async () => {
    const secondWorld = (await authoring.execute(actor, {
      action: 'createWorld',
      value: {
        slug: 'shanhai-mystery',
        name: '山海经秘境',
        shortDescription: 'F1 generic second-world fixture',
        longDescription: 'A separate relational world used to prove isolation.',
        status: 'draft',
        themeKey: 'echo-threshold',
        coverAsset: null,
        heroAsset: null,
        sortOrder: 1,
      },
    })) as { readonly id: string };
    const secondTest = (await authoring.execute(actor, {
      action: 'createTest',
      value: {
        worldId: secondWorld.id,
        slug: 'shanhai-roles',
        name: '山海经角色测试',
        subtitle: '第二世界测试',
        description: 'Generic multi-world validation fixture.',
        testType: 'side',
        estimatedMinutes: 3,
        coverAsset: null,
        heroAsset: null,
        locale: 'zh-CN',
        algorithmVersion: 'answer-mystery-weighted-rms-v1',
      },
    })) as { readonly id: string; readonly status: string };
    expect(secondTest.status).toBe('draft');
    const secondCharacter = (await authoring.execute(actor, {
      action: 'createCharacter',
      testId: secondTest.id,
      value: {
        worldId: secondWorld.id,
        stableKey: 'shanhai-guide',
        name: '山海引路人',
        shortTitle: '边界角色',
        summary: 'Belongs only to the second world.',
        keywords: ['second-world'],
        freeExplanation: '',
        portraitAsset: null,
        shareAsset: null,
        status: 'draft',
      },
    })) as { readonly id: string };
    const beforeRejectedCreate = (await persistence.readSnapshot()).characters.length;
    await expect(
      authoring.execute(actor, {
        action: 'createCharacter',
        testId: TEST_ID,
        value: {
          worldId: secondWorld.id,
          stableKey: 'invalid-cross-world-app-link',
          name: 'Invalid app link',
          shortTitle: '',
          summary: '',
          keywords: [],
          freeExplanation: '',
          portraitAsset: null,
          shareAsset: null,
          status: 'draft',
        },
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect((await persistence.readSnapshot()).characters).toHaveLength(beforeRejectedCreate);

    const canonical = await persistence.readSnapshot();
    const canonicalWorld = canonical.worlds.find((world) => world.id !== secondWorld.id)!;
    const canonicalCharacter = canonical.characters.find((character) =>
      canonical.testCharacters.some(
        (link) => link.testId === TEST_ID && link.characterId === character.id,
      ),
    )!;
    const forgedCharacterUpdate = {
      action: 'updateCharacter',
      id: canonicalCharacter.id,
      expectedRevision: canonicalCharacter.revision,
      value: {
        worldId: secondWorld.id,
        stableKey: canonicalCharacter.stableKey,
        name: canonicalCharacter.name,
        shortTitle: canonicalCharacter.shortTitle,
        summary: canonicalCharacter.summary,
        keywords: [...canonicalCharacter.keywords],
        freeExplanation: canonicalCharacter.freeExplanation,
        portraitAsset: canonicalCharacter.portraitAsset,
        shareAsset: canonicalCharacter.shareAsset,
        status: canonicalCharacter.status,
      },
    } as unknown as Parameters<typeof authoring.execute>[1];
    const preservedCharacter = (await authoring.execute(actor, forgedCharacterUpdate)) as {
      readonly worldId: string;
    };
    expect(preservedCharacter.worldId).toBe(canonicalWorld.id);
    await expect(
      sql`insert into studio_test_characters (test_id, character_id, sort_order)
          values (${secondTest.id}, ${canonicalCharacter.id}, 1)`,
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      sql`update studio_tests set world_id = ${secondWorld.id} where id = ${TEST_ID}`,
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      sql`update studio_characters set world_id = ${secondWorld.id} where id = ${canonicalCharacter.id}`,
    ).rejects.toMatchObject({ code: '55000' });

    const secondDimension = (await authoring.execute(actor, {
      action: 'createLocalDimension',
      testId: secondTest.id,
      value: {
        stableKey: 'shanhai-resonance',
        label: '山海回响',
        lowLabel: '静',
        highLabel: '烈',
        modelWeight: 1,
        sortOrder: 0,
      },
    })) as { readonly id: string };
    await expect(
      sql`insert into studio_local_character_vectors
          (character_id, test_id, dimension_id, value, updated_at)
          values (${secondCharacter.id}, ${TEST_ID}, ${secondDimension.id}, 50, ${FIXED_TIME})`,
    ).rejects.toMatchObject({ code: '23503' });

    const unlinkedCharacterId = 'character:shanhai-unlinked';
    await persistence.createCharacter({
      id: unlinkedCharacterId,
      worldId: secondWorld.id,
      stableKey: 'shanhai-unlinked',
      name: '未关联角色',
      shortTitle: '',
      summary: '',
      keywords: [],
      freeExplanation: '',
      portraitAsset: null,
      shareAsset: null,
      status: 'draft',
      createdAt: FIXED_TIME,
      updatedAt: FIXED_TIME,
      revision: 1,
    });
    await expect(
      sql`insert into studio_local_character_vectors
          (character_id, test_id, dimension_id, value, updated_at)
          values (${unlinkedCharacterId}, ${secondTest.id}, ${secondDimension.id}, 50, ${FIXED_TIME})`,
    ).rejects.toMatchObject({ code: '55000' });
    await sql`insert into studio_local_character_vectors
      (character_id, test_id, dimension_id, value, updated_at)
      values (${secondCharacter.id}, ${secondTest.id}, ${secondDimension.id}, 50, ${FIXED_TIME})`;
    await expect(
      sql`update studio_local_character_vectors
          set test_id = ${TEST_ID}
          where character_id = ${secondCharacter.id}
            and test_id = ${secondTest.id}
            and dimension_id = ${secondDimension.id}`,
    ).rejects.toMatchObject({ code: '23503' });

    await sql.unsafe(
      'alter table studio_test_characters disable trigger studio_test_characters_world_guard',
    );
    try {
      await sql`insert into studio_test_characters (test_id, character_id, sort_order)
        values (${secondTest.id}, ${canonicalCharacter.id}, 1)`;
    } finally {
      await sql.unsafe(
        'alter table studio_test_characters enable trigger studio_test_characters_world_guard',
      );
    }
    const corruptedSnapshot = await persistence.readSnapshot();
    const graph = testGraphFromSnapshot(corruptedSnapshot, secondTest.id)!;
    const report = validateStudioGraph(graph);
    expect(report.blockers).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'CROSS_WORLD_CHARACTER' })]),
    );
    await expect(
      publication.publish(actor, {
        testId: secondTest.id,
        expectedRevision: corruptedSnapshot.tests.find((test) => test.id === secondTest.id)!
          .revision,
        idempotencyKey: 'cross-world-publication-block',
        notes: 'must be rejected by graph validation',
        status: 'published',
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(
      (await persistence.readSnapshot()).publications.filter(
        (entry) => entry.testId === secondTest.id,
      ),
    ).toEqual([]);
    await sql`delete from studio_test_characters
      where test_id = ${secondTest.id} and character_id = ${canonicalCharacter.id}`;

    expect(await publication.validate(TEST_ID)).toMatchObject({ valid: true });
    const finalSnapshot = await persistence.readSnapshot();
    expect(finalSnapshot.worlds.map((world) => world.id)).toEqual(
      expect.arrayContaining([canonicalWorld.id, secondWorld.id]),
    );
    expect(finalSnapshot.questions.filter((question) => question.testId === TEST_ID)).toHaveLength(
      FORMAL_THREE_KINGDOMS_CONTENT.test.questions.length,
    );
  });

  it('authors, validates, and publishes a generic second-world graph without changing canonical parity', async () => {
    const world = (await authoring.execute(actor, {
      action: 'createWorld',
      value: {
        slug: 'shanhai-publishable',
        name: '山海经可发布秘境',
        shortDescription: 'Generic F1 publication fixture',
        longDescription: 'Built entirely through relational Studio commands.',
        status: 'active',
        themeKey: 'echo-threshold',
        coverAsset: null,
        heroAsset: null,
        sortOrder: 1,
      },
    })) as { readonly id: string };
    const test = (await authoring.execute(actor, {
      action: 'createTest',
      value: {
        worldId: world.id,
        slug: 'shanhai-publishable-test',
        name: '山海经可发布测试',
        subtitle: '第二世界正式链路',
        description: 'Generic second-world publication proof.',
        testType: 'side',
        estimatedMinutes: 2,
        coverAsset: null,
        heroAsset: null,
        locale: 'zh-CN',
        algorithmVersion: 'answer-mystery-weighted-rms-v1',
      },
    })) as { readonly id: string };
    const question = (await authoring.execute(actor, {
      action: 'createQuestion',
      testId: test.id,
      value: {
        stableKey: 'threshold-choice',
        sortOrder: 0,
        type: 'single-choice',
        prompt: '越过门庭时，你更接近哪一种选择？',
        context: '',
        helperText: '',
        required: true,
        questionWeight: 1,
      },
    })) as { readonly id: string };
    const lowOption = (await authoring.execute(actor, {
      action: 'createOption',
      questionId: question.id,
      value: {
        stableKey: 'observe-first',
        sortOrder: 0,
        label: '先观察回响',
        description: '',
        asset: null,
      },
    })) as { readonly id: string; readonly revision: number };
    const highOption = (await authoring.execute(actor, {
      action: 'createOption',
      questionId: question.id,
      value: {
        stableKey: 'cross-first',
        sortOrder: 1,
        label: '先跨过门槛',
        description: '',
        asset: null,
      },
    })) as { readonly id: string; readonly revision: number };
    await authoring.execute(actor, {
      action: 'replaceOptionWeights',
      optionId: lowOption.id,
      expectedRevision: lowOption.revision,
      weights: [{ dimensionId: 'risk', weight: -10 }],
    });
    await authoring.execute(actor, {
      action: 'replaceOptionWeights',
      optionId: highOption.id,
      expectedRevision: highOption.revision,
      weights: [{ dimensionId: 'risk', weight: 10 }],
    });

    const globalDimensions = (await persistence.readSnapshot()).globalDimensions;
    for (const [index, characterName] of ['听潮者', '越岭者'].entries()) {
      const character = (await authoring.execute(actor, {
        action: 'createCharacter',
        testId: test.id,
        value: {
          worldId: world.id,
          stableKey: `shanhai-character-${index + 1}`,
          name: characterName,
          shortTitle: index === 0 ? '静听回响' : '向险而行',
          summary: 'Generic second-world character.',
          keywords: ['shanhai', `character-${index + 1}`],
          freeExplanation: 'A structured generic-world result.',
          portraitAsset: null,
          shareAsset: null,
          status: 'active',
        },
      })) as { readonly id: string; readonly revision: number };
      await authoring.execute(actor, {
        action: 'replaceCharacterVectors',
        characterId: character.id,
        testId: test.id,
        expectedRevision: character.revision,
        globalVectors: globalDimensions.map((dimension) => ({
          dimensionId: dimension.id,
          value: index === 0 ? 25 : 75,
        })),
        localVectors: [],
      });
      await authoring.execute(actor, {
        action: 'upsertResultTemplate',
        characterId: character.id,
        locale: 'zh-CN',
        expectedRevision: 0,
        value: {
          headline: `你是${characterName}`,
          tagline: '来自第二世界的回响',
          keywords: ['山海', '回响'],
          whyLines: ['你的选择形成了稳定而可计算的方向。'],
          freeSummary: '这是免费结果摘要。',
          deepReportPreview: '这是深度报告预览。',
          shareLine: `我在山海经秘境中遇见了${characterName}。`,
        },
      });
    }
    await authoring.execute(actor, {
      action: 'upsertCommercialConfig',
      testId: test.id,
      expectedRevision: 0,
      value: {
        freeResultEnabled: true,
        deepReportEnabled: true,
        displayPrice: 990,
        currency: 'CNY',
        paywallTitle: '解锁完整山海回响',
        paywallDescription: '仅为展示配置；没有真实支付连接。',
      },
    });

    const validation = await publication.validate(test.id);
    expect(validation.valid).toBe(true);
    expect(validation.blockers).toEqual([]);
    const draft = (await persistence.readSnapshot()).tests.find(
      (candidate) => candidate.id === test.id,
    )!;
    const publishedSecondWorld = await publication.publish(actor, {
      testId: test.id,
      expectedRevision: draft.revision,
      idempotencyKey: 'generic-second-world-v1',
      notes: 'F1 generic second-world publication',
      status: 'published',
    });
    expect(publishedSecondWorld.publication.versionNumber).toBe(1);
    expect(
      (await new PublishedContentService(persistence).find('shanhai-publishable-test'))?.testVersion
        .snapshot,
    ).toMatchObject({ world: { id: world.id }, test: { id: test.id } });

    const after = await persistence.readSnapshot();
    expect(
      after.questions.filter((entry) => entry.testId === TEST_ID).map((entry) => entry.id),
    ).toEqual(FORMAL_THREE_KINGDOMS_CONTENT.test.questions.map((entry) => entry.questionId));
    expect(
      after.testCharacters
        .filter((link) => link.testId === TEST_ID)
        .sort((left, right) => left.sortOrder - right.sortOrder)
        .map((link) => link.characterId),
    ).toEqual(FORMAL_THREE_KINGDOMS_CONTENT.characters.map((entry) => entry.characterId));
  });

  it('persists sanitized append-only audit records and rejects sensitive/credential URLs', async () => {
    const accessToken = 'f1-access-token-secret-value';
    const signature = 'f1-signature-secret-value';
    const password = 'f1-userinfo-password';

    // Gate5 F1 Blocker 2: asset URLs carrying sensitive query names are
    // rejected outright (shared Gate4 boundary), never persisted, and the
    // rejection payload never echoes the secrets.
    const maliciousUrl = `https://assets.example.test/image.png?access_token=${accessToken}&signature=${signature}`;
    const rejected = await authoring
      .execute(actor, {
        action: 'createAsset',
        value: {
          stableKey: 'f1-sensitive-query-asset',
          kind: 'image',
          url: maliciousUrl,
          alt: 'Audit sanitation fixture',
          width: 640,
          height: 360,
          usage: 'F1 sanitation proof',
        },
      })
      .catch((error: unknown) => error);
    expect(rejected).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(JSON.stringify(rejected)).not.toContain(accessToken);
    expect(JSON.stringify(rejected)).not.toContain(signature);
    expect(
      (await persistence.readSnapshot()).assets.some((entry) => entry.url === maliciousUrl),
    ).toBe(false);

    // A safe asset URL is accepted and its audit record is persisted.
    const asset = (await authoring.execute(actor, {
      action: 'createAsset',
      value: {
        stableKey: 'f1-sanitized-asset',
        kind: 'image',
        url: 'https://assets.example.test/image.png?v=1',
        alt: 'Audit sanitation fixture',
        width: 640,
        height: 360,
        usage: 'F1 sanitation proof',
      },
    })) as { readonly id: string };
    const assetAudit = (await persistence.listAudit(undefined, 50)).find(
      (entry) => entry.entityId === asset.id,
    )!;
    const serializedAssetAudit = JSON.stringify(assetAudit);
    expect(serializedAssetAudit).not.toContain(accessToken);
    expect(serializedAssetAudit).not.toContain(signature);
    expect(serializedAssetAudit).not.toContain(password);

    const directAudit = await persistence.appendAudit({
      id: 'audit:f1-defense-in-depth',
      actorId: actor.id,
      action: 'CREATE_ASSET',
      entityType: 'Asset',
      entityId: asset.id,
      before: { sessionToken: accessToken, password },
      after: {
        url: `postgres://operator:${password}@localhost:5432/db?api_key=${signature}`,
        authorization: `Bearer ${accessToken}`,
      },
      reason: `retry session=${accessToken} https://example.test/?credential=${signature}`,
      createdAt: FIXED_TIME,
    });
    const serializedDirectAudit = JSON.stringify(directAudit);
    for (const secret of [accessToken, signature, password]) {
      expect(serializedDirectAudit).not.toContain(secret);
    }
    expect(serializedDirectAudit).toContain('REDACTED');

    const userinfoUrl = `https://operator:${password}@assets.example.test/private.png`;
    const rejectedUserinfo = await authoring
      .execute(actor, {
        action: 'createAsset',
        value: {
          stableKey: 'f1-rejected-userinfo',
          kind: 'image',
          url: userinfoUrl,
          alt: '',
          width: null,
          height: null,
          usage: '',
        },
      })
      .catch((error: unknown) => error);
    expect(rejectedUserinfo).toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(JSON.stringify(rejectedUserinfo)).not.toContain(password);
    expect(
      (await persistence.readSnapshot()).assets.some((entry) => entry.url === userinfoUrl),
    ).toBe(false);

    await expect(
      sql`update studio_audit_logs set reason = 'tampered' where id = ${directAudit.id}`,
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      sql`delete from studio_audit_logs where id = ${directAudit.id}`,
    ).rejects.toMatchObject({ code: '55000' });
  });

  it('runs deterministic 100, 1,000, and 10,000 sample simulations through the formal engine', async () => {
    const simulator = new StudioSimulationService(persistence);
    for (const sampleCount of [100, 1_000, 10_000] as const) {
      const first = await simulator.simulate(TEST_ID, {
        sampleCount,
        seed: 42,
        strategy: 'structured_profiles',
      });
      const second = await simulator.simulate(TEST_ID, {
        sampleCount,
        seed: 42,
        strategy: 'structured_profiles',
      });
      expect({ ...second, durationMs: 0 }).toEqual({ ...first, durationMs: 0 });
      expect(first.distribution.reduce((sum, entry) => sum + entry.count, 0)).toBe(sampleCount);
      expect(finiteNumbers(first)).toBe(true);
      expect(first.dimensionCoverage.length).toBe(10);
      expect(first.realBehaviorDataStatus).toBe('暂无真实行为数据');
    }
    const firstSeed = await simulator.simulate(TEST_ID, {
      sampleCount: 1_000,
      seed: 42,
      strategy: 'random_uniform',
    });
    const otherSeed = await simulator.simulate(TEST_ID, {
      sampleCount: 1_000,
      seed: 43,
      strategy: 'random_uniform',
    });
    expect(otherSeed.optionSelectionCounts).not.toEqual(firstSeed.optionSelectionCounts);
  }, 30_000);

  it.each([
    'afterTestVersion',
    'afterModelVersion',
    'afterResultTemplateVersion',
    'beforePublication',
    'beforePointerUpdate',
  ] satisfies readonly PublicationFailureCheckpoint[])(
    'rolls back every publication artifact at checkpoint %s',
    async (failureCheckpoint) => {
      await expect(
        publication.publish(actor, {
          testId: TEST_ID,
          expectedRevision: 1,
          idempotencyKey: `rollback-${failureCheckpoint}`,
          notes: `Injected ${failureCheckpoint}`,
          status: 'published',
          failureCheckpoint,
        }),
      ).rejects.toThrow(`INJECTED_PUBLICATION_FAILURE:${failureCheckpoint}`);
      const counts = await sql<
        {
          tests: number;
          models: number;
          results: number;
          publications: number;
          pointers: number;
        }[]
      >`
        select
          (select count(*)::int from published_test_versions) as tests,
          (select count(*)::int from published_model_versions) as models,
          (select count(*)::int from published_result_template_versions) as results,
          (select count(*)::int from studio_publications) as publications,
          (select count(*)::int from studio_current_publications) as pointers
      `;
      expect(counts[0]).toEqual({ tests: 0, models: 0, results: 0, publications: 0, pointers: 0 });
      expect((await persistence.readSnapshot()).tests[0]?.revision).toBe(1);
    },
  );

  it('rejects publication tuples with mixed source draft revisions', async () => {
    await expect(
      sql.begin(async (transaction) => {
        await transaction`
          insert into published_test_versions
            (id, test_id, version_number, source_draft_revision, snapshot, created_at)
          values
            ('tuple:test:v99', ${TEST_ID}, 99, 1, '{"schemaVersion":1}'::jsonb, ${FIXED_TIME})
        `;
        await transaction`
          insert into published_model_versions
            (id, test_id, version_number, source_draft_revision, snapshot, created_at)
          values
            ('tuple:model:v99', ${TEST_ID}, 99, 2, '{"schemaVersion":1}'::jsonb, ${FIXED_TIME})
        `;
        await transaction`
          insert into published_result_template_versions
            (id, test_id, version_number, source_draft_revision, snapshot, created_at)
          values
            ('tuple:result:v99', ${TEST_ID}, 99, 1, '{"schemaVersion":1}'::jsonb, ${FIXED_TIME})
        `;
        await transaction`
          insert into studio_publications
            (id, test_id, version_number, test_version_id, model_version_id,
             result_template_version_id, status, notes, idempotency_key,
             request_fingerprint, published_at, published_by)
          values
            ('tuple:publication:v99', ${TEST_ID}, 99, 'tuple:test:v99', 'tuple:model:v99',
             'tuple:result:v99', 'published', '', 'tuple-mixed-source',
             'mixed-source-fingerprint', ${FIXED_TIME}, ${actor.id})
        `;
      }),
    ).rejects.toMatchObject({ code: '55000' });
    const counts = await sql<{ testVersions: number; publications: number }[]>`
      select
        (select count(*)::int from published_test_versions) as "testVersions",
        (select count(*)::int from studio_publications) as publications
    `;
    expect(counts[0]).toEqual({ testVersions: 0, publications: 0 });
  });

  it('publishes immutable V1/V2, preserves V1, supports idempotency/history/offline, and matches legacy scoring', async () => {
    const v1 = await publication.publish(actor, {
      testId: TEST_ID,
      expectedRevision: 1,
      idempotencyKey: 'publish-v1',
      notes: 'Gate 4 parity V1',
      status: 'published',
    });
    expect(v1.publication.versionNumber).toBe(1);
    const published = new PublishedContentService(persistence);
    const v1Definition = await published.find(TEST_SLUG, 1);
    expect(v1Definition).toBeDefined();
    const frozenV1 = structuredClone(v1Definition);

    const draft = await persistence.readSnapshot();
    const question = draft.questions[0]!;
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
        helperText: 'V2 draft-only helper copy',
        required: question.required,
        questionWeight: question.questionWeight,
      },
    });
    expect(await published.find(TEST_SLUG, 1)).toEqual(frozenV1);
    const revisionForV2 = (await persistence.readSnapshot()).tests[0]!.revision;
    const v2 = await publication.publish(actor, {
      testId: TEST_ID,
      expectedRevision: revisionForV2,
      idempotencyKey: 'publish-v2',
      notes: 'Gate 4 parity V2',
      status: 'published',
    });
    expect(v2.publication.versionNumber).toBe(2);
    expect((await published.find(TEST_SLUG))?.publication.versionNumber).toBe(2);
    expect(
      (await published.find(TEST_SLUG, 1))?.testVersion.snapshot.questions[0]?.helperText,
    ).toBe('');
    expect(
      (await published.find(TEST_SLUG, 2))?.testVersion.snapshot.questions[0]?.helperText,
    ).toBe('V2 draft-only helper copy');

    const duplicate = await publication.publish(actor, {
      testId: TEST_ID,
      expectedRevision: revisionForV2,
      idempotencyKey: 'publish-v2',
      notes: 'Gate 4 parity V2',
      status: 'published',
    });
    expect(duplicate.outcome).toBe('already_published');
    expect(duplicate.publication.id).toBe(v2.publication.id);
    await expect(
      publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: revisionForV2,
        idempotencyKey: 'publish-v2',
        notes: 'different request under a reused key',
        status: 'published',
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    await expect(
      publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: revisionForV2 + 1,
        idempotencyKey: 'publish-v2',
        notes: 'Gate 4 parity V2',
        status: 'published',
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    await expect(
      publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: revisionForV2,
        idempotencyKey: 'publish-v2',
        notes: 'Gate 4 parity V2',
        status: 'internal',
      }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
    expect((await persistence.readSnapshot()).publications).toHaveLength(2);

    const patterns: readonly (readonly string[])[] = [
      ...GATE_3A_GOLDEN_PROFILES.map((profile) => profile.optionIds),
      ...[0, 1, 2, 3].map((optionIndex) =>
        FORMAL_THREE_KINGDOMS_CONTENT.test.questions.map(
          (question) => question.options[optionIndex]!.optionId,
        ),
      ),
      FORMAL_THREE_KINGDOMS_CONTENT.test.questions.map(
        (question, index) => question.options[index % question.options.length]!.optionId,
      ),
    ];
    let state = 20260824;
    const randomPatterns: string[][] = [];
    for (let pattern = 0; pattern < 20; pattern += 1) {
      randomPatterns.push(
        FORMAL_THREE_KINGDOMS_CONTENT.test.questions.map((question) => {
          state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
          return question.options[state % question.options.length]!.optionId;
        }),
      );
    }
    for (const optionIds of [...patterns, ...randomPatterns]) {
      const answers = answersForOptionIds(optionIds);
      const legacy = scoreAttempt({
        model: THREE_KINGDOMS_ENGINE_MODEL,
        answers,
        testVersion: THREE_KINGDOMS_ENGINE_MODEL.test.testVersion,
        modelVersion: THREE_KINGDOMS_ENGINE_MODEL.modelVersion,
      });
      const generic = await published.score(TEST_SLUG, answers, 2);
      expect(publicScoreShape(generic)).toEqual(publicScoreShape(legacy));
    }

    await expect(
      sql`update published_test_versions set version_number = 99 where version_number = 1`,
    ).rejects.toMatchObject({ code: '55000' });
    await expect(
      sql`delete from studio_publications where version_number = 1`,
    ).rejects.toMatchObject({ code: '55000' });

    const latestDraft = (await persistence.readSnapshot()).tests[0]!;
    await publication.offline(actor, {
      testId: TEST_ID,
      expectedRevision: latestDraft.revision,
      reason: 'Gate 4 offline behavior test',
    });
    await expect(published.find(TEST_SLUG)).resolves.toBeUndefined();
    await expect(published.find(TEST_SLUG, 1)).resolves.toBeDefined();
    const finalSnapshot = await persistence.readSnapshot();
    expect(finalSnapshot.publications.map((entry) => entry.versionNumber)).toEqual([1, 2]);
    expect(finalSnapshot.currentPublications).toEqual([]);
    const audit = await persistence.listAudit(undefined, 50);
    expect(audit.some((entry) => entry.action === 'PUBLISH_TEST')).toBe(true);
    expect(audit.some((entry) => entry.action === 'OFFLINE_TEST')).toBe(true);
  }, 30_000);

  it('revokes current publication immediately while keeping explicit versions durable', async () => {
    const published = new PublishedContentService(persistence);
    const v1 = await publication.publish(actor, {
      testId: TEST_ID,
      expectedRevision: 1,
      idempotencyKey: 'cache-lifecycle-v1',
      notes: 'cache lifecycle V1',
      status: 'published',
    });
    expect((await published.find(TEST_SLUG))?.publication.id).toBe(v1.publication.id);
    const frozenV1 = structuredClone(await published.find(TEST_SLUG, 1));

    let draft = (await persistence.readSnapshot()).tests.find((test) => test.id === TEST_ID)!;
    await publication.offline(actor, {
      testId: TEST_ID,
      expectedRevision: draft.revision,
      reason: 'remove current pointer immediately',
    });
    await expect(published.find(TEST_SLUG)).resolves.toBeUndefined();
    await expect(published.find(TEST_SLUG, 1)).resolves.toEqual(frozenV1);

    draft = (await persistence.readSnapshot()).tests.find((test) => test.id === TEST_ID)!;
    const v2 = await publication.publish(actor, {
      testId: TEST_ID,
      expectedRevision: draft.revision,
      idempotencyKey: 'cache-lifecycle-v2',
      notes: 'cache lifecycle V2',
      status: 'published',
    });
    expect(v2.publication.versionNumber).toBe(2);
    expect((await published.find(TEST_SLUG))?.publication.id).toBe(v2.publication.id);
    await expect(published.find(TEST_SLUG, 1)).resolves.toEqual(frozenV1);
  });

  it('serializes concurrent publishes and deduplicates concurrent idempotent retries', async () => {
    const differentKeys = await Promise.allSettled([
      publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: 1,
        idempotencyKey: 'concurrent-a',
        notes: 'concurrent A',
        status: 'published',
      }),
      publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: 1,
        idempotencyKey: 'concurrent-b',
        notes: 'concurrent B',
        status: 'published',
      }),
    ]);
    expect(differentKeys.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(differentKeys.filter((result) => result.status === 'rejected')).toHaveLength(1);
    let snapshot = await persistence.readSnapshot();
    expect(snapshot.publications).toHaveLength(1);
    expect(snapshot.testVersions).toHaveLength(1);
    expect(snapshot.modelVersions).toHaveLength(1);
    expect(snapshot.resultTemplateVersions).toHaveLength(1);
    expect(snapshot.currentPublications).toHaveLength(1);

    await sql.unsafe(`
      truncate table studio_current_publications, studio_audit_logs, studio_publications,
        published_result_template_versions, published_model_versions, published_test_versions
      restart identity cascade
    `);
    await sql`update studio_tests set status = 'draft', revision = 1 where id = ${TEST_ID}`;
    const sameKey = await Promise.all([
      publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: 1,
        idempotencyKey: 'same-network-key',
        notes: 'same retry',
        status: 'published',
      }),
      publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: 1,
        idempotencyKey: 'same-network-key',
        notes: 'same retry',
        status: 'published',
      }),
    ]);
    expect(new Set(sameKey.map((entry) => entry.publication.id)).size).toBe(1);
    expect(sameKey.map((entry) => entry.outcome).sort()).toEqual([
      'already_published',
      'published',
    ]);
    snapshot = await persistence.readSnapshot();
    expect(snapshot.publications).toHaveLength(1);
    expect(snapshot.currentPublications).toHaveLength(1);
    expect(snapshot.publications[0]?.requestFingerprint).toMatch(/^\d+:/);

    await sql.unsafe(`
      truncate table studio_current_publications, studio_audit_logs, studio_publications,
        published_result_template_versions, published_model_versions, published_test_versions
      restart identity cascade
    `);
    await sql`update studio_tests set status = 'draft', revision = 1 where id = ${TEST_ID}`;
    const conflictingSameKey = await Promise.allSettled([
      publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: 1,
        idempotencyKey: 'same-key-different-request',
        notes: 'first semantic request',
        status: 'published',
      }),
      publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: 1,
        idempotencyKey: 'same-key-different-request',
        notes: 'different semantic request',
        status: 'published',
      }),
    ]);
    expect(conflictingSameKey.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const idempotencyConflict = conflictingSameKey.find((result) => result.status === 'rejected');
    expect(idempotencyConflict).toMatchObject({
      reason: { code: 'IDEMPOTENCY_CONFLICT' },
    });
    snapshot = await persistence.readSnapshot();
    expect(snapshot.publications).toHaveLength(1);
    expect(snapshot.testVersions).toHaveLength(1);
    expect(snapshot.modelVersions).toHaveLength(1);
    expect(snapshot.resultTemplateVersions).toHaveLength(1);
  });

  it('queues concurrent distinct idempotency keys into sequential publication versions', async () => {
    let releaseLock!: () => void;
    let confirmLock!: () => void;
    const releaseSignal = new Promise<void>((resolveRelease) => {
      releaseLock = resolveRelease;
    });
    const lockSignal = new Promise<void>((resolveLock) => {
      confirmLock = resolveLock;
    });
    const heldLock = sql.begin(async (transaction) => {
      await transaction`select pg_advisory_xact_lock(hashtext(${TEST_ID}))`;
      confirmLock();
      await releaseSignal;
    });
    await lockSignal;

    const waitForQueuedLocks = async (minimum: number) => {
      for (let attempt = 0; attempt < 200; attempt += 1) {
        const rows = await sql<{ count: number }[]>`
          select count(*)::int as count
          from pg_locks
          where locktype = 'advisory' and not granted
        `;
        if ((rows[0]?.count ?? 0) >= minimum) return;
        await new Promise((resolveWait) => setTimeout(resolveWait, 10));
      }
      throw new Error(`Timed out waiting for ${minimum} queued advisory locks`);
    };

    let first!: ReturnType<StudioPublicationService['publish']>;
    let second!: ReturnType<StudioPublicationService['publish']>;
    try {
      first = publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: 1,
        idempotencyKey: 'queued-distinct-v1',
        notes: 'queued V1',
        status: 'published',
      });
      await waitForQueuedLocks(1);
      second = publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: 2,
        idempotencyKey: 'queued-distinct-v2',
        notes: 'queued V2',
        status: 'published',
      });
      await waitForQueuedLocks(2);
    } finally {
      releaseLock();
      await heldLock;
    }

    const results = await Promise.all([first, second]);
    expect(results.map((result) => result.publication.versionNumber)).toEqual([1, 2]);
    const snapshot = await persistence.readSnapshot();
    expect(snapshot.publications.map((entry) => entry.versionNumber)).toEqual([1, 2]);
    expect(snapshot.currentPublications).toMatchObject([
      { publicationId: `${TEST_ID}:publication:v2` },
    ]);
  });

  it('does not reinterpret a Gate 3C ResultSnapshot after a new Studio publication', async () => {
    const cloud = createPostgresCloudIdentityPersistence({
      databaseUrl: integrationUrl,
      maximumConnections: 4,
      applicationName: 'answer-mystery-gate4-history-regression',
    });
    const tokenCodec = createOpaqueTokenCodec({
      keys: [{ version: 'v1', secret: 'gate4-integration-only-hmac-secret-at-least-32-bytes' }],
      activeKeyVersion: 'v1',
    });
    const guestSessions = createGuestSessionService({
      unitOfWork: cloud.unitOfWork,
      tokenCodec,
      now: () => FIXED_TIME,
      anonymousIdentityExpiresAt: () => '2026-09-24T06:00:00.000Z',
      credentialExpiresAt: () => '2026-09-24T06:00:00.000Z',
      nextId: (kind) => `${kind}-${randomUUID()}`,
    });
    const attempts = createAnonymousAttemptService({
      unitOfWork: cloud.unitOfWork,
      now: () => FIXED_TIME,
      anonymousIdentityExpiresAt: () => '2026-09-24T06:00:00.000Z',
      nextId: (kind) => `${kind}-${randomUUID()}`,
    });
    try {
      const guest = await guestSessions.issue();
      const principal = {
        kind: 'anonymous' as const,
        anonymousIdentityId: guest.anonymousIdentity.id,
      };
      const attempt = await attempts.startOrResumeAttempt({ principal });
      const answers: AnswerInput[] = FORMAL_THREE_KINGDOMS_CONTENT.test.questions.map(
        (question) => ({
          questionId: question.questionId,
          optionId: question.options[0]!.optionId,
        }),
      );
      for (const answer of answers) {
        await attempts.saveAnswer({ principal, attemptId: attempt.id, ...answer });
      }
      const completed = await attempts.completeAttempt({ principal, attemptId: attempt.id });
      const before = structuredClone(completed.resultSnapshot);
      await publication.publish(actor, {
        testId: TEST_ID,
        expectedRevision: 1,
        idempotencyKey: 'history-regression-v1',
        notes: 'Publish without reinterpreting Gate 3C history',
        status: 'published',
      });
      await expect(cloud.resultSnapshots.findByAttemptId(attempt.id)).resolves.toEqual([before]);
      const storedAttempt = await cloud.testAttempts.findById(attempt.id);
      expect(storedAttempt).toMatchObject({
        testVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.testVersion,
        modelVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.modelVersion,
        resultTemplateVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.resultTemplateVersion,
      });
    } finally {
      await cloud.close();
    }
  }, 30_000);
});
