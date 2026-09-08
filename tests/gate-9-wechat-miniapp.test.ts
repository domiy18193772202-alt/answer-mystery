import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { NextRequest } from 'next/server';
import type {
  PublishedContentDefinition,
  StudioPersistence,
  TypedResponse,
} from '@answer-mystery/domain';
import type { ResultProfileEvolutionResponse } from '@answer-mystery/schemas';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildMiniappSharePayload, selectNotableRetakeChanges } from '../packages/presentation/src';
import type {
  KeyValueStorage,
  MiniappDefinition,
  MiniappQuestion,
} from '../apps/wechat-miniapp/src/contracts';
import { LOCAL_REVIEW_FIXTURES } from '../apps/wechat-miniapp/src/generated/local-review-fixtures.generated';
import {
  MINIAPP_API_PATHS,
  normalizeApiBaseUrl,
  parseCatalogResponse,
  parseDefinitionResponse,
  resolveMiniappAssetUrl,
} from '../apps/wechat-miniapp/src/services/api/http-contract';
import { LocalReviewApiClient } from '../apps/wechat-miniapp/src/services/api/local-review';
import { PublishedContentService, publishedSnapshots } from '../packages/application/src';
import {
  createServerRuntime,
  installServerRuntimeForTests,
  resetServerRuntimeForTests,
  type ServerRuntime,
} from '../apps/client/app/_server/runtime';
import { resolveMiniappAuthority } from '../apps/client/app/api/miniapp/_server';
import { PUT as saveMiniappAnswer } from '../apps/client/app/api/miniapp/attempt/answer/route';
import { POST as completeMiniappAttempt } from '../apps/client/app/api/miniapp/attempt/complete/route';
import { POST as startMiniappAttempt } from '../apps/client/app/api/miniapp/attempt/start/route';
import { POST as issueMiniappGuestSession } from '../apps/client/app/api/miniapp/guest/session/route';
import { POST as exchangeMiniappWeChatCode } from '../apps/client/app/api/miniapp/identity/wechat/exchange/route';
import { GET as readMiniappProfile } from '../apps/client/app/api/miniapp/me/profile/route';
import { GET as readMiniappEvolution } from '../apps/client/app/api/miniapp/me/results/[attemptId]/evolution/route';
import { GET as readMiniappResult } from '../apps/client/app/api/miniapp/me/results/[attemptId]/route';
import { GET as readMiniappTimeline } from '../apps/client/app/api/miniapp/me/timeline/route';
import { GET as readPublicCatalog } from '../apps/client/app/api/public/catalog/route';
import { GET as readPublicDefinition } from '../apps/client/app/api/public/tests/[slug]/route';
import {
  GATE8_F3_KEYS,
  graphFromGate8F3Calibration,
  readGate8F3Calibration,
} from '../scripts/gate-8-f3/content-fixtures';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ORIGIN = 'http://localhost:3000';
const CLIENT_SUBJECT = 'gate9-wechat-miniapp-contract';
const GUEST_A_SUBJECT = 'guest-a-device-0001';
const GUEST_B_SUBJECT = 'guest-b-device-0002';
const FIXED_NOW = '2026-09-08T08:00:00.000Z';
let timelineOwnerIds: string[] = [];
const expectedWorldCounts: Readonly<Record<string, number>> = {
  'three-kingdoms': 18,
  shanhai: 15,
  'journey-west': 16,
  'honor-of-kings': 16,
  afterlight: 20,
  'greek-myth': 15,
};

class MemoryStorage implements KeyValueStorage {
  private readonly values = new Map<string, unknown>();

  get<T>(key: string): T | undefined {
    return this.values.get(key) as T | undefined;
  }

  set<T>(key: string, value: T): void {
    this.values.set(key, value);
  }
}

function answerFor(question: MiniappQuestion, alternate: boolean): TypedResponse {
  if (question.type === 'slider') {
    const config = question.presentation?.slider;
    if (!config) throw new Error(`Missing slider presentation: ${question.id}`);
    return { type: 'slider', value: alternate ? config.max : config.min };
  }
  if (question.type === 'ranking') {
    const ids = question.options.map((option) => option.id);
    return { type: 'ranking', optionIds: alternate ? ids.reverse() : ids };
  }
  if (question.type === 'allocation') {
    const config = question.presentation?.allocation;
    if (!config) throw new Error(`Missing allocation presentation: ${question.id}`);
    const target = alternate ? question.options.at(-1) : question.options[0];
    if (!target) throw new Error(`Missing allocation option: ${question.id}`);
    return {
      type: 'allocation',
      allocations: Object.fromEntries(
        question.options.map((option) => [option.id, option.id === target.id ? config.total : 0]),
      ),
    };
  }
  const option = alternate ? question.options.at(-1) : question.options[0];
  if (!option) throw new Error(`Missing choice option: ${question.id}`);
  return { type: question.type, optionId: option.id };
}

