import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { NextRequest } from 'next/server';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
// Real client route handlers: the exact HTTP boundary used by the browser.
import { PUT as attemptAnswerPUT } from '../../apps/client/app/api/attempt/answer/route';
import { POST as attemptCompletePOST } from '../../apps/client/app/api/attempt/complete/route';
import { GET as attemptCurrentGET } from '../../apps/client/app/api/attempt/current/route';
import { POST as attemptStartPOST } from '../../apps/client/app/api/attempt/start/route';
import { POST as guestSessionPOST } from '../../apps/client/app/api/guest/session/route';
import { GET as catalogGET } from '../../apps/client/app/api/public/catalog/route';
import { GET as publicTestGET } from '../../apps/client/app/api/public/tests/[slug]/route';
import { GUEST_SESSION_COOKIE } from '../../apps/client/app/_server/http';
import { closeServerRuntimeForTests } from '../../apps/client/app/_server/runtime';
import {
  ContentPackService,
  PublishedContentService,
  StudioAuthService,
  StudioAuthoringService,
  StudioPublicationService,
  ThreeKingdomsCanonicalImporter,
  type PublishedRuntimeDefinition,
} from '../../packages/application/src';
import {
  createPostgresCloudIdentityPersistence,
  createPostgresStudioPersistence,
  type PostgresCloudIdentityPersistence,
} from '../../packages/database/src';
import type { StudioActor, StudioPersistence } from '../../packages/domain/src/studio-authoring';
import { contentPackSchema, type ContentPack } from '../../packages/schemas/src';

const ROOT_DATABASE_URL = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const describePostgres = ROOT_DATABASE_URL ? describe : describe.skip;
const MIGRATIONS_FOLDER = resolve(
  fileURLToPath(new URL('../../packages/database/drizzle', import.meta.url)),
);
const PACK_FILES = [
  'shanhai.content-pack.json',
  'journey-west.content-pack.json',
  'jianghu.content-pack.json',
  'afterlight.content-pack.json',
  'greek-myth.content-pack.json',
] as const;
const FIXED_TIME = '2026-08-24T08:00:00.000Z';
const HMAC_SECRET = 'gate5-route-regression-hmac-secret-at-least-32-bytes';
const ORIGIN = 'http://localhost:3000';

function assertSafeRootDatabaseUrl(raw: string): URL {
  const url = new URL(raw);
  if (!['localhost', '127.0.0.1', '::1'].includes(url.hostname)) {
    throw new Error('Gate 5 route regression tests require a loopback database');
  }
  const database = decodeURIComponent(url.pathname.slice(1)).toLowerCase();
  if (!database.includes('answer_mystery') || !database.includes('test')) {
    throw new Error('Gate 5 route regression tests require an answer_mystery test database');
  }
  return url;
}

function databaseUrl(base: URL, database: string): string {
  const next = new URL(base);
  next.pathname = `/${database}`;
  return next.toString();
}

function readPack(fileName: (typeof PACK_FILES)[number]): ContentPack {
  return contentPackSchema.parse(
    JSON.parse(readFileSync(resolve('content-packs/gate-5', fileName), 'utf8')),
  );
}

