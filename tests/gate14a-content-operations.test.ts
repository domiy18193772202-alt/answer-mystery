import { describe, expect, it, vi } from 'vitest';
import {
  filterStudioContent,
  findingDestination,
} from '../apps/studio/app/_components/studio-content-operations';
import { StudioAuthoringService } from '../packages/application/src/studio-authoring-service';
import {
  isEditableStudioWorld,
  type StudioPersistence,
  type StudioRepositories,
  type StudioRole,
} from '../packages/domain/src/studio-authoring';
import { rbacHarness } from './fixtures/gate14a-rbac-harness';
import {
  draftWorld,
  worldUpdateFields,
  draftTest,
  contentSnapshot,
  blockerReport,
} from './fixtures/gate14a-content-operations';

describe('Gate14A Batch2 content operations', () => {
  const filters = { query: '', worldId: '', status: '', problem: 'ALL' as const };
  const tests = [
    draftTest,
    { ...draftTest, id: 'test.warning', name: '质量提示', status: 'internal' as const },
    {
      ...draftTest,
      id: 'test.clean',
      worldId: 'world.other',
      name: '干净内容',
      status: 'published' as const,
    },
  ];
  const reports = {
    [draftTest.id]: blockerReport,
    'test.warning': {
      ...blockerReport,
      blockers: [],
      warnings: [{ ...blockerReport.blockers[0], severity: 'warning' as const }],
    },
  };
  it('combines name/world/status/problem filters without modifying source data', () => {
    expect(
      filterStudioContent(tests, reports, {
        query: ' 待处理 ',
        worldId: draftWorld.id,
        status: 'draft',
        problem: 'BLOCKER',
      }),
    ).toEqual([draftTest]);
    expect(filterStudioContent(tests, reports, { ...filters, problem: 'PROBLEM' })).toHaveLength(2);
    expect(filterStudioContent(tests, reports, { ...filters, problem: 'BLOCKER' })).toEqual([
      draftTest,
    ]);
    expect(
      filterStudioContent(tests, reports, {
        ...filters,
        worldId: 'world.other',
        status: 'published',
      }),
    ).toEqual([tests[2]]);
    expect(filterStudioContent(tests, reports, { ...filters, query: 'missing' })).toEqual([]);
    expect(filterStudioContent(tests, reports, filters)).toEqual(tests);
  });
  it.each([
    ['questions.q.fixture.1.options', '/tests/batch2-test?question=q.fixture.1'],
    ['options.o.fixture.1.weights.dimension', '/tests/batch2-test?question=q.fixture.1'],
    [
      'characters.character.fixture.1.resultTemplate',
      '/characters/character.fixture.1?test=test.fixture&tab=result',
    ],
    [
      'localCharacterVectors.character.fixture.1.dimension',
      '/characters/character.fixture.1?test=test.fixture&tab=vector',
    ],
    ['assets.asset.fixture.1', '/assets?asset=asset.fixture.1#asset-asset.fixture.1'],
    ['commercial', '/tests/batch2-test?section=commercial'],
    ['test.experience', '/tests/batch2-test?section=test'],
    ['world', '/worlds?world=world%3Abatch2-fixture'],
    ['dimensions.model', '/content/batch2-test/mapping'],
    ['unknown.future', '/content/batch2-test/basics'],
    ['questions.foreign', '/content/batch2-test/basics'],
  ])('maps %s to the correct current-test destination', (path, destination) => {
    expect(findingDestination(contentSnapshot(), draftTest.id, { path })).toBe(destination);
  });
  it('rejects a real question belonging to a different test and disambiguates dotted IDs', () => {
    const snapshot = contentSnapshot();
    const questions = [
      ...snapshot.questions,
      { ...snapshot.questions[0], id: 'q.foreign', testId: 'other' },
      { ...snapshot.questions[0], id: 'q.fixture' },
    ];
    expect(
      findingDestination({ ...snapshot, questions }, draftTest.id, { path: 'questions.q.foreign' }),
    ).toBe('/content/batch2-test/basics');
    expect(
      findingDestination({ ...snapshot, questions }, draftTest.id, {
        path: 'questions.q.fixture.1.type',
      }),
    ).toBe('/tests/batch2-test?question=q.fixture.1');
  });
  it.each([
    'three-kingdoms',
    'shanhai',
    'journey-west',
    'greek-myth',
    'honor-of-kings',
    'afterlight',
  ])('never unlocks frozen %s even with draft status or a changed slug', (slug) => {
    expect(isEditableStudioWorld({ ...draftWorld, slug })).toBe(false);
    expect(isEditableStudioWorld({ ...draftWorld, id: `world.${slug}` })).toBe(false);
  });
  it.each(['owner', 'admin', 'editor', 'analyst', 'support'] as StudioRole[])(
    '%s world update uses persisted authorization and draft protection',
    async (role) => {
      const h = rbacHarness();
      const update = vi.fn(async (world) => world);
      const touch = vi.fn(async () => {});
      const tx = {
        ...h.persistence,
        readSnapshot: async () => contentSnapshot(),
        updateWorld: update,
        touchTestsForWorld: touch,
      } as unknown as StudioRepositories;
      const persistence = {
        ...h.persistence,
        unitOfWork: { run: async (work: (tx: StudioRepositories) => Promise<unknown>) => work(tx) },
      } as StudioPersistence;
      const service = new StudioAuthoringService({ persistence });
      const { id, revision } = draftWorld;
      const value = worldUpdateFields(draftWorld);
      const command = {
        action: 'updateWorld' as const,
        id,
        expectedRevision: revision,
        value: { ...value, name: '更新草稿fixture' },
      };
      if (['owner', 'admin', 'editor'].includes(role)) {
        await expect(service.execute(await h.actor(role), command)).resolves.toMatchObject({
          name: '更新草稿fixture',
          status: 'draft',
          revision: 2,
        });
        expect(touch).toHaveBeenCalledWith(id, expect.any(String));
        expect(h.audit.at(-1)?.action).toBe('UPDATE_WORLD');
      } else {
        await expect(service.execute(await h.actor(role), command)).rejects.toMatchObject({
          code: 'PERMISSION_DENIED',
        });
        expect(update).not.toHaveBeenCalled();
      }
      for (const world of [
        { ...draftWorld, status: 'active' as const },
        { ...draftWorld, slug: 'shanhai' },
      ]) {
        const guarded = new StudioAuthoringService({
          persistence: {
            ...persistence,
            unitOfWork: {
              run: async (work: (tx: StudioRepositories) => Promise<unknown>) =>
                work({
                  ...tx,
                  readSnapshot: async () => ({ ...contentSnapshot(), worlds: [world] }),
                }),
            },
          } as StudioPersistence,
        });
        if (['owner', 'admin', 'editor'].includes(role))
          await expect(guarded.execute(await h.actor(role), command)).rejects.toMatchObject({
            code: 'VALIDATION_FAILED',
          });
      }
    },
  );
  it('preserves revision conflicts and rejects attempts to change draft into active', async () => {
    const h = rbacHarness();
    const update = vi.fn(async () => undefined);
    const tx = {
      ...h.persistence,
      readSnapshot: async () => contentSnapshot(),
      updateWorld: update,
    } as unknown as StudioRepositories;
    const service = new StudioAuthoringService({
      persistence: {
        ...h.persistence,
        unitOfWork: { run: async (work: (tx: StudioRepositories) => Promise<unknown>) => work(tx) },
      } as StudioPersistence,
    });
    const { id, revision } = draftWorld;
    const value = worldUpdateFields(draftWorld);
    await expect(
      service.execute(await h.actor('editor'), {
        action: 'updateWorld',
        id,
        expectedRevision: revision,
        value,
      }),
    ).rejects.toMatchObject({ code: 'EDIT_CONFLICT' });
    await expect(
      service.execute(await h.actor('editor'), {
        action: 'updateWorld',
        id,
        expectedRevision: revision,
        value: { ...value, status: 'active' },
      }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    expect(update).toHaveBeenCalledTimes(1);
    expect(h.audit).toHaveLength(0);
  });
});
