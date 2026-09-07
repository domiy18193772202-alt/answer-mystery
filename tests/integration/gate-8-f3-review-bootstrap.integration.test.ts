import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PublishedContentService,
  StudioAuthService,
  StudioPublicationService,
} from '../../packages/application/src';
import { createPostgresStudioPersistence } from '../../packages/database/src';
import {
  applyGate8F3Calibration,
  readGate8F3Calibration,
} from '../../scripts/gate-8-f3/content-fixtures';

const databaseUrl = process.env.GATE8_F3_REVIEW_DATABASE_URL;
const run = databaseUrl ? describe : describe.skip;

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

run.sequential('Gate 8 F3 explicit local review publication', () => {
  let studio: ReturnType<typeof createPostgresStudioPersistence>;

  beforeAll(() => {
    const url = new URL(databaseUrl!);
    if (
      url.hostname !== '127.0.0.1' ||
      url.port !== '55435' ||
      url.pathname !== '/answer_mystery_gate7_test'
    )
      throw new Error('Dedicated Gate 8 F3 local review database required');
    studio = createPostgresStudioPersistence({
      databaseUrl: databaseUrl!,
      maximumConnections: 4,
    });
  });

  afterAll(async () => {
    await studio?.close();
  });

  it('applies through Studio authoring and publishes six new immutable review versions', async () => {
    const bundle = readGate8F3Calibration();
    const actor = (
      await new StudioAuthService({
        persistence: studio,
        environment: 'test',
        mockAdminEnabled: true,
      }).createDevelopmentSession()
    ).actor;
    const published = new PublishedContentService(studio);
    const publication = new StudioPublicationService({ persistence: studio });
    const beforeStudio = await studio.readSnapshot();
    const beforeCharacters = {
      characters: beforeStudio.characters,
      characterVectors: beforeStudio.characterVectors,
      localCharacterVectors: beforeStudio.localCharacterVectors,
    };
    const beforeDefinitions = Object.fromEntries(
      await Promise.all(
        bundle.worlds.map(async (world) => {
          const definition = await published.find(world.testSlug);
          if (!definition) throw new Error(`Missing local Gate 7 publication ${world.testSlug}`);
          expect(definition.testVersion.snapshot.test.experience?.contentVersion).toBe(
            world.expectedContentVersion,
          );
          return [world.key, definition] as const;
        }),
      ),
    );

    const applied = await applyGate8F3Calibration(studio, actor, bundle);
    expect(applied).toMatchObject({
      outcome: 'applied',
      testsUpdated: 6,
      questionsUpdated: 100,
      optionsUpdated: 323,
      weightsUpdated: 200,
    });
    await expect(applyGate8F3Calibration(studio, actor, bundle)).resolves.toEqual({
      outcome: 'already_applied',
      testsUpdated: 0,
      questionsUpdated: 0,
      optionsUpdated: 0,
      weightsUpdated: 0,
    });

    const calibrated = await studio.readSnapshot();
    expect({
      characters: calibrated.characters,
      characterVectors: calibrated.characterVectors,
      localCharacterVectors: calibrated.localCharacterVectors,
    }).toEqual(beforeCharacters);

    const versions = [];
    for (const world of bundle.worlds) {
      const test = calibrated.tests.find((candidate) => candidate.id === world.testId)!;
      expect((await publication.validate(test.id)).blockers).toEqual([]);
      await publication.publish(actor, {
        testId: test.id,
        expectedRevision: test.revision,
        idempotencyKey: `gate8-f3-review-${world.key}-${bundle.contentHash.slice(-12)}`,
        notes: 'Gate 8 F3 local browser review only. No production publication.',
        status: 'published',
      });
      const before = beforeDefinitions[world.key]!;
      const current = (await published.find(world.testSlug))!;
      const historical = (await published.find(world.testSlug, before.publication.versionNumber))!;
      expect(current.publication.versionNumber).toBe(before.publication.versionNumber + 1);
      expect(current.testVersion.snapshot.test.experience?.contentVersion).toBe(
        world.nextContentVersion,
      );
      expect(historical).toEqual(before);
      expect(current.modelVersion.snapshot.characters).toEqual(
        before.modelVersion.snapshot.characters,
      );
      versions.push({
        key: world.key,
        testId: world.testId,
        slug: world.testSlug,
        previousPublicationVersion: before.publication.versionNumber,
        currentPublicationVersion: current.publication.versionNumber,
        previousDefinitionSha256: digest(before),
        historicalDefinitionSha256AfterPublication: digest(historical),
        contentVersion: current.testVersion.snapshot.test.experience?.contentVersion,
        questions: current.testVersion.snapshot.questions.length,
        characters: current.modelVersion.snapshot.characters.length,
      });
    }

    const catalog = await published.catalog();
    expect(catalog).toHaveLength(6);
    const folder = resolve('review/gate-8-f3-six-world-content-calibration-mega/database');
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      resolve(folder, 'review-bootstrap.json'),
      JSON.stringify(
        {
          synthetic: true,
          database: '127.0.0.1:55435/answer_mystery_gate7_test',
          applicationServicesOnly: true,
          calibrationHash: bundle.contentHash,
          applied,
          rerunOutcome: 'already_applied',
          historicalDefinitionsByteStable: versions.every(
            (entry) =>
              entry.previousDefinitionSha256 === entry.historicalDefinitionSha256AfterPublication,
          ),
          characterVectorsUnchanged: true,
          versions,
          catalog: catalog.map((entry) => ({
            worldId: entry.world.id,
            testId: entry.test.id,
            testSlug: entry.test.slug,
            publicationVersion: entry.publicationVersion,
            questionCount: entry.questionCount,
          })),
        },
        null,
        2,
      ) + '\n',
    );
  }, 180000);
});
