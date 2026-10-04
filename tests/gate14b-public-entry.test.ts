import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextRequest } from 'next/server';
import { PublishedContentService } from '../packages/application/src/published-content-service';
import type {
  PublishedContentDefinition,
  StudioPersistence,
} from '../packages/domain/src/studio-authoring';
import { GET as catalogGET } from '../apps/client/app/api/public/catalog/route';
import { GET as definitionGET } from '../apps/client/app/api/public/tests/[slug]/route';
import { GET as currentGET } from '../apps/client/app/api/attempt/current/route';
import { GET as healthGET } from '../apps/client/app/api/health/ready/route';
import HomePage from '../apps/client/app/page';
import DeepPage from '../apps/client/app/[...slug]/page';
import PreviewPage from '../apps/client/app/studio-preview/page';

const holder = vi.hoisted(() => ({
  runtime: {} as unknown,
  headers: new Headers(),
  principal: null as unknown,
  record: null as unknown,
  read: vi.fn(),
}));
vi.mock('../apps/client/app/_server/runtime', () => ({ getServerRuntime: () => holder.runtime }));
vi.mock('next/headers', () => ({ headers: async () => holder.headers }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));
vi.mock('../apps/client/app/prototype', () => ({ default: () => 'ACTIVE_APPLICATION' }));
vi.mock('../apps/client/app/_server/attempt-record', () => ({
  readCurrentAttempt: (...args: unknown[]) => {
    holder.read(...args);
    return holder.record;
  },
  attemptRecordDto: () => ({ fixture: true }),
}));
vi.mock('../apps/client/app/_server/route-support', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  resolveBrowserPrincipal: async () => holder.principal,
}));

function fixture(): PublishedContentDefinition {
  const version = (id: string, snapshot: unknown) => ({
    id,
    testId: 'r2-test',
    versionNumber: 1,
    sourceDraftRevision: 1,
    createdAt: '2026-10-04T00:00:00Z',
    snapshot,
  });
  return {
    publication: {
      id: 'r2-active',
      testId: 'r2-test',
      versionNumber: 1,
      testVersionId: 'r2-tv',
      modelVersionId: 'r2-mv',
      resultTemplateVersionId: 'r2-rv',
      status: 'published',
    },
    testVersion: version('r2-tv', {
      schemaVersion: 1,
      world: { id: 'r2-world', slug: 'r2-world', name: '隔离世界' },
      test: { id: 'r2-test', worldId: 'r2-world', slug: 'r2-test', name: '隔离测试' },
      questions: [{ id: 'q1', required: true, questionWeight: 1, options: [] }],
    }),
    modelVersion: version('r2-mv', {
      schemaVersion: 1,
      localDimensions: [],
      dimensionWeights: {},
      optionWeights: [],
      characters: [{ id: 'c1', globalVector: {}, localVector: {} }],
    }),
    resultTemplateVersion: version('r2-rv', {
      schemaVersion: 1,
      templates: [{ characterId: 'c1' }],
    }),
  } as unknown as PublishedContentDefinition;
}
function install(active: readonly PublishedContentDefinition[] = []) {
  const persistence = {
    listCurrentPublished: vi.fn(async () => active),
    findPublishedBySlug: vi.fn(async () => active[0]),
    findPublishedByBinding: vi.fn(async () => fixture()),
  };
  holder.runtime = {
    config: {
      environment: 'production',
      answerMysteryEnvironment: 'PRODUCTION',
      applicationOrigin: 'https://daanmijing.cn',
      trustedProxy: true,
    },
    published: new PublishedContentService(persistence as unknown as StudioPersistence),
    readiness: vi.fn(async () => ({ ready: true, checks: {} })),
  };
  return persistence;
}
function request(path: string) {
  return new NextRequest('https://daanmijing.cn' + path, { headers: holder.headers });
}
const context = () => ({ params: Promise.resolve({ slug: 'r2-test' }) });
beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('ANSWER_MYSTERY_ENV', 'PRODUCTION');
  holder.headers = new Headers({
    host: 'daanmijing.cn',
    'x-forwarded-host': 'daanmijing.cn',
    'x-forwarded-proto': 'https',
  });
  holder.principal = null;
  holder.record = null;
  holder.read.mockClear();
  install();
});
afterEach(() => vi.unstubAllEnvs());

