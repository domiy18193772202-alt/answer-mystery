import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  ContentPackService,
  contentPackHash,
} from '../packages/application/src/content-pack-service';
import type { StudioPersistence } from '../packages/domain/src/studio-authoring';
import { simulateModel, type EngineModel } from '../packages/personality-engine/src';
import { contentPackSchema, type ContentPack } from '../packages/schemas/src/content-pack';
import { describe, expect, it } from 'vitest';

const PACK_FILES = [
  'shanhai.content-pack.json',
  'journey-west.content-pack.json',
  'jianghu.content-pack.json',
  'afterlight.content-pack.json',
  'greek-myth.content-pack.json',
] as const;

function readPack(fileName: (typeof PACK_FILES)[number]): ContentPack {
  return contentPackSchema.parse(
    JSON.parse(readFileSync(resolve('content-packs/gate-5', fileName), 'utf8')),
  );
}

function engineModelFromPack(pack: ContentPack): EngineModel {
  const localKeyById = new Map(
    pack.localDimensions.map((dimension) => [dimension.id, dimension.stableKey]),
  );
  const dimensionKey = (id: string) => localKeyById.get(id) ?? id;
  return {
    modelVersion: pack.contentHash,
    test: {
      testId: pack.test.id,
      testVersion: 'pack-' + pack.packRevision,
      localDimensions: pack.localDimensions.map((dimension) => ({
        id: dimension.stableKey,
        label: dimension.label,
      })),
      dimensionWeights: Object.fromEntries(
        pack.dimensionWeights.map((weight) => [dimensionKey(weight.dimensionId), weight.weight]),
      ),
      questions: pack.questions.map((question) => ({
        questionId: question.id,
        required: question.required,
        questionWeight: question.questionWeight,
        options: question.options.map((option) => ({
          optionId: option.id,
          weights: option.weights.map((weight) => ({
            dimensionId: dimensionKey(weight.dimensionId),
            effect: weight.weight,
          })),
        })),
      })),
    },
    characters: pack.characters.map((character) => ({
      characterId: character.id,
      modelVersion: pack.contentHash,
      globalVector: character.globalVector,
      localVector: character.localVector,
    })),
  };
}

const validationOnlyService = new ContentPackService({
  persistence: {} as StudioPersistence,
});