function optionIdFor(question: MiniappQuestion, response: TypedResponse): string {
  return 'optionId' in response ? response.optionId : `${question.id}:typed-v1`;
}

async function completeLocalAttempt(
  api: LocalReviewApiClient,
  testSlug: string,
  alternate: boolean,
) {
  const definition = await api.getDefinition(testSlug);
  const attempt = await api.startAttempt({ testSlug, retake: alternate });
  for (const question of definition.questions) {
    const response = answerFor(question, alternate);
    await api.saveAnswer({
      attemptId: attempt.attemptId,
      questionId: question.id,
      optionId: optionIdFor(question, response),
      response,
    });
  }
  return api.completeAttempt(attempt.attemptId);
}

function miniappRequest(
  path: string,
  method: 'GET' | 'POST' | 'PUT',
  body?: unknown,
  token?: string,
  includeClientHeader = true,
  clientSubject = CLIENT_SUBJECT,
) {
  return new NextRequest(`${ORIGIN}${path}`, {
    method,
    headers: {
      ...(includeClientHeader ? { 'x-answer-mystery-miniapp': 'wechat-miniapp-v1' } : {}),
      'x-answer-mystery-client-subject': clientSubject,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Guest ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function currentPublishedDefinitions(): readonly PublishedContentDefinition[] {
  const calibration = readGate8F3Calibration();
  return GATE8_F3_KEYS.map((key) => {
    const graph = graphFromGate8F3Calibration(key, calibration);
    const snapshots = publishedSnapshots(graph);
    const stem = `${graph.test.id}:gate8-f3-current`;
    const versionNumber = 1;
    const testVersionId = `${stem}:test`;
    const modelVersionId = `${stem}:model`;
    const resultTemplateVersionId = `${stem}:result`;
    return {
      publication: {
        id: `${stem}:publication`,
        testId: graph.test.id,
        versionNumber,
        testVersionId,
        modelVersionId,
        resultTemplateVersionId,
        status: 'published',
        notes: 'Gate 8 F3 accepted current-content offline test projection',
        idempotencyKey: `${stem}:idempotency`,
        requestFingerprint: `${stem}:fingerprint`,
        publishedAt: FIXED_NOW,
        publishedBy: 'gate9-f1-test-boundary',
      },
      testVersion: {
        id: testVersionId,
        testId: graph.test.id,
        versionNumber,
        sourceDraftRevision: graph.test.revision,
        snapshot: snapshots.test,
        createdAt: FIXED_NOW,
      },
      modelVersion: {
        id: modelVersionId,
        testId: graph.test.id,
        versionNumber,
        sourceDraftRevision: graph.test.revision,
        snapshot: snapshots.model,
        createdAt: FIXED_NOW,
      },
      resultTemplateVersion: {
        id: resultTemplateVersionId,
        testId: graph.test.id,
        versionNumber,
        sourceDraftRevision: graph.test.revision,
        snapshot: snapshots.result,
        createdAt: FIXED_NOW,
      },
    } satisfies PublishedContentDefinition;
  });
}

function currentPublishedService(): PublishedContentService {
  const definitions = currentPublishedDefinitions();
  const persistence = {
    async findPublishedBySlug(slug: string, versionNumber?: number) {
      return definitions.find(
        (definition) =>
          definition.testVersion.snapshot.test.slug === slug &&
          (versionNumber === undefined || definition.publication.versionNumber === versionNumber),
      );
    },
    async findPublishedByBinding(binding: {
      readonly testId: string;
      readonly testVersionId: string;
      readonly modelVersionId: string;
      readonly resultTemplateVersionId: string;
    }) {
      return definitions.find(
        (definition) =>
          definition.publication.testId === binding.testId &&
          definition.testVersion.id === binding.testVersionId &&
          definition.modelVersion.id === binding.modelVersionId &&
          definition.resultTemplateVersion.id === binding.resultTemplateVersionId,
      );
    },
    async listCurrentPublished() {
      return definitions;
    },
  } as unknown as StudioPersistence;
  return new PublishedContentService(persistence);
}

function growthBoundarySpy(): NonNullable<ServerRuntime['growth']> {
  return {
    access: {
      resolve: async () => ({ allowed: true }),
    },
    lifecycle: {
      recordAttempt: async () => undefined,
    },
    profiles: {
      timeline: async (owner: { readonly id: string }) => {
        timelineOwnerIds.push(owner.id);
        return { events: [], nextCursor: null };
      },
      resultEvolution: async () => {
        throw new Error('Owned evolution was not requested by this security test');
      },
    },
  } as unknown as NonNullable<ServerRuntime['growth']>;
}

async function issueServerGuest(clientSubject: string): Promise<string> {
  const response = await issueMiniappGuestSession(
    miniappRequest(MINIAPP_API_PATHS.guestSession, 'POST', {}, undefined, true, clientSubject),
  );
  expect(response.status).toBe(201);
  const body = (await response.json()) as { readonly sessionToken: string };
  expect(body.sessionToken).toMatch(/^[A-Za-z0-9_-]{43,128}$/);
  return body.sessionToken;
}

async function startServerAttempt(
  token: string,
  clientSubject: string,
  testSlug: string,
): Promise<string> {
  const response = await startMiniappAttempt(
    miniappRequest(
      MINIAPP_API_PATHS.attemptStart,
      'POST',
      { testSlug },
      token,
      true,
      clientSubject,
    ),
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as { readonly attempt: { readonly attemptId: string } };
  return body.attempt.attemptId;
}

async function saveServerAnswers(
  token: string,
  clientSubject: string,
  attemptId: string,
  definition: MiniappDefinition,
  alternate: boolean,
): Promise<void> {
  for (const question of definition.questions) {
    const response = answerFor(question, alternate);
    const saved = await saveMiniappAnswer(
      miniappRequest(
        MINIAPP_API_PATHS.attemptAnswer,
        'PUT',
        {
          attemptId,
          questionId: question.id,
          optionId: optionIdFor(question, response),
          response,
        },
        token,
        true,
        clientSubject,
      ),
    );
    expect(saved.status).toBe(200);
  }
}

async function completeServerAttempt(token: string, clientSubject: string, attemptId: string) {
  return completeMiniappAttempt(
    miniappRequest(
      MINIAPP_API_PATHS.attemptComplete,
      'POST',
      { attemptId },
      token,
      true,
      clientSubject,
    ),
  );
}

describe('Gate 9 WeChat Mini Program content and native-shell boundaries', () => {
  it('carries the exact six accepted catalogs and 100 immutable display questions', () => {
    expect(LOCAL_REVIEW_FIXTURES).toHaveLength(6);
    expect(
      Object.fromEntries(
        LOCAL_REVIEW_FIXTURES.map((fixture) => [
          fixture.definition.world.slug,
          fixture.definition.questions.length,
        ]),
      ),
    ).toEqual(expectedWorldCounts);
    expect(
      LOCAL_REVIEW_FIXTURES.reduce(
        (total, fixture) => total + fixture.definition.questions.length,
        0,
      ),
    ).toBe(100);
    expect(
      new Set(
        LOCAL_REVIEW_FIXTURES.flatMap((fixture) =>
          fixture.definition.questions.map((question) => question.id),
        ),
      ).size,
    ).toBe(100);
  });

  it('keeps local review fixtures free of matching data and limits images to registered portraits', () => {
    const source = readFileSync(
      `${ROOT}/apps/wechat-miniapp/src/generated/local-review-fixtures.generated.ts`,
      'utf8',
    );
    expect(source).not.toMatch(/"(?:weights|dimensionWeights|globalVector|localVector)"\s*:/);
    expect(LOCAL_REVIEW_FIXTURES.map((fixture) => fixture.result.portraitAsset)).toEqual([
      '/assets/gate-7/zhuge-liang.webp',
      '/assets/gate-7/jingwei.webp',
      '/assets/gate-7/sun-wukong.webp',
      '/assets/gate-7/hok-131.webp',
      '/assets/gate-7/lin-ce.webp',
      '/assets/gate-7/athena.webp',
    ]);
    const fixtureQuestions = LOCAL_REVIEW_FIXTURES.flatMap<{
      readonly options: readonly { readonly asset: string | null }[];
    }>((fixture) => fixture.definition.questions);
    expect(
      fixtureQuestions
        .flatMap((question) => question.options)
        .every((option) => option.asset === null),
    ).toBe(true);
    expect(source).not.toContain('WEIGHTED_RMS_DISTANCE_V1');
    expect(source).not.toContain('Math.sqrt');
  });

  it('gates all debug logging behind LOCAL_REVIEW plus an explicit YES flag', () => {
    const config = readFileSync(`${ROOT}/apps/wechat-miniapp/config/index.ts`, 'utf8');
    const app = readFileSync(`${ROOT}/apps/wechat-miniapp/src/app.tsx`, 'utf8');
    const packageManifest = readFileSync(`${ROOT}/apps/wechat-miniapp/package.json`, 'utf8');
    expect(config).toContain("miniappEnvironment === 'LOCAL_REVIEW'");
    expect(config).toContain("process.env.ANSWER_MYSTERY_MINIAPP_EXPLICIT_DEBUG === 'YES'");
    expect(app).toContain('if (__ANSWER_MYSTERY_EXPLICIT_DEBUG__)');
    expect(`${config}\n${app}\n${packageManifest}`).not.toMatch(
      /(?:from|require\s*\()\s*['"](?:vconsole|vconsole-pro|eruda)['"]/i,
    );
  });

  it('uses the registered character portrait with loading and failure fallbacks', () => {
    const page = readFileSync(`${ROOT}/apps/wechat-miniapp/src/pages/result/index.tsx`, 'utf8');
    const styles = readFileSync(`${ROOT}/apps/wechat-miniapp/src/app.css`, 'utf8');
    const generator = readFileSync(
      `${ROOT}/scripts/gate-9/generate-miniapp-local-review.mjs`,
      'utf8',
    );
    expect(page).toContain('src={result.portraitAsset}');
    expect(page).toContain("onLoad={() => setPortraitState('ready')}");
    expect(page).toContain("onError={() => setPortraitState('fallback')}");
    expect(page).toContain('<WorldGlyph symbol={world.symbol} accent={world.accent} />');
    expect(styles).toContain('.result-portrait--ready .result-portrait__image');
    expect(styles).toContain('.result-portrait--fallback .result-portrait__fallback');
    expect(generator).toContain('character.portraitAsset');
    expect(generator).toContain('pack.assets.find');
  });

  it('declares only the two accepted native tabs and contains no web-view shell', () => {
    const config = readFileSync(`${ROOT}/apps/wechat-miniapp/src/app.config.ts`, 'utf8');
    const sourceFiles = [
      'src/app.tsx',
      'src/app.config.ts',
      'src/pages/home/index.tsx',
      'src/pages/world/index.tsx',
      'src/pages/test/index.tsx',
      'src/pages/result/index.tsx',
      'src/pages/mine/index.tsx',
    ].map((relative) => readFileSync(`${ROOT}/apps/wechat-miniapp/${relative}`, 'utf8'));
    expect(config.match(/pagePath:/g)).toHaveLength(2);
    expect(config).toContain("text: '首页'");
    expect(config).toContain("text: '我的'");
    expect(sourceFiles.join('\n')).not.toMatch(
      /<web-view|WebView|@tarojs\/components[^\n]*WebView/,
    );
  });

  it('keeps all matching and profile aggregation on the existing backend/shared packages', () => {
    const sources = [
      'src/services/api/local-review.ts',
      'src/services/api/http-client.ts',
      'src/pages/result/index.tsx',
      'src/package-profile/pages/profile/index.tsx',
    ].map((relative) => readFileSync(`${ROOT}/apps/wechat-miniapp/${relative}`, 'utf8'));
    const joined = sources.join('\n');
    expect(joined).not.toContain('WEIGHTED_RMS_DISTANCE_V1');
    expect(joined).not.toMatch(/RMS|euclidean|Math\.sqrt|characterVector|globalVector|localVector/);
    expect(joined).not.toMatch(/aggregateProfile|worldWeight|sourceFingerprint\s*=/);
    expect(joined).toContain('buildResultExperienceProjection');
  });
});

describe('Gate 9 local review product flow', () => {
  it('hydrates a persisted answer when a user returns to an earlier question', () => {
    const source = readFileSync(
      `${ROOT}/apps/wechat-miniapp/src/components/question-input.tsx`,
      'utf8',
    );
    expect(source).toContain('useEffect(() => {');
    expect(source).toContain('optionId: answer.optionId');
    expect(source).toContain('answer.response ? { response: answer.response } : {}');
  });

  it('supports every accepted question type and a complete guest-first result flow', async () => {
    const api = new LocalReviewApiClient(new MemoryStorage());
    const catalog = await api.getCatalog();
    expect(catalog.map((world) => world.questionCount)).toEqual([18, 15, 16, 16, 20, 15]);
    const types = new Set(
      LOCAL_REVIEW_FIXTURES.flatMap((fixture) =>
        fixture.definition.questions.map((question) => question.type),
      ),
    );
    expect(types).toEqual(
      new Set(['single-choice', 'binary', 'image-choice', 'slider', 'ranking', 'allocation']),
    );

    const testSlug = catalog[0]!.testSlug;
    const completed = await completeLocalAttempt(api, testSlug, false);
    expect(completed.status).toBe('completed');
    expect(completed.answers).toHaveLength(18);
    const result = await api.getResult(completed.attemptId);
    expect(result.localReview).toBe(true);
    expect(result.projection.why).toHaveLength(3);
    expect(result.projection.differences).toHaveLength(3);
    expect(result.characterProfile).not.toBeNull();
    expect(await api.getHistory()).toHaveLength(1);
    expect((await api.getTimeline()).events).toHaveLength(1);
    expect(await api.getProfile()).toEqual({ profile: null, authenticated: false });
  });

  it('never presents local fixture output as an answer-derived calculation', async () => {
    const api = new LocalReviewApiClient(new MemoryStorage());
    const testSlug = LOCAL_REVIEW_FIXTURES[0]!.definition.test.slug;
    const first = await completeLocalAttempt(api, testSlug, false);
    const second = await completeLocalAttempt(api, testSlug, true);
    const firstView = await api.getResult(first.attemptId);
    const secondView = await api.getResult(second.attemptId);
    expect(firstView.result).toEqual(secondView.result);
    expect(firstView.result.displaySimilarity).toBe(0);
    expect(secondView.localReview).toBe(true);
    expect((await api.getHistory()).map((item) => item.retake)).toEqual(
      expect.arrayContaining([false, true]),
    );
  });
});

describe('Gate 9 share, profile projection, and network contracts', () => {
  it('builds a native share path without answers, account data, or internal IDs', () => {
    const payload = buildMiniappSharePayload({
      worldSlug: 'three-kingdoms',
      worldName: '三国秘境\n',
      identityName: '诸葛亮',
      oneLineResult: '把远见落实为日常',
    });
    expect(payload.title).toBe('我在三国秘境遇见了诸葛亮：把远见落实为日常｜答案秘境');
    expect(payload.path).toBe('/pages/world/index?slug=three-kingdoms');
    expect(JSON.stringify(payload)).not.toMatch(/answer|attempt|account|owner|session|question/i);
  });

  it('shows only the three largest material retake changes first', () => {
    const changes = [
      ['a', 1, 'SMALL_CHANGE'],
      ['b', -18, 'NOTABLE_CHANGE'],
      ['c', 7, 'SMALL_CHANGE'],
      ['d', 29, 'NOTABLE_CHANGE'],
      ['e', 0, 'NO_MATERIAL_CHANGE'],
    ] as const;
    const evolution = {
      attemptId: 'attempt-current',
      checkpointProfileId: 'profile-current',
      checkpointReason: 'RESULT_COMPLETED',
      firstObservationForTestFamily: false,
      retake: {
        testFamilyId: 'family-a',
        worldId: 'world-a',
        currentAttemptId: 'attempt-current',
        previousAttemptId: 'attempt-before',
        currentCompletedAt: '2026-09-07T00:00:00.000Z',
        previousCompletedAt: '2026-08-07T00:00:00.000Z',
        currentTestVersion: 'v2',
        previousTestVersion: 'v1',
        currentCharacter: { id: 'current', displayName: '现在' },
        previousCharacter: { id: 'before', displayName: '以前' },
        dimensionDeltas: changes.map(([dimensionId, delta, classification]) => ({
          dimensionId,
          scope: 'global' as const,
          before: 50,
          after: 50 + delta,
          delta,
          classification,
        })),
      },
      longTermChange: 'SMALL_CHANGE',
      longTermDimensionChanges: [],
    } satisfies ResultProfileEvolutionResponse;
    expect(selectNotableRetakeChanges(evolution).map((item) => item.dimensionId)).toEqual([
      'd',
      'b',
      'c',
    ]);
  });

  it('enforces explicit environment URLs and exposes only the intended miniapp endpoints', () => {
    expect(normalizeApiBaseUrl('http://127.0.0.1:3000', 'WECHAT_DEV')).toBe(
      'http://127.0.0.1:3000',
    );
    expect(normalizeApiBaseUrl('https://dev.example.com', 'WECHAT_DEV')).toBe(
      'https://dev.example.com',
    );
    expect(() => normalizeApiBaseUrl('http://example.com', 'WECHAT_DEV')).toThrow();
    expect(() => normalizeApiBaseUrl('http://127.0.0.1:3000', 'PRODUCTION_FUTURE')).toThrow();
    expect(() => normalizeApiBaseUrl('https://example.com/path', 'PRODUCTION_FUTURE')).toThrow();
    expect(
      resolveMiniappAssetUrl(
        '/assets/gate-7/zhuge-liang.webp',
        'https://dev.example.com',
        'WECHAT_DEV',
      ),
    ).toBe('https://dev.example.com/assets/gate-7/zhuge-liang.webp');
    expect(
      resolveMiniappAssetUrl(
        'http://assets.example.com/zhuge-liang.webp',
        'https://example.com',
        'PRODUCTION_FUTURE',
      ),
    ).toBeNull();
    expect(MINIAPP_API_PATHS).toMatchObject({
      guestSession: '/api/miniapp/guest/session',
      attemptStart: '/api/miniapp/attempt/start',
      attemptAnswer: '/api/miniapp/attempt/answer',
      attemptComplete: '/api/miniapp/attempt/complete',
      profile: '/api/miniapp/me/profile',
      timeline: '/api/miniapp/me/timeline',
      wechatExchange: '/api/miniapp/identity/wechat/exchange',
    });
  });

  it('forbids canonical network results from falling back to local review copy', () => {
    const client = readFileSync(
      `${ROOT}/apps/wechat-miniapp/src/services/api/http-client.ts`,
      'utf8',
    );
    const canonicalSources = [
      client,
      readFileSync(`${ROOT}/packages/presentation/src/result-experience.ts`, 'utf8'),
      readFileSync(`${ROOT}/apps/wechat-miniapp/src/pages/result/index.tsx`, 'utf8'),
    ].join('\n');
    expect(client).toContain('if (!experience)');
    expect(client).toContain('buildResultExperienceProjection(experience)');
    expect(client).not.toContain('fallbackProjection');
    expect(canonicalSources).not.toMatch(/接入开发后端后|正式联调时|本地审查模式不运行匹配算法/);
  });
});

describe.sequential('Gate 9 server boundary contracts', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('ANSWER_MYSTERY_APP_ORIGIN', ORIGIN);
    vi.stubEnv('ANSWER_MYSTERY_PERSISTENCE_PROVIDER', 'memory');
    resetServerRuntimeForTests();
    timelineOwnerIds = [];
    installServerRuntimeForTests(
      createServerRuntime(undefined, () => FIXED_NOW, {
        published: currentPublishedService(),
        growth: growthBoundarySpy(),
      }),
    );
  });

  it('rejects protected miniapp routes without the dedicated client boundary header', async () => {
    const response = await readMiniappProfile(
      miniappRequest(MINIAPP_API_PATHS.profile, 'GET', undefined, undefined, false),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'miniapp_client_required' });
  });

  it('issues an opaque header token without a browser cookie and keeps WeChat exchange honest', async () => {
    const issued = await issueMiniappGuestSession(
      miniappRequest(MINIAPP_API_PATHS.guestSession, 'POST', {}),
    );
    expect(issued.status).toBe(201);
    expect(issued.headers.get('cache-control')).toContain('no-store');
    expect(issued.headers.get('set-cookie')).toBeNull();
    const body = (await issued.json()) as { readonly sessionToken: string };
    expect(body.sessionToken).toMatch(/^[A-Za-z0-9_-]{43,128}$/);

    const exchanged = await exchangeMiniappWeChatCode(
      miniappRequest(
        MINIAPP_API_PATHS.wechatExchange,
        'POST',
        { code: 'review-code-1234' },
        body.sessionToken,
      ),
    );
    expect(exchanged.status).toBe(200);
    expect(await exchanged.json()).toEqual({ state: 'NOT_CONFIGURED', claimedAttemptCount: 0 });

    const rejected = await exchangeMiniappWeChatCode(
      miniappRequest(
        MINIAPP_API_PATHS.wechatExchange,
        'POST',
        { code: 'review-code-1234', appSecret: 'forbidden' },
        body.sessionToken,
      ),
    );
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toEqual({ error: 'unexpected_body_field' });
  });

  it('runs the current 18-question published lifecycle through catalog and miniapp routes', async () => {
    const catalogResponse = await readPublicCatalog(new Request(`${ORIGIN}/api/public/catalog`));
    expect(catalogResponse.status).toBe(200);
    const catalog = parseCatalogResponse(await catalogResponse.json());
    expect(Object.fromEntries(catalog.map((world) => [world.slug, world.questionCount]))).toEqual(
      expectedWorldCounts,
    );
    const threeKingdoms = catalog.find((world) => world.slug === 'three-kingdoms');
    expect(threeKingdoms).toBeDefined();
    const definitionResponse = await readPublicDefinition(
      new Request(`${ORIGIN}/api/public/tests/${threeKingdoms!.testSlug}`),
      { params: Promise.resolve({ slug: threeKingdoms!.testSlug }) },
    );
    expect(definitionResponse.status).toBe(200);
    const definition = parseDefinitionResponse(await definitionResponse.json());
    expect(definition.questions).toHaveLength(18);

    const sessionToken = await issueServerGuest('current-content-lifecycle');
    const attemptId = await startServerAttempt(
      sessionToken,
      'current-content-lifecycle',
      threeKingdoms!.testSlug,
    );
    await saveServerAnswers(
      sessionToken,
      'current-content-lifecycle',
      attemptId,
      definition,
      false,
    );
    const completed = await completeServerAttempt(
      sessionToken,
      'current-content-lifecycle',
      attemptId,
    );
    expect(completed.status).toBe(200);
    const completedBody = (await completed.json()) as {
      readonly attempt: {
        readonly status: string;
        readonly answers: readonly unknown[];
        readonly result: { readonly characterId: string } | null;
      };
    };
    expect(completedBody.attempt.status).toBe('completed');
    expect(completedBody.attempt.answers).toHaveLength(18);
    expect(completedBody.attempt.result?.characterId).toBeTruthy();

    const result = await readMiniappResult(
      miniappRequest(
        MINIAPP_API_PATHS.result(attemptId),
        'GET',
        undefined,
        sessionToken,
        true,
        'current-content-lifecycle',
      ),
      { params: Promise.resolve({ attemptId }) },
    );
    expect(result.status).toBe(200);
    expect(result.headers.get('set-cookie')).toBeNull();
    const resultBody = await result.json();
    expect(resultBody).toMatchObject({
      attemptId,
      worldSlug: 'three-kingdoms',
      testSlug: threeKingdoms!.testSlug,
      saved: false,
      result: { experience: { selectedPrimaryCharacterId: expect.any(String) } },
    });
    expect(JSON.stringify(resultBody)).not.toMatch(
      /接入开发后端后|正式联调时|本地审查模式不运行匹配算法/,
    );
  });

  it('isolates Guest A and Guest B attempts, results, evolution, and private history', async () => {
    const catalogResponse = await readPublicCatalog(new Request(`${ORIGIN}/api/public/catalog`));
    const catalog = parseCatalogResponse(await catalogResponse.json());
    const threeKingdoms = catalog.find((world) => world.slug === 'three-kingdoms');
    expect(threeKingdoms).toBeDefined();
    const definitionResponse = await readPublicDefinition(
      new Request(`${ORIGIN}/api/public/tests/${threeKingdoms!.testSlug}`),
      { params: Promise.resolve({ slug: threeKingdoms!.testSlug }) },
    );
    const definition = parseDefinitionResponse(await definitionResponse.json());
    const tokenA = await issueServerGuest(GUEST_A_SUBJECT);
    const tokenB = await issueServerGuest(GUEST_B_SUBJECT);
    expect(tokenA).not.toBe(tokenB);

    const authorityA = await resolveMiniappAuthority(
      miniappRequest(MINIAPP_API_PATHS.profile, 'GET', undefined, tokenA, true, GUEST_B_SUBJECT),
    );
    const authorityB = await resolveMiniappAuthority(
      miniappRequest(MINIAPP_API_PATHS.profile, 'GET', undefined, tokenB, true, GUEST_A_SUBJECT),
    );
    expect(authorityA.owner.id).not.toBe(authorityB.owner.id);

    const attemptA = await startServerAttempt(tokenA, GUEST_A_SUBJECT, threeKingdoms!.testSlug);
    const attemptB = await startServerAttempt(tokenB, GUEST_B_SUBJECT, threeKingdoms!.testSlug);
    expect(attemptA).not.toBe(attemptB);
    const firstQuestion = definition.questions[0]!;
    const firstResponse = answerFor(firstQuestion, false);

    for (const [foreignToken, forgedSubject, foreignAttempt] of [
      [tokenA, GUEST_B_SUBJECT, attemptB],
      [tokenB, GUEST_A_SUBJECT, attemptA],
    ] as const) {
      const changed = await saveMiniappAnswer(
        miniappRequest(
          MINIAPP_API_PATHS.attemptAnswer,
          'PUT',
          {
            attemptId: foreignAttempt,
            questionId: firstQuestion.id,
            optionId: optionIdFor(firstQuestion, firstResponse),
            response: firstResponse,
          },
          foreignToken,
          true,
          forgedSubject,
        ),
      );
      expect(changed.status).toBe(404);
      expect(await changed.json()).toEqual({ error: 'attempt_unavailable' });

      const completed = await completeServerAttempt(foreignToken, forgedSubject, foreignAttempt);
      expect(completed.status).toBe(404);
      expect(await completed.json()).toEqual({ error: 'attempt_unavailable' });
    }

    await saveServerAnswers(tokenA, GUEST_A_SUBJECT, attemptA, definition, false);
    await saveServerAnswers(tokenB, GUEST_B_SUBJECT, attemptB, definition, true);
    expect((await completeServerAttempt(tokenA, GUEST_A_SUBJECT, attemptA)).status).toBe(200);
    expect((await completeServerAttempt(tokenB, GUEST_B_SUBJECT, attemptB)).status).toBe(200);

    for (const [foreignToken, forgedSubject, foreignAttempt] of [
      [tokenA, GUEST_B_SUBJECT, attemptB],
      [tokenB, GUEST_A_SUBJECT, attemptA],
    ] as const) {
      const result = await readMiniappResult(
        miniappRequest(
          MINIAPP_API_PATHS.result(foreignAttempt),
          'GET',
          undefined,
          foreignToken,
          true,
          forgedSubject,
        ),
        { params: Promise.resolve({ attemptId: foreignAttempt }) },
      );
      expect(result.status).toBe(404);
      expect(await result.json()).toMatchObject({ error: 'attempt_unavailable' });

      const evolution = await readMiniappEvolution(
        miniappRequest(
          MINIAPP_API_PATHS.evolution(foreignAttempt),
          'GET',
          undefined,
          foreignToken,
          true,
          forgedSubject,
        ),
        { params: Promise.resolve({ attemptId: foreignAttempt }) },
      );
      expect(evolution.status).toBe(404);
      expect(await evolution.json()).toMatchObject({ error: 'attempt_unavailable' });

      const guessed = `${foreignAttempt}-guessed`;
      const guessedResult = await readMiniappResult(
        miniappRequest(
          MINIAPP_API_PATHS.result(guessed),
          'GET',
          undefined,
          foreignToken,
          true,
          forgedSubject,
        ),
        { params: Promise.resolve({ attemptId: guessed }) },
      );
      expect(guessedResult.status).toBe(404);
    }

    expect(
      (
        await readMiniappTimeline(
          miniappRequest(
            `${MINIAPP_API_PATHS.timeline}?limit=50`,
            'GET',
            undefined,
            tokenA,
            true,
            GUEST_B_SUBJECT,
          ),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await readMiniappTimeline(
          miniappRequest(
            `${MINIAPP_API_PATHS.timeline}?limit=50`,
            'GET',
            undefined,
            tokenB,
            true,
            GUEST_A_SUBJECT,
          ),
        )
      ).status,
    ).toBe(200);
    expect(timelineOwnerIds).toEqual([authorityA.owner.id, authorityB.owner.id]);
  });
});
