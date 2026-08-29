/** Offline transport review only. Database integration always imports through ContentPackService. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { TestAuthoringGraph } from '../../packages/domain/src';
import { contentPackSchema, type ContentPack } from '../../packages/schemas/src';

export const GATE7_KEYS = [
  'three-kingdoms',
  'shanhai',
  'journey-west',
  'honor-of-kings',
  'afterlight',
  'greek-myth',
] as const;
export function readGate7Pack(key: (typeof GATE7_KEYS)[number]): ContentPack {
  return contentPackSchema.parse(
    JSON.parse(readFileSync(resolve('content-packs/gate-7', `${key}.content-pack.json`), 'utf8')),
  );
}
export function graphFromGate7Pack(pack: ContentPack): TestAuthoringGraph {
  const stamp = {
    createdAt: pack.provenance.createdAt,
    updatedAt: pack.provenance.createdAt,
    revision: 1,
  };
  return {
    world: { ...pack.world, ...stamp },
    test: { ...pack.test, ...stamp },
    assets: pack.assets.map((a) => ({ ...a, ...stamp })),
    questions: pack.questions.map((q) => ({
      ...q,
      ...stamp,
      options: q.options.map((o) => ({ ...o, ...stamp })),
    })),
    globalDimensions: pack.globalDimensions,
    localDimensions: pack.localDimensions.map((d) => ({ ...d, ...stamp })),
    optionWeights: pack.questions.flatMap((q) =>
      q.options.flatMap((o) => o.weights.map((w) => ({ ...w, ...stamp }))),
    ),
    dimensionWeights: pack.dimensionWeights.map((d) => ({ ...d, testId: pack.test.id, ...stamp })),
    characters: pack.characters.map((c) => ({
      ...c,
      ...stamp,
      vectors: pack.globalDimensions.map((d) => ({
        characterId: c.id,
        dimensionId: d.id,
        value: c.globalVector[d.id],
        updatedAt: stamp.updatedAt,
      })),
      localVectors: pack.localDimensions.map((d) => ({
        characterId: c.id,
        testId: pack.test.id,
        dimensionId: d.id,
        value: c.localVector[d.stableKey],
        updatedAt: stamp.updatedAt,
      })),
      resultTemplate: { ...c.resultTemplate, ...stamp },
    })),
    commercial: { ...pack.commercial, testId: pack.test.id, ...stamp },
    integrityIssues: [],
  };
}