describe('Gate 5 Content Pack transport', () => {
  it.each(PACK_FILES)('strictly validates %s with exact production counts and hash', (fileName) => {
    const pack = readPack(fileName);
    expect(contentPackHash(pack)).toBe(pack.contentHash);
    expect(validationOnlyService.validate(pack)).toMatchObject({
      valid: true,
      worlds: 1,
      tests: 1,
      questions: 12,
      options: 48,
      characters: 12,
    });
    expect(pack.test.status).toBe('draft');
    expect(pack.world.status).toBe('draft');
    expect(pack.assets).toEqual([]);
    expect(pack.commercial).toMatchObject({
      freeResultEnabled: true,
      deepReportEnabled: false,
      displayPrice: 0,
    });
  });

  it.each([
    [
      'duplicate question ID',
      (pack: ContentPack) => {
        pack.questions[1].id = pack.questions[0].id;
      },
    ],
    [
      'duplicate option ID',
      (pack: ContentPack) => {
        pack.questions[0].options[1].id = pack.questions[0].options[0].id;
      },
    ],
    [
      'wrong option relation',
      (pack: ContentPack) => {
        pack.questions[0].options[0].questionId = pack.questions[1].id;
      },
    ],
    [
      'wrong test/world relation',
      (pack: ContentPack) => {
        pack.test.worldId = 'world.somewhere-else';
      },
    ],
    [
      'unknown dimension',
      (pack: ContentPack) => {
        pack.questions[0].options[0].weights[0].dimensionId = 'dimension.unknown';
      },
    ],
    [
      'wrong vector dimension',
      (pack: ContentPack) => {
        Reflect.deleteProperty(pack.characters[0].globalVector, 'socialEnergy');
      },
    ],
    [
      'character not linked to test',
      (pack: ContentPack) => {
        pack.characters[0].testId = 'test.somewhere-else';
      },
    ],
    [
      'missing result template',
      (pack: ContentPack) => {
        Reflect.deleteProperty(pack.characters[0], 'resultTemplate');
      },
    ],
    [
      'wrong content hash',
      (pack: ContentPack) => {
        pack.world.name += ' changed';
      },
    ],
  ] as const)('rejects %s', (_name, mutate) => {
    const pack = structuredClone(readPack(PACK_FILES[0])) as ContentPack;
    mutate(pack);
    expect(() => validationOnlyService.validate(pack)).toThrow();
  });

  it.each([
    'https://user:password@example.test/image.png',
    'file:///private/image.png',
    'ftp://example.test/image.png',
    'javascript:alert(1)',
    'not a valid URL',
    '/assets/../../private/image.png',
    // Sensitive query names must fail Content Pack validation (Gate5 F1
    // Blocker 2), case-insensitively. Deterministic fixtures, not real secrets.
    'https://example.test/image.png?TOKEN=fixture',
    'https://example.test/image.png?Access_Token=fixture',
    'https://example.test/image.png?AUTH=fixture',
    'https://example.test/image.png?AUTHORIZATION=fixture',
    'https://example.test/image.png?credential=fixture',
    'https://example.test/image.png?signature=fixture',
    'https://example.test/image.png?sig=fixture',
    'https://example.test/image.png?key=fixture',
    'https://example.test/image.png?Api_Key=fixture',
    'https://example.test/image.png?API-KEY=fixture',
    'https://example.test/image.png?password=fixture',
    'https://example.test/image.png?Secret=fixture',
    'https://example.test/image.png?Session=fixture',
    'https://example.test/image.png?ACCESS_TOKEN=fixture',
    'https://example.test/image.png?ClientToken=fixture',
  ])('rejects unsafe asset URL %s', (url) => {
    const pack = structuredClone(readPack(PACK_FILES[0])) as ContentPack;
    pack.assets.push({
      id: 'asset.fuzz',
      stableKey: 'asset.fuzz',
      kind: 'image',
      url,
      alt: 'fuzz fixture',
      width: 10,
      height: 10,
      usage: 'TEST_FIXTURE',
      provenance: {
        source: 'TEST_FIXTURE',
        rights: 'TEST_FIXTURE',
        note: 'Deterministic malicious input; not a real credential.',
      },
    });
    pack.contentHash = contentPackHash(pack);
    expect(() => validationOnlyService.validate(pack)).toThrow();
  });

  it.each([
    'https://example.test/image.png?v=2&theme=dark',
    'https://example.test/image.png?width=800&height=600',
    'https://example.test/image.png?quality=80&version=2',
    'https://example.test/image.png?utm_source=review',
  ])('allows ordinary non-sensitive asset URL query params %s', (url) => {
    const pack = structuredClone(readPack(PACK_FILES[0])) as ContentPack;
    pack.assets.push({
      id: 'asset.fuzz',
      stableKey: 'asset.fuzz',
      kind: 'image',
      url,
      alt: 'fuzz fixture',
      width: 10,
      height: 10,
      usage: 'TEST_FIXTURE',
      provenance: {
        source: 'TEST_FIXTURE',
        rights: 'TEST_FIXTURE',
        note: 'Deterministic fixture with an ordinary query param.',
      },
    });
    pack.contentHash = contentPackHash(pack);
    expect(() => validationOnlyService.validate(pack)).not.toThrow();
  });

  it('rejects unexpected keys, oversized copy and unknown schema versions', () => {
    const original = readPack(PACK_FILES[0]);
    expect(() => contentPackSchema.parse({ ...original, unexpected: true })).toThrow();
    expect(() =>
      contentPackSchema.parse({
        ...original,
        world: { ...original.world, longDescription: 'x'.repeat(4097) },
      }),
    ).toThrow();
    // Gate 7 adds schema v2; a future unknown version must still fail closed.
    expect(() => contentPackSchema.parse({ ...original, packSchemaVersion: 3 })).toThrow();
  });
});

describe('Gate 5 official personality-engine portfolio closure', () => {
  it.each(PACK_FILES)(
    '%s reaches all 12 identities without overlap or contribution defects',
    (fileName) => {
      const model = engineModelFromPack(readPack(fileName));
      for (const sampleCount of [100, 1_000, 10_000] as const) {
        const result = simulateModel({
          model,
          sampleCount,
          seed: 42,
          strategy: 'structured_profiles',
        });
        expect(result.distribution.reduce((total, row) => total + row.count, 0)).toBe(sampleCount);
        expect(result.questionContribution).toEqual([]);
        expect(result.dimensionCoverage).toHaveLength(10);
        expect(result.dimensionCoverage.every((dimension) => dimension.questionCount === 12)).toBe(
          true,
        );
        if (sampleCount === 10_000) {
          expect(result.unreachableCharacters).toEqual([]);
          expect(
            result.diagnostics.filter(
              (diagnostic) =>
                diagnostic.code === 'CHARACTER_OVERLAP' || diagnostic.code === 'HIGH_HIT_RATE',
            ),
          ).toEqual([]);
        }
      }
      for (const seed of [1, 2026]) {
        expect(
          simulateModel({
            model,
            sampleCount: 10_000,
            seed,
            strategy: 'structured_profiles',
          }).unreachableCharacters,
        ).toEqual([]);
      }
    },
    30_000,
  );
});
