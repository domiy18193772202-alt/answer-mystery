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
const changedWorlds = ['three-kingdoms', 'journey-west', 'greek-myth'] as const;

function digest(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

run.sequential('Gate 8 F3 HUMAN F1 preserved review publication', () => {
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

  it('publishes only the three affected worlds and retains every prior immutable definition', async () => {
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
          if (!definition) throw new Error(`Missing review publication ${world.testSlug}`);
          return [world.key, definition] as const;
        }),
      ),
    );

    const applied = await applyGate8F3Calibration(studio, actor, bundle);
    expect(applied).toEqual({
      outcome: 'applied',
      testsUpdated: 0,
      questionsUpdated: 6,
      optionsUpdated: 22,
      weightsUpdated: 0,
    });
    const calibrated = await studio.readSnapshot();
    expect({
      characters: calibrated.characters,
      characterVectors: calibrated.characterVectors,
      localCharacterVectors: calibrated.localCharacterVectors,
    }).toEqual(beforeCharacters);

    const versions = [];
    for (const key of changedWorlds) {
      const world = bundle.worlds.find((candidate) => candidate.key === key)!;
      const before = beforeDefinitions[key]!;
      const test = calibrated.tests.find((candidate) => candidate.id === world.testId)!;
      const input = {
        testId: test.id,
        expectedRevision: test.revision,
        idempotencyKey: `gate8-f3-human-f1-${key}-${bundle.contentHash.slice(-12)}`,
        notes: 'Gate 8 F3 HUMAN F1 nine-question local review publication.',
        status: 'published' as const,
      };
      const first = await publication.publish(actor, input);
      expect(first.outcome).toBe('published');
      await expect(publication.publish(actor, input)).resolves.toMatchObject({
        outcome: 'already_published',
        publication: { id: first.publication.id },
      });
      const current = (await published.find(world.testSlug))!;
      const historical = (await published.find(world.testSlug, before.publication.versionNumber))!;
      expect(current.publication.versionNumber).toBe(before.publication.versionNumber + 1);
      expect(current.testVersion.snapshot.questions.map((question) => question.prompt)).toEqual(
        world.questions.map((question) => question.prompt),
      );
      expect(
        current.testVersion.snapshot.questions.flatMap((question) =>
          question.options.map((option) => option.label),
        ),
      ).toEqual(
        world.questions.flatMap((question) => question.options.map((option) => option.label)),
      );
      expect(digest(historical)).toBe(digest(before));
      versions.push({
        key,
        previousPublicationVersion: before.publication.versionNumber,
        currentPublicationVersion: current.publication.versionNumber,
        previousDefinitionSha256: digest(before),
        historicalDefinitionSha256AfterPublication: digest(historical),
      });
    }

    for (const world of bundle.worlds.filter(
      (candidate) => !changedWorlds.includes(candidate.key as (typeof changedWorlds)[number]),
    )) {
      const current = (await published.find(world.testSlug))!;
      expect(current.publication.id).toBe(beforeDefinitions[world.key]!.publication.id);
    }
    await expect(applyGate8F3Calibration(studio, actor, bundle)).resolves.toEqual({
      outcome: 'already_applied',
      testsUpdated: 0,
      questionsUpdated: 0,
      optionsUpdated: 0,
      weightsUpdated: 0,
    });

    const folder = resolve('review/gate-8-f3-six-world-content-calibration-mega/database');
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      resolve(folder, 'f1-review-publication.json'),
      JSON.stringify(
        {
          database: '127.0.0.1:55435/answer_mystery_gate7_test',
          applicationServicesOnly: true,
          calibrationHash: bundle.contentHash,
          applied,
          rerunOutcome: 'already_applied',
          characterVectorsUnchanged: true,
          unchangedWorldPointersPreserved: true,
          historicalDefinitionsByteStable: versions.every(
            (entry) =>
              entry.previousDefinitionSha256 === entry.historicalDefinitionSha256AfterPublication,
          ),
          versions,
        },
        null,
        2,
      ) + '\n',
    );
  }, 180_000);
});
