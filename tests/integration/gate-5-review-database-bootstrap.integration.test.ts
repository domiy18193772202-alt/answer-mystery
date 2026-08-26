import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ContentPackService,
  PublishedContentService,
  StudioAuthService,
  StudioPublicationService,
  StudioSimulationService,
  ThreeKingdomsCanonicalImporter,
} from '../../packages/application/src';
import { createPostgresStudioPersistence } from '../../packages/database/src';
import { contentPackSchema, type ContentPack } from '../../packages/schemas/src';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const DATABASE_URL = process.env.GATE5_DATABASE_URL;
const describeDatabase = DATABASE_URL ? describe : describe.skip;
const PACK_FILES = [
  'shanhai.content-pack.json',
  'journey-west.content-pack.json',
  'jianghu.content-pack.json',
  'afterlight.content-pack.json',
  'greek-myth.content-pack.json',
] as const;

function assertReviewDatabaseUrl(raw: string): string {
  const url = new URL(raw);
  if (!['127.0.0.1', 'localhost', '::1'].includes(url.hostname)) {
    throw new Error('Gate 5 review bootstrap requires a loopback PostgreSQL server');
  }
  if (decodeURIComponent(url.pathname.slice(1)) !== 'answer_mystery_gate5') {
    throw new Error('Gate 5 review bootstrap requires the dedicated answer_mystery_gate5 database');
  }
  return raw;
}

function readPack(fileName: (typeof PACK_FILES)[number]): ContentPack {
  return contentPackSchema.parse(
    JSON.parse(readFileSync(resolve('content-packs/gate-5', fileName), 'utf8')),
  );
}

describeDatabase.sequential('Gate 5 dedicated review database bootstrap', () => {
  let persistence: ReturnType<typeof createPostgresStudioPersistence>;

  beforeAll(() => {
    persistence = createPostgresStudioPersistence({
      databaseUrl: assertReviewDatabaseUrl(DATABASE_URL!),
      maximumConnections: 12,
      applicationName: 'answer-mystery-gate5-review-bootstrap',
    });
  });

  afterAll(async () => {
    await persistence?.close();
  });

  it('imports canonical plus five Content Packs, validates, simulates and publishes all six tests', async () => {
    const auth = new StudioAuthService({
      persistence,
      environment: 'test',
      mockAdminEnabled: true,
    });
    const actor = (await auth.createDevelopmentSession()).actor;
    const canonical = await new ThreeKingdomsCanonicalImporter({
      persistence,
    }).import(actor);
    expect(['imported', 'already_imported']).toContain(canonical.outcome);

    const contentPacks = new ContentPackService({ persistence });
    for (const fileName of PACK_FILES) {
      const pack = readPack(fileName);
      const dryRun = await contentPacks.dryRun(pack);
      expect(['ready', 'already_imported']).toContain(dryRun.outcome);
      const imported = await contentPacks.import(actor, pack);
      expect(['imported', 'already_imported']).toContain(imported.outcome);
      await expect(contentPacks.import(actor, pack)).resolves.toMatchObject({
        outcome: 'already_imported',
        contentHash: pack.contentHash,
      });
    }

    const publication = new StudioPublicationService({ persistence });
    const simulator = new StudioSimulationService(persistence);
    const published = new PublishedContentService(persistence);
    let snapshot = await persistence.readSnapshot();
    for (const test of snapshot.tests) {
      const validation = await publication.validate(test.id);
      expect(validation.blockers).toEqual([]);
      const simulation = await simulator.simulate(test.id, {
        sampleCount: 10_000,
        seed: 42,
        strategy: 'structured_profiles',
      });
      expect(simulation.unreachableCharacters).toEqual([]);
      expect(simulation.questionContribution).toEqual([]);
      if (!(await published.find(test.slug))) {
        await publication.publish(actor, {
          testId: test.id,
          expectedRevision: test.revision,
          idempotencyKey: 'gate5-review-' + test.slug + '-v1',
          notes: 'Gate 5 dedicated local review publication V1',
          status: 'published',
        });
      }
    }

    snapshot = await persistence.readSnapshot();
    expect(snapshot.worlds).toHaveLength(6);
    expect(snapshot.tests).toHaveLength(6);
    expect(snapshot.questions).toHaveLength(72);
    expect(snapshot.options).toHaveLength(288);
    expect(snapshot.characters).toHaveLength(72);
    expect(snapshot.contentPackImports).toHaveLength(5);
    expect(snapshot.currentPublications).toHaveLength(6);
    expect(await published.catalog()).toHaveLength(6);

    for (const pack of PACK_FILES.map(readPack)) {
      await expect(contentPacks.dryRun(pack)).resolves.toMatchObject({
        outcome: 'already_imported',
        changes: [],
      });
      const exported = await contentPacks.exportDraft(pack.test.id, {
        packId: 'export.' + pack.packId,
        packRevision: 1,
        source: 'Gate 5 review database round-trip evidence',
        rights: 'Same project content; local review transport',
        authoringNote: 'Exported through ContentPackService without credentials or user data.',
      });
      expect(contentPacks.validate(exported)).toMatchObject({
        valid: true,
        questions: 12,
        options: 48,
        characters: 12,
      });
    }
  }, 120_000);
});
