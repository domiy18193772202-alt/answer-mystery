import { describe, expect, it } from 'vitest';
import {
  aggregateStageProfile,
  aggregateStageProfileV2,
  classifyProfileChange,
  compareRetake,
} from '../packages/application/src';
import type {
  ProfileCatalogEntry,
  ProfileObservation,
  StageProfileV2,
} from '../packages/domain/src/growth';
import { GLOBAL_DIMENSION_IDS } from '../packages/personality-engine/src';
import { selectHeroWorlds } from '../apps/client/app/_lib/home-hero';
import type { RuntimeWorld } from '../apps/client/app/_lib/published-client';

const owner = { kind: 'user' as const, id: 'gate8-owner' };
const generatedAt = '2026-08-29T09:00:00.000Z';
function observation(input: {
  index: number;
  value: number;
  worldId: string;
  testId: string;
  completedAt?: string;
  testVersion?: string;
  characterId?: string;
}): ProfileObservation {
  const completedAt =
    input.completedAt ?? `2026-08-${String(input.index + 1).padStart(2, '0')}T08:00:00.000Z`;
  const attemptId = `attempt-${input.index}`;
  const testVersion = input.testVersion ?? 'test-v1';
  const characterId = input.characterId ?? `character-${input.index}`;
  return {
    attempt: {
      id: attemptId,
      userId: owner.id,
      anonymousIdentityId: null,
      originAnonymousIdentityId: null,
      ownershipClaimId: null,
      worldId: input.worldId,
      testId: input.testId,
      testVersion,
      modelVersion: 'model-v1',
      resultTemplateVersion: 'result-v1',
      status: 'completed',
      locale: 'zh-CN',
      startedAt: completedAt,
      completedAt,
    },
    snapshot: {
      schemaVersion: 1,
      id: `result-${input.index}`,
      attemptId,
      testVersion,
      modelVersion: 'model-v1',
      resultTemplateVersion: 'result-v1',
      answerSetDigest: `digest-${input.index}`,
      rawDimensionScores: { schemaVersion: 1, entries: [] },
      normalizedDimensionScores: {
        schemaVersion: 1,
        entries: GLOBAL_DIMENSION_IDS.map((dimensionId) => ({
          dimensionId,
          normalized: input.value,
          measured: true,
          coverage: 1,
        })),
      },
      localDimensionScores: {
        schemaVersion: 1,
        entries: [
          {
            dimensionId: 'local-strategy',
            raw: input.value,
            possibleMin: 0,
            possibleMax: 100,
            normalized: input.value,
            measured: true,
            coverage: 1,
          },
        ],
      },
      topMatches: { schemaVersion: 1, entries: [] },
      finalCharacterId: characterId,
      matchScore: 70,
      resultContentSnapshot: {
        schemaVersion: 1,
        locale: 'zh-CN',
        characterId,
        displayName: `身份 ${input.index}`,
        fourKeywords: ['阶段', '观察', '选择', '变化'],
        oneLineResult: 'Gate 8 单元测试快照。',
        threeReasons: ['原因一', '原因二', '原因三'],
        worldId: input.worldId,
        worldSlug: input.worldId,
        worldName: input.worldId,
        testId: input.testId,
        testSlug: input.testId,
      },
      supersedesResultSnapshotId: null,
      createdAt: completedAt,
    },
  };
}
const catalog: readonly ProfileCatalogEntry[] = [
  {
    worldId: 'world-a',
    worldSlug: 'world-a',
    worldName: '世界 A',
    testFamilyId: 'test-a',
    testSlug: 'test-a',
    sortOrder: 0,
  },
  {
    worldId: 'world-b',
    worldSlug: 'world-b',
    worldName: '世界 B',
    testFamilyId: 'test-b',
    testSlug: 'test-b',
    sortOrder: 1,
  },
];
function v2(
  observations: readonly ProfileObservation[],
  previous?: StageProfileV2 | null,
): StageProfileV2 {
  const triggerResultId = [...observations]
    .sort(
      (left, right) =>
        left.attempt.completedAt!.localeCompare(right.attempt.completedAt!) ||
        left.attempt.id.localeCompare(right.attempt.id),
    )
    .at(-1)?.snapshot.id;
  return aggregateStageProfileV2({
    owner,
    observations,
    catalog,
    generatedAt,
    checkpointReason: 'RESULT_COMPLETED',
    triggerResultId,
    previous,
    profileId: `profile-${observations.length}`,
  });
}