describe('Gate14B production active-publication admission', () => {
  it('serves a closed launch at root and deep links with NONE, while health is ready and writes never occur', async () => {
    const persistence = install();
    const root = renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }));
    const deep = renderToStaticMarkup(
      await DeepPage({
        params: Promise.resolve({ slug: ['world', 'r2-world'] }),
        searchParams: Promise.resolve({}),
      }),
    );
    for (const html of [root, deep]) {
      expect(html).toContain('尚未开放');
      expect(html).not.toContain('ACTIVE_APPLICATION');
      expect(html).not.toContain('Studio');
    }
    expect((await healthGET()).status).toBe(200);
    expect(await (await catalogGET(request('/api/public/catalog'))).json()).toEqual({
      ok: true,
      catalog: [],
    });
    expect((await definitionGET(request('/api/public/tests/r2-test'), context())).status).toBe(404);
    expect(persistence.listCurrentPublished).toHaveBeenCalled();
  });
  it('uses only active fixtures; planned-only persisted versions are not read', async () => {
    const planned = fixture();
    const persistence = install();
    Object.assign(persistence, {
      readSnapshot: vi.fn(async () => ({
        testVersions: [planned.testVersion],
        plannedPublication: planned,
      })),
      createPublication: vi.fn(),
      setCurrentPublication: vi.fn(),
    });
    expect(renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }))).toContain(
      '尚未开放',
    );
    expect(
      (persistence as typeof persistence & { readSnapshot: ReturnType<typeof vi.fn> }).readSnapshot,
    ).not.toHaveBeenCalled();
    install([fixture()]);
    expect(renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }))).toContain(
      'ACTIVE_APPLICATION',
    );
    const response = await definitionGET(request('/api/public/tests/r2-test'), context());
    expect(response.status).toBe(200);
    expect((await response.json()).definition.publication.id).toBe('r2-active');
    expect(response.headers.get('cache-control')).toContain('no-store');
  });
  it.each(['internal', 'invalid-tuple', 'invalid-schema'])(
    'refuses %s publication and renders a safe unavailable state',
    async (kind) => {
      const active = structuredClone(fixture());
      if (kind === 'internal') Object.assign(active.publication, { status: 'internal' });
      if (kind === 'invalid-tuple') Object.assign(active.publication, { modelVersionId: 'wrong' });
      if (kind === 'invalid-schema')
        Object.assign(active.testVersion.snapshot, { schemaVersion: 99 });
      install([active]);
      expect((await catalogGET(request('/api/public/catalog'))).status).toBe(503);
      expect((await definitionGET(request('/api/public/tests/r2-test'), context())).status).toBe(
        503,
      );
      expect(renderToStaticMarkup(await HomePage({ searchParams: Promise.resolve({}) }))).toContain(
        '暂时无法进入',
      );
    },
  );
  it.each([
    { host: 'studio.daanmijing.cn' },
    { 'x-forwarded-host': 'attacker.cn' },
    { 'x-forwarded-proto': 'http' },
    { origin: 'https://attacker.cn' },
  ])('rejects production origin/proxy mismatch %j', async (change) => {
    install([fixture()]);
    for (const [key, value] of Object.entries(change)) holder.headers.set(key, value);
    expect((await catalogGET(request('/api/public/catalog'))).status).toBe(400);
    expect((await definitionGET(request('/api/public/tests/r2-test'), context())).status).toBe(400);
    await expect(HomePage({ searchParams: Promise.resolve({}) })).rejects.toMatchObject({
      code: 'host_rejected',
    });
  });
  it('denies public historical-version access and preserves owner-bound immutable attempt reads', async () => {
    const persistence = install([fixture()]);
    expect(
      (await definitionGET(request('/api/public/tests/r2-test?version=2'), context())).status,
    ).toBe(404);
    expect(persistence.findPublishedBySlug).toHaveBeenCalledWith('r2-test', undefined);
    expect(
      (await currentGET(request('/api/attempt/current?testSlug=r2-test&definitionVersion=1')))
        .status,
    ).toBe(404);
    holder.principal = { userId: 'isolated-user' };
    holder.record = {
      attempt: { testId: 'r2-test' },
      definition: {
        publicationVersion: 1,
        testVersionId: 'r2-tv',
        modelVersionId: 'r2-mv',
        resultTemplateVersionId: 'r2-rv',
      },
    };
    expect(
      (await currentGET(request('/api/attempt/current?testSlug=r2-test&definitionVersion=1')))
        .status,
    ).toBe(200);
    expect(holder.read).toHaveBeenCalledWith(
      holder.runtime,
      { kind: 'user', id: 'isolated-user' },
      'r2-test',
    );
    expect(persistence.findPublishedByBinding).toHaveBeenCalledWith({
      testId: 'r2-test',
      testVersionId: 'r2-tv',
      modelVersionId: 'r2-mv',
      resultTemplateVersionId: 'r2-rv',
    });
    expect(
      (await currentGET(request('/api/attempt/current?testSlug=r2-test&definitionVersion=2')))
        .status,
    ).toBe(404);
  });
  it('keeps Studio/admin paths and preview pages unavailable on the production Web origin', async () => {
    install([fixture()]);
    for (const path of ['studio', 'admin', 'studio-preview'])
      await expect(
        DeepPage({ params: Promise.resolve({ slug: [path] }), searchParams: Promise.resolve({}) }),
      ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(() => PreviewPage()).toThrow('NEXT_NOT_FOUND');
    expect(
      (await definitionGET(request('/api/public/tests/r2-test?draft=1'), context())).status,
    ).toBe(403);
  });
});