function routeRequest(
  path: string,
  init: { method?: string; body?: unknown; cookie?: string } = {},
): NextRequest {
  const headers: Record<string, string> = {
    'x-answer-mystery-client-subject': `route-pin-${randomUUID()}`,
  };
  if (init.body !== undefined) {
    headers['content-type'] = 'application/json';
    headers['origin'] = ORIGIN;
  }
  if (init.cookie) headers['cookie'] = init.cookie;
  return new NextRequest(`${ORIGIN}${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
}

interface RouteJsonBody {
  ok?: boolean;
  error?: string;
  definition?: unknown;
  catalog: Array<{ publicationVersion: number; test: { slug: string } }>;
  attempt: {
    attemptId: string;
    testSlug?: string;
    testVersion: string;
    publicationVersion: number;
    result?: unknown;
  };
}

async function jsonOf(response: Response): Promise<{ status: number; body: RouteJsonBody }> {
  const body: RouteJsonBody = await response.json().catch(() => ({}) as RouteJsonBody);
  return { status: response.status, body };
}

function guestCookieFrom(response: Response, fallback?: string): string | undefined {
  const entries = response.headers.getSetCookie();
  const entry = entries.find((header) => header.startsWith(GUEST_SESSION_COOKIE));
  if (!entry) return fallback;
  return entry.split(';')[0]!.trim();
}

async function guestSession(cookie?: string) {
  // The real client sends POST /api/guest/session with an empty JSON body
  // (see apps/client/app/_lib/use-published-guest-attempt.ts), so the request
  // carries the same-origin + application/json headers.
  const response = await guestSessionPOST(
    routeRequest('/api/guest/session', { method: 'POST', body: {}, cookie }),
  );
  const parsed = await jsonOf(response);
  return { ...parsed, cookie: guestCookieFrom(response, cookie) };
}

async function startAttempt(cookie: string, testSlug: string) {
  const response = await attemptStartPOST(
    routeRequest('/api/attempt/start', { method: 'POST', body: { testSlug }, cookie }),
  );
  return jsonOf(response);
}

async function currentAttempt(cookie: string, testSlug: string) {
  const response = await attemptCurrentGET(
    routeRequest(`/api/attempt/current?testSlug=${encodeURIComponent(testSlug)}`, { cookie }),
  );
  return jsonOf(response);
}

async function answerViaRoute(
  cookie: string,
  attemptId: string,
  questionId: string,
  optionId: string,
) {
  const response = await attemptAnswerPUT(
    routeRequest('/api/attempt/answer', {
      method: 'PUT',
      body: { attemptId, questionId, optionId },
      cookie,
    }),
  );
  return jsonOf(response);
}

async function completeViaRoute(cookie: string, attemptId: string) {
  const response = await attemptCompletePOST(
    routeRequest('/api/attempt/complete', { method: 'POST', body: { attemptId }, cookie }),
  );
  return jsonOf(response);
}

async function answerAllViaRoute(
  cookie: string,
  attemptId: string,
  definition: PublishedRuntimeDefinition,
  optionOffset = 0,
) {
  for (const [index, question] of definition.testVersion.snapshot.questions.entries()) {
    const option = question.options[(index + optionOffset) % question.options.length]!;
    const result = await answerViaRoute(cookie, attemptId, question.id, option.id);
    expect(result.status).toBe(200);
  }
}

async function catalogViaRoute(): Promise<
  Array<{ publicationVersion: number; test: { slug: string } }>
> {
  const response = await catalogGET(routeRequest('/api/public/catalog'));
  const parsed = await jsonOf(response);
  expect(parsed.status).toBe(200);
  expect(parsed.body.ok).toBe(true);
  return parsed.body.catalog;
}

async function publicTestViaRoute(testSlug: string, version?: number) {
  const suffix = version === undefined ? '' : `?version=${version}`;
  const response = await publicTestGET(routeRequest(`/api/public/tests/${testSlug}${suffix}`), {
    params: Promise.resolve({ slug: testSlug }),
  } as never);
  const parsed = await jsonOf(response);
  expect(parsed.status).toBe(200);
  return parsed.body.definition as {
    publication: { versionNumber: number };
    testVersion: PublishedRuntimeDefinition['testVersion'];
    modelVersion: PublishedRuntimeDefinition['modelVersion'];
    resultTemplateVersion: PublishedRuntimeDefinition['resultTemplateVersion'];
  };
}

async function attemptOwnerIdentity(sql: Sql, attemptId: string): Promise<string> {
  const rows = await sql<Array<{ anonymous_identity_id: string }>>`
    select anonymous_identity_id from test_attempts where id = ${attemptId}
  `;
  expect(rows).toHaveLength(1);
  return rows[0]!.anonymous_identity_id;
}

async function attemptTuple(
  sql: Sql,
  attemptId: string,
): Promise<{ modelVersion: string; resultTemplateVersion: string }> {
  const rows = await sql<Array<{ model_version: string; result_template_version: string }>>`
    select model_version, result_template_version from test_attempts where id = ${attemptId}
  `;
  expect(rows).toHaveLength(1);
  return {
    modelVersion: rows[0]!.model_version,
    resultTemplateVersion: rows[0]!.result_template_version,
  };
}

describePostgres.sequential(
  'Gate 5 route-level version-pin regression (real client HTTP boundary)',
  () => {
    let admin: Sql;
    let sql: Sql;
    let integrationDatabase: string;
    let integrationUrl: string;
    let studio: StudioPersistence;
    let cloud: PostgresCloudIdentityPersistence;
    let actor: StudioActor;
    let publication: StudioPublicationService;
    let authoring: StudioAuthoringService;
    let published: PublishedContentService;

    beforeAll(async () => {
      const root = assertSafeRootDatabaseUrl(ROOT_DATABASE_URL!);
      integrationDatabase = `answer_mystery_gate5_route_${process.pid}_${Date.now()}`;
      if (!/^[a-z0-9_]+$/.test(integrationDatabase)) throw new Error('Unsafe test database name');
      admin = postgres(databaseUrl(root, 'postgres'), { max: 2 });
      await admin.unsafe(`create database "${integrationDatabase}"`);
      integrationUrl = databaseUrl(root, integrationDatabase);
      sql = postgres(integrationUrl, { max: 24 });
      await migrate(drizzle(sql), { migrationsFolder: MIGRATIONS_FOLDER });

      // Point the real client runtime at this test database.
      Object.assign(process.env, {
        NODE_ENV: 'test',
        ANSWER_MYSTERY_PERSISTENCE_PROVIDER: 'postgres',
        DATABASE_URL: integrationUrl,
        GUEST_SESSION_HMAC_KEYS: `v1:${HMAC_SECRET}`,
        GUEST_SESSION_HMAC_CURRENT_VERSION: 'v1',
        ANSWER_MYSTERY_APP_ORIGIN: ORIGIN,
        ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY: 'gate5-route-rate-limit-key-at-least-32-bytes',
      });
      await closeServerRuntimeForTests();

      studio = createPostgresStudioPersistence({
        databaseUrl: integrationUrl,
        maximumConnections: 16,
        applicationName: 'answer-mystery-gate5-route-studio',
      });
      cloud = createPostgresCloudIdentityPersistence({
        databaseUrl: integrationUrl,
        maximumConnections: 20,
        applicationName: 'answer-mystery-gate5-route-cloud',
      });
    }, 30_000);

    beforeEach(async () => {
      await sql.unsafe(`
        truncate table
          attempt_publication_bindings, studio_content_pack_imports,
          studio_current_publications, studio_audit_logs, studio_publications,
          published_result_template_versions, published_model_versions, published_test_versions,
          studio_canonical_imports, studio_commercial_configs, studio_result_templates,
          studio_local_character_vectors, studio_character_vectors, studio_test_characters,
          studio_characters, studio_option_weights, studio_options, studio_questions,
          studio_test_dimension_weights, studio_local_dimensions, studio_global_dimensions,
          studio_tests, studio_worlds, studio_assets, studio_admin_sessions, studio_admin_users,
          identity_claim_requests, result_snapshots, answers, test_attempts, identity_claims,
          auth_session_credentials, guest_session_credentials, auth_identities, users,
          anonymous_identities
        restart identity cascade
      `);
      actor = (
        await new StudioAuthService({
          persistence: studio,
          environment: 'test',
          mockAdminEnabled: true,
          now: () => new Date(FIXED_TIME),
        }).createDevelopmentSession()
      ).actor;
      await new ThreeKingdomsCanonicalImporter({
        persistence: studio,
        now: () => FIXED_TIME,
      }).import(actor);
      const contentPacks = new ContentPackService({ persistence: studio, now: () => FIXED_TIME });
      for (const fileName of PACK_FILES) await contentPacks.import(actor, readPack(fileName));
      publication = new StudioPublicationService({ persistence: studio, now: () => FIXED_TIME });
      authoring = new StudioAuthoringService({ persistence: studio, now: () => FIXED_TIME });
      published = new PublishedContentService(studio);
      await closeServerRuntimeForTests();
    }, 30_000);

    afterAll(async () => {
      await closeServerRuntimeForTests();
      await cloud?.close();
      await studio?.close();
      await sql?.end({ timeout: 5 });
      if (admin && integrationDatabase) {
        await admin.unsafe(`drop database if exists "${integrationDatabase}" with (force)`);
        await admin.end({ timeout: 5 });
      }
    });

    async function publishTest(testSlug: string, keySuffix = 'v1') {
      const snapshot = await studio.readSnapshot();
      const test = snapshot.tests.find((candidate) => candidate.slug === testSlug)!;
      return publication.publish(actor, {
        testId: test.id,
        expectedRevision: test.revision,
        idempotencyKey: `gate5-route-${testSlug}-${keySuffix}-${randomUUID()}`,
        notes: `Gate 5 route regression ${keySuffix}`,
        status: 'published',
      });
    }

    async function appendHelperTextMarker(testSlug: string, marker: string) {
      const snapshot = await studio.readSnapshot();
      const test = snapshot.tests.find((candidate) => candidate.slug === testSlug)!;
      const question = snapshot.questions.find((candidate) => candidate.testId === test.id)!;
      await authoring.execute(actor, {
        action: 'updateQuestion',
        id: question.id,
        expectedRevision: question.revision,
        value: {
          stableKey: question.stableKey,
          sortOrder: question.sortOrder,
          type: question.type,
          prompt: question.prompt,
          context: question.context,
          helperText: `${question.helperText} ${marker}`.trim(),
          required: question.required,
          questionWeight: question.questionWeight,
        },
      });
    }

    it('route-level V1→V2 pin: active V1 resumes, genuinely new guest binds current V2, both complete on their own tuple', async () => {
      // 1. Publish Three Kingdoms V1.
      await publishTest('three-kingdoms');
      const v1 = (await published.find('three-kingdoms'))!;
      expect(v1.publication.versionNumber).toBe(1);

      // 2. Guest A starts through the real client start route.
      const guestA = await guestSession();
      expect(guestA.status).toBe(201);
      expect(guestA.cookie).toBeDefined();
      const startA = await startAttempt(guestA.cookie!, 'three-kingdoms');
      expect(startA.status).toBe(200);
      expect(startA.body.attempt.testSlug).toBe('three-kingdoms');

      // 3. Assert Guest A attempt binding = V1.
      expect(startA.body.attempt.testVersion).toBe(v1.testVersion.id);
      expect(startA.body.attempt.publicationVersion).toBe(1);
      const identityA = await attemptOwnerIdentity(sql, startA.body.attempt.attemptId);

      // 4. Edit a question so V2 is deliberately distinguishable, then publish V2.
      await appendHelperTextMarker('three-kingdoms', 'ROUTE-V2-MARKER');
      await publishTest('three-kingdoms', 'v2');
      const v2 = (await published.find('three-kingdoms'))!;

      // 5. Assert current pointer = V2.
      expect(v2.publication.versionNumber).toBe(2);
      expect(v2.publication.id).not.toBe(v1.publication.id);
      expect(v2.testVersion.id).not.toBe(v1.testVersion.id);
      expect(v2.modelVersion.id).not.toBe(v1.modelVersion.id);
      expect(v2.resultTemplateVersion.id).not.toBe(v1.resultTemplateVersion.id);

      // 6. Assert public current catalog = V2.
      const catalog = await catalogViaRoute();
      const threeKingdoms = catalog.find((entry) => entry.test.slug === 'three-kingdoms')!;
      expect(threeKingdoms.publicationVersion).toBe(2);

      // 7. Guest A resumes through the same start route (no retake).
      const resumeA = await startAttempt(guestA.cookie!, 'three-kingdoms');
      expect(resumeA.status).toBe(200);

      // 8. Assert the SAME attempt remains pinned to V1.
      expect(resumeA.body.attempt.attemptId).toBe(startA.body.attempt.attemptId);
      expect(resumeA.body.attempt.testVersion).toBe(v1.testVersion.id);
      expect(resumeA.body.attempt.publicationVersion).toBe(1);

      // 9. Create a genuinely new Guest B (fresh cookie, no prior identity).
      const guestB = await guestSession();
      expect(guestB.status).toBe(201);
      expect(guestB.cookie).toBeDefined();
      expect(guestB.cookie).not.toBe(guestA.cookie);

      // 10. Guest B starts through the SAME route used by the real Client.
      const startB = await startAttempt(guestB.cookie!, 'three-kingdoms');
      expect(startB.status).toBe(200);

      // 11. Assert Guest B gets a different/new Attempt.
      expect(startB.body.attempt.attemptId).not.toBe(startA.body.attempt.attemptId);

      // 12. Assert Guest B attempt binding = V2.
      expect(startB.body.attempt.testVersion).toBe(v2.testVersion.id);
      expect(startB.body.attempt.publicationVersion).toBe(2);
      const identityB = await attemptOwnerIdentity(sql, startB.body.attempt.attemptId);
      expect(identityB).not.toBe(identityA);

      // 13. Complete Guest A through the real answer + complete routes.
      await answerAllViaRoute(guestA.cookie!, startA.body.attempt.attemptId, v1);
      const completeA = await completeViaRoute(guestA.cookie!, startA.body.attempt.attemptId);
      expect(completeA.status).toBe(200);
      expect(completeA.body.attempt.testVersion).toBe(v1.testVersion.id);
      expect(completeA.body.attempt.publicationVersion).toBe(1);
      expect(completeA.body.attempt.result).not.toBeNull();
      const tupleA = await attemptTuple(sql, startA.body.attempt.attemptId);
      expect(tupleA.modelVersion).toBe(v1.modelVersion.id);
      expect(tupleA.resultTemplateVersion).toBe(v1.resultTemplateVersion.id);

      // 14. Complete Guest B -> V2 tuple.
      await answerAllViaRoute(guestB.cookie!, startB.body.attempt.attemptId, v2);
      const completeB = await completeViaRoute(guestB.cookie!, startB.body.attempt.attemptId);
      expect(completeB.status).toBe(200);
      expect(completeB.body.attempt.testVersion).toBe(v2.testVersion.id);
      expect(completeB.body.attempt.publicationVersion).toBe(2);
      expect(completeB.body.attempt.result).not.toBeNull();
      const tupleB = await attemptTuple(sql, startB.body.attempt.attemptId);
      expect(tupleB.modelVersion).toBe(v2.modelVersion.id);
      expect(tupleB.resultTemplateVersion).toBe(v2.resultTemplateVersion.id);

      // 15. No mixed tuple is possible: A is entirely V1, B is entirely V2.
      expect(tupleA.modelVersion).not.toBe(v2.modelVersion.id);
      expect(tupleA.resultTemplateVersion).not.toBe(v2.resultTemplateVersion.id);
      expect(tupleB.modelVersion).not.toBe(v1.modelVersion.id);
      expect(tupleB.resultTemplateVersion).not.toBe(v1.resultTemplateVersion.id);

      // 16. Distinguishable V1/V2 content: current definition has the V2 marker,
      //     the historical V1 definition does not. Accidentally resolving the
      //     latest result cannot falsely pass this assertion.
      const current = await publicTestViaRoute('three-kingdoms');
      expect(current.publication.versionNumber).toBe(2);
      expect(
        current.testVersion.snapshot.questions.some((question) =>
          question.helperText.includes('ROUTE-V2-MARKER'),
        ),
      ).toBe(true);
      const historical = await publicTestViaRoute('three-kingdoms', 1);
      expect(historical.publication.versionNumber).toBe(1);
      expect(
        historical.testVersion.snapshot.questions.some((question) =>
          question.helperText.includes('ROUTE-V2-MARKER'),
        ),
      ).toBe(false);

      // 17. Guest A's pinned result is still the V1 result after V2 exists.
      const currentForA = await currentAttempt(guestA.cookie!, 'three-kingdoms');
      expect(currentForA.status).toBe(200);
      expect(currentForA.body.attempt.attemptId).toBe(startA.body.attempt.attemptId);
      expect(currentForA.body.attempt.publicationVersion).toBe(1);
    }, 60_000);

    it('generic across worlds: Shanhai V1 attempt stays pinned while a new guest binds V2', async () => {
      await publishTest('shanhai-spirit');
      const v1 = (await published.find('shanhai-spirit'))!;
      const guestA = await guestSession();
      const startA = await startAttempt(guestA.cookie!, 'shanhai-spirit');
      expect(startA.body.attempt.testVersion).toBe(v1.testVersion.id);

      await appendHelperTextMarker('shanhai-spirit', 'SHANHAI-V2-MARKER');
      await publishTest('shanhai-spirit', 'v2');
      const v2 = (await published.find('shanhai-spirit'))!;
      expect(v2.publication.versionNumber).toBe(2);

      const resumeA = await startAttempt(guestA.cookie!, 'shanhai-spirit');
      expect(resumeA.body.attempt.attemptId).toBe(startA.body.attempt.attemptId);
      expect(resumeA.body.attempt.publicationVersion).toBe(1);

      const guestB = await guestSession();
      const startB = await startAttempt(guestB.cookie!, 'shanhai-spirit');
      expect(startB.body.attempt.attemptId).not.toBe(startA.body.attempt.attemptId);
      expect(startB.body.attempt.publicationVersion).toBe(2);
      expect(startB.body.attempt.testVersion).toBe(v2.testVersion.id);
      const tupleB = await attemptTuple(sql, startB.body.attempt.attemptId);
      expect(tupleB.modelVersion).toBe(v2.modelVersion.id);
    }, 60_000);

    it('offline: pinned V1 attempt may finish, new guest start is rejected, historical V1 readable, republish V2 starts V2', async () => {
      await publishTest('three-kingdoms');
      const v1 = (await published.find('three-kingdoms'))!;
      const guestA = await guestSession();
      const startA = await startAttempt(guestA.cookie!, 'three-kingdoms');
      expect(startA.body.attempt.publicationVersion).toBe(1);

      const snapshot = await studio.readSnapshot();
      const test = snapshot.tests.find((candidate) => candidate.slug === 'three-kingdoms')!;
      await publication.offline(actor, {
        testId: test.id,
        expectedRevision: test.revision,
        reason: 'Gate 5 route offline semantics probe',
      });
      expect(await published.find('three-kingdoms')).toBeUndefined();

      // Existing active V1 attempt may still finish offline.
      await answerAllViaRoute(guestA.cookie!, startA.body.attempt.attemptId, v1);
      const completeA = await completeViaRoute(guestA.cookie!, startA.body.attempt.attemptId);
      expect(completeA.status).toBe(200);
      expect(completeA.body.attempt.publicationVersion).toBe(1);

      // A brand-new guest start after offline is rejected at the HTTP boundary.
      // The client route boundary maps TEST_NOT_AVAILABLE to 409 test_not_available
      // (see apps/client/app/_server/route-support.ts).
      const guestC = await guestSession();
      const rejected = await startAttempt(guestC.cookie!, 'three-kingdoms');
      expect(rejected.status).toBe(409);
      expect(rejected.body.error).toBe('test_not_available');

      // Historical V1 remains readable via the public route with explicit version.
      const historical = await publicTestViaRoute('three-kingdoms', 1);
      expect(historical.publication.versionNumber).toBe(1);

      // Republish V2 -> new guest starts on V2.
      await appendHelperTextMarker('three-kingdoms', 'ROUTE-REPUBLISH-MARKER');
      await publishTest('three-kingdoms', 'republish-v2');
      const v2 = (await published.find('three-kingdoms'))!;
      expect(v2.publication.versionNumber).toBe(2);
      const guestD = await guestSession();
      const startD = await startAttempt(guestD.cookie!, 'three-kingdoms');
      expect(startD.status).toBe(200);
      expect(startD.body.attempt.publicationVersion).toBe(2);
      expect(startD.body.attempt.testVersion).toBe(v2.testVersion.id);
    }, 60_000);
  },
);