describe('Gate 8 Stage Profile V2 deterministic truth', () => {
  it('leaves the Stage Profile V1 algorithm and version semantics unchanged', () => {
    const row = observation({ index: 0, value: 31, worldId: 'world-a', testId: 'test-a' });
    const profile = aggregateStageProfile(owner, [row], generatedAt, 'v1');
    expect(profile).toMatchObject({
      profileVersion: 'STAGE_PROFILE_V1',
      completedTestCount: 1,
    });
    expect(profile.globalDimensions[0]).toMatchObject({
      dimensionId: 'socialEnergy',
      value: 31,
      observationCount: 1,
    });
  });

  it('selects only the latest result per logical test family without deleting history', () => {
    const first = observation({ index: 0, value: 10, worldId: 'world-a', testId: 'test-a' });
    const retake = observation({ index: 1, value: 70, worldId: 'world-a', testId: 'test-a' });
    const profile = v2([first, retake]);
    expect(profile.completedTestCount).toBe(2);
    expect(profile.completedTestFamilyCount).toBe(1);
    expect(profile.sourceResultIds).toEqual(['result-0', 'result-1']);
    expect(profile.canonicalResultIds).toEqual(['result-1']);
    expect(profile.globalDimensions[0]).toMatchObject({
      value: 70,
      contributingWorldCount: 1,
      contributingTestFamilyCount: 1,
      canonicalResultCount: 1,
    });
    expect(profile.profileConfidence).toBe('LOW_OBSERVATION');
  });

  it('normalizes within a world before giving each world equal weight', () => {
    const profile = aggregateStageProfileV2({
      owner,
      observations: [
        observation({ index: 0, value: 0, worldId: 'world-a', testId: 'test-a-1' }),
        observation({ index: 1, value: 60, worldId: 'world-a', testId: 'test-a-2' }),
        observation({ index: 2, value: 90, worldId: 'world-b', testId: 'test-b' }),
      ],
      catalog: [],
      generatedAt,
      checkpointReason: 'LEGACY_BASELINE',
      profileId: 'normalized',
    });
    expect(profile.globalDimensions[0]?.value).toBe(60); // mean(mean(0,60), 90)
    expect(profile.globalDimensions[0]).toMatchObject({
      contributingWorldCount: 2,
      contributingTestFamilyCount: 3,
    });
  });

  it('is input-order stable, version-aware and stable under same-timestamp ties', () => {
    const rows = [
      observation({
        index: 2,
        value: 70,
        worldId: 'world-a',
        testId: 'test-a',
        completedAt: '2026-08-20T08:00:00.000Z',
        testVersion: 'test-v2',
      }),
      observation({
        index: 1,
        value: 30,
        worldId: 'world-a',
        testId: 'test-a',
        completedAt: '2026-08-20T08:00:00.000Z',
      }),
    ];
    const forward = v2(rows);
    const reverse = v2([...rows].reverse());
    expect(forward).toEqual(reverse);
    expect(forward.canonicalResultIds).toEqual(['result-2']);
    expect(forward.globalDimensions[0]?.value).toBe(70);
  });

  it('classifies checkpoint changes with locked non-marketing thresholds', () => {
    expect(classifyProfileChange(2.99)).toBe('NO_MATERIAL_CHANGE');
    expect(classifyProfileChange(3)).toBe('SMALL_CHANGE');
    expect(classifyProfileChange(-7.99)).toBe('SMALL_CHANGE');
    expect(classifyProfileChange(8)).toBe('NOTABLE_CHANGE');
    const first = v2([observation({ index: 0, value: 40, worldId: 'world-a', testId: 'test-a' })]);
    const second = v2(
      [
        observation({ index: 0, value: 40, worldId: 'world-a', testId: 'test-a' }),
        observation({ index: 1, value: 60, worldId: 'world-b', testId: 'test-b' }),
      ],
      first,
    );
    expect(second.globalDimensions[0]?.recentDelta).toBe(10);
    expect(second.overallChange).toBe('NOTABLE_CHANGE');
  });

  it('keeps retake change separate from world-normalized long-term change', () => {
    const a1 = observation({ index: 0, value: 20, worldId: 'world-a', testId: 'test-a' });
    const b1 = observation({ index: 1, value: 80, worldId: 'world-b', testId: 'test-b' });
    const previous = v2([a1, b1]);
    const a2 = observation({ index: 2, value: 40, worldId: 'world-a', testId: 'test-a' });
    const current = v2([a1, b1, a2], previous);
    const retake = compareRetake(a2, a1);
    expect(retake.dimensionDeltas[0]?.delta).toBe(20);
    expect(current.globalDimensions[0]?.recentDelta).toBe(10);
  });

  it('does not let repeated retakes fake maturity or static world weighting', () => {
    const rows = Array.from({ length: 20 }, (_, index) =>
      observation({ index, value: index, worldId: 'world-a', testId: 'test-a' }),
    );
    const profile = v2(rows);
    expect(profile.completedTestCount).toBe(20);
    expect(profile.completedTestFamilyCount).toBe(1);
    expect(profile.exploredWorldCount).toBe(1);
    expect(profile.profileConfidence).toBe('LOW_OBSERVATION');
    expect(profile.globalDimensions[0]?.canonicalResultCount).toBe(1);
  });

  it('reports cross-world consistency and longitudinal stability as distinct metrics', () => {
    const rows = [
      observation({ index: 0, value: 50, worldId: 'world-a', testId: 'test-a' }),
      observation({ index: 1, value: 54, worldId: 'world-a', testId: 'test-a' }),
      observation({ index: 2, value: 90, worldId: 'world-b', testId: 'test-b' }),
    ];
    const dimension = v2(rows).globalDimensions[0]!;
    expect(dimension.crossWorldConsistency).toBe('CONTEXT_VARIATION');
    expect(dimension.longitudinalStability).toBe('STABLE');
  });

  it('recommends from published truth with deterministic catalog-order tie breaking', () => {
    const first = v2([observation({ index: 0, value: 50, worldId: 'world-a', testId: 'test-a' })]);
    expect(first.recommendation).toMatchObject({
      worldId: 'world-b',
      testFamilyId: 'test-b',
      reason: 'UNEXPLORED_WORLD',
    });
    const all = v2([
      observation({ index: 0, value: 50, worldId: 'world-a', testId: 'test-a' }),
      observation({ index: 1, value: 50, worldId: 'world-b', testId: 'test-b' }),
    ]);
    expect(all.recommendation).toMatchObject({
      testFamilyId: 'test-a',
      reason: 'ALL_WORLDS_EXPLORED',
    });
  });
});

