import {
  emptyStudioSnapshot,
  type WorldDraft,
  type TestDraft,
  type PublicationValidationReport,
  type StudioAuthoringSnapshot,
} from '../../packages/domain/src/studio-authoring';

export function worldUpdateFields(world: WorldDraft) {
  return {
    slug: world.slug,
    name: world.name,
    shortDescription: world.shortDescription,
    longDescription: world.longDescription,
    status: world.status,
    themeKey: world.themeKey,
    coverAsset: world.coverAsset,
    heroAsset: world.heroAsset,
    sortOrder: world.sortOrder,
  };
}

export const draftWorld: WorldDraft = {
  id: 'world:batch2-fixture',
  slug: 'batch2-fixture',
  name: '草稿世界fixture',
  shortDescription: '草稿简介',
  longDescription: '详细简介',
  status: 'draft',
  themeKey: 'fixture-theme',
  coverAsset: null,
  heroAsset: null,
  sortOrder: 0,
  createdAt: '2026-10-02T00:00:00Z',
  updatedAt: '2026-10-02T00:00:00Z',
  revision: 1,
};
export const draftTest: TestDraft = {
  id: 'test.fixture',
  worldId: draftWorld.id,
  slug: 'batch2-test',
  name: '待处理测试fixture',
  subtitle: '',
  description: '测试简介',
  testType: 'side',
  status: 'draft',
  estimatedMinutes: 3,
  coverAsset: null,
  heroAsset: null,
  locale: 'zh-CN',
  algorithmVersion: 'answer-mystery-weighted-rms-v1',
  createdAt: draftWorld.createdAt,
  updatedAt: draftWorld.updatedAt,
  revision: 1,
};
export function contentSnapshot(): StudioAuthoringSnapshot {
  return {
    ...emptyStudioSnapshot(),
    worlds: [draftWorld],
    tests: [draftTest],
    questions: [
      {
        id: 'q.fixture.1',
        testId: draftTest.id,
        stableKey: 'q-fixture',
        sortOrder: 0,
        type: 'single-choice',
        prompt: '定位题目fixture',
        context: '',
        helperText: '',
        required: true,
        questionWeight: 1,
        createdAt: draftWorld.createdAt,
        updatedAt: draftWorld.updatedAt,
        revision: 1,
      },
    ],
    options: [
      {
        id: 'o.fixture.1',
        questionId: 'q.fixture.1',
        stableKey: 'o-fixture',
        sortOrder: 0,
        label: '选项fixture',
        description: '',
        asset: null,
        createdAt: draftWorld.createdAt,
        updatedAt: draftWorld.updatedAt,
        revision: 1,
      },
    ],
    characters: [
      {
        id: 'character.fixture.1',
        worldId: draftWorld.id,
        stableKey: 'character-fixture',
        name: '定位角色fixture',
        shortTitle: '角色',
        summary: '角色简介',
        keywords: [],
        freeExplanation: '角色解释',
        portraitAsset: null,
        shareAsset: null,
        status: 'draft',
        createdAt: draftWorld.createdAt,
        updatedAt: draftWorld.updatedAt,
        revision: 1,
      },
    ],
    testCharacters: [{ testId: draftTest.id, characterId: 'character.fixture.1', sortOrder: 0 }],
    assets: [
      {
        id: 'asset.fixture.1',
        stableKey: 'asset-fixture',
        kind: 'document',
        url: '/assets/fixture.txt',
        alt: '定位素材fixture',
        width: null,
        height: null,
        usage: 'fixture',
        createdAt: draftWorld.createdAt,
        updatedAt: draftWorld.updatedAt,
        revision: 1,
      },
    ],
    commercialConfigs: [
      {
        testId: draftTest.id,
        createdAt: draftWorld.createdAt,
        updatedAt: draftWorld.updatedAt,
        revision: 1,
      } as StudioAuthoringSnapshot['commercialConfigs'][number],
    ],
  };
}
export const blockerReport: PublicationValidationReport = {
  valid: false,
  draftRevision: 1,
  blockers: [
    {
      code: 'INSUFFICIENT_OPTIONS',
      severity: 'blocker',
      path: 'questions.q.fixture.1.options',
      message: '题目需补充选项fixture',
    },
  ],
  warnings: [],
};
