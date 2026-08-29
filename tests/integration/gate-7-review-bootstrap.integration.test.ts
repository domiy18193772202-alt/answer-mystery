import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ContentPackService,
  GrowthOperationsService,
  PublishedContentService,
  StudioAuthService,
  StudioPublicationService,
} from '../../packages/application/src';
import {
  createPostgresCloudIdentityPersistence,
  createPostgresGrowthPersistence,
  createPostgresStudioPersistence,
} from '../../packages/database/src';
import { GATE7_KEYS, readGate7Pack } from '../../scripts/gate-7/content-fixtures';
import {
  LOCAL_MEMBERSHIP_PRODUCT,
  LOCAL_REPORT_PRODUCT,
  gate6Harness,
  publishGate6Worlds,
} from '../fixtures/gate-6-harness';

const databaseUrl = process.env.GATE7_REVIEW_DATABASE_URL;
const run = databaseUrl ? describe : describe.skip;
run.sequential('Gate 7 explicit isolated review bootstrap', () => {
  let studio: ReturnType<typeof createPostgresStudioPersistence>;
  let cloud: ReturnType<typeof createPostgresCloudIdentityPersistence>;
  let growth: ReturnType<typeof createPostgresGrowthPersistence>;
  beforeAll(() => {
    const url = new URL(databaseUrl!);
    if (
      url.hostname !== '127.0.0.1' ||
      url.port !== '55435' ||
      url.pathname !== '/answer_mystery_gate7_test'
    )
      throw new Error('Dedicated Gate 7 local review database required');
    const options = { databaseUrl: databaseUrl!, maximumConnections: 4 };
    studio = createPostgresStudioPersistence(options);
    cloud = createPostgresCloudIdentityPersistence(options);
    growth = createPostgresGrowthPersistence(options);
  });
  afterAll(async () => {
    await Promise.all([studio?.close(), cloud?.close(), growth?.close()]);
  });
  it('uses application services to retain legacy history and publish only the six complete rebuilt packs', async () => {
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
    const published = new PublishedContentService(studio);
    const publication = new StudioPublicationService({ persistence: studio });
    const content = new ContentPackService({ persistence: studio });
    if (initial.tests.length === 0) {
      const harness = gate6Harness(cloud.unitOfWork, growth.unitOfWork, published);
      const guest = await harness.guestSessions.issue();
      const history = await harness.complete(
        { kind: 'anonymous', id: guest.anonymousIdentity.id },
        'jianghu-role',
      );
      const folder = resolve('review/gate-7-world-character-rebuild-mega/database');
      mkdirSync(folder, { recursive: true });
      writeFileSync(
        resolve(folder, 'review-legacy-history.json'),
        JSON.stringify(
          {
            synthetic: true,
            worldId: 'world.jianghu',
            attemptId: history.attempt.id,
            resultSnapshotId: history.resultSnapshot.id,
            testVersion: history.attempt.testVersion,
          },
          null,
          2,
        ) + '\n',
      );
    }
    for (const key of GATE7_KEYS) {
      const pack = readGate7Pack(key);
      expect(
        pack.characters.every(
          (character) => character.profile?.visualDirection.status === 'ART_READY_FOR_REVIEW',
        ),
      ).toBe(true);
      expect(['ready', 'already_imported']).toContain((await content.dryRun(pack)).outcome);
      await content.import(actor, pack);
      const snapshot = await studio.readSnapshot(),
        test = snapshot.tests.find((row) => row.id === pack.test.id)!;
      expect((await publication.validate(test.id)).blockers).toEqual([]);
      if (!(await published.find(test.slug)))
        await publication.publish(actor, {
          testId: test.id,
          expectedRevision: test.revision,
          idempotencyKey: `gate7-review-${key}`,
          notes: 'Complete Gate 7 local review content. No production publication.',
          status: 'published',
        });
    }
    for (const test of (await studio.readSnapshot()).tests.filter(
      (test) => !test.experience && test.status !== 'offline',
    ))
      await publication.offline(actor, {
        testId: test.id,
        expectedRevision: test.revision,
        reason: 'Retain historical snapshots; six rebuilt packs are the current local catalog.',
      });
    const operations = new GrowthOperationsService(growth.unitOfWork),
      state = await operations.snapshot(actor);
    for (const value of [LOCAL_REPORT_PRODUCT, LOCAL_MEMBERSHIP_PRODUCT])
      if (!state.products.some((product) => product.id === value.id))
        await operations.execute(actor, {
          action: 'saveProduct',
          value,
          expectedRevision: 0,
          confirmed: true,
          reason:
            'Local synthetic entitlement review only. No sale, no payment, no production price.',
        });
    const catalog = await published.catalog();
    expect(catalog).toHaveLength(6);
    const snapshot = await studio.readSnapshot();
    expect(snapshot.characters.filter((character) => character.profile)).toHaveLength(136);
    const folder = resolve('review/gate-7-world-character-rebuild-mega/database');
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      resolve(folder, 'review-bootstrap.json'),
      JSON.stringify(
        {
          synthetic: true,
          database: '127.0.0.1:55435/answer_mystery_gate7_test',
          applicationServicesOnly: true,
          worlds: snapshot.worlds.length,
          tests: snapshot.tests.length,
          questions: snapshot.questions.length,
          characters: snapshot.characters.length,
          currentCatalog: catalog.map((row) => ({
            worldId: row.world.id,
            testId: row.test.id,
            questionCount: row.questionCount,
          })),
          packs: GATE7_KEYS.map((key) => ({ key, contentHash: readGate7Pack(key).contentHash })),
        },
        null,
        2,
      ) + '\n',
    );
  }, 120000);
});