describe('Gate 8 Home Hero published-catalog consistency', () => {
  const world = (slug: string, available = true): RuntimeWorld => ({
    id: `world.${slug}`,
    slug,
    testSlug: `${slug}-test`,
    path: `/world/${slug}`,
    className: `world-${slug}`,
    index: '01',
    title: slug,
    shortTitle: slug,
    question: slug,
    description: slug,
    longDescription: slug,
    image: '/fixture.png',
    imageAlt: slug,
    accent: '#000',
    questionCount: '10 questions',
    duration: '4 minutes',
    status: available ? 'available' : 'unavailable',
    available,
  });
  it('projects the current catalog directly and cannot retain a stale slug', () => {
    const published = [
      world('three-kingdoms'),
      world('shanhai'),
      world('journey-west'),
      world('honor-of-kings'),
      world('afterlight'),
      world('greek-myth'),
    ];
    const hero = selectHeroWorlds(published);
    expect(hero.map((entry) => entry.slug)).toEqual([
      'three-kingdoms',
      'shanhai',
      'journey-west',
      'honor-of-kings',
    ]);
    expect(hero.every((entry) => published.includes(entry))).toBe(true);
  });

  it('does not silently reserve a slot for an unavailable or missing world', () => {
    const published = [world('a'), world('b', false), world('c'), world('d'), world('e')];
    expect(selectHeroWorlds(published).map((entry) => entry.slug)).toEqual(['a', 'c', 'd', 'e']);
  });
});
