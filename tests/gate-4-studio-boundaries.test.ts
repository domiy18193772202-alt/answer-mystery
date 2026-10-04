import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { StudioAuthService } from '../packages/application/src/studio-auth-service';
import { publicationRequestFingerprint } from '../packages/application/src/studio-publication-service';
import {
  sanitizeAuditText,
  sanitizeAuditValue,
  type StudioPersistence,
  type StudioRole,
} from '../packages/domain/src/studio-authoring';
import { studioCommandSchema } from '../packages/schemas/src/studio-authoring';
import { isApplicationJsonContentType } from '../apps/studio/app/_server/content-type';

const ROOT = new URL('../', import.meta.url);

function source(path: string): string {
  return readFileSync(new URL(path, ROOT), 'utf8');
}

describe('Gate 4 Studio trust boundaries', () => {
  it('fails closed in production before any mock administrator persistence call', async () => {
    const auth = new StudioAuthService({
      persistence: {} as StudioPersistence,
      environment: 'production',
      mockAdminEnabled: true,
    });
    await expect(auth.createDevelopmentSession()).rejects.toMatchObject({
      code: 'AUTH_REQUIRED',
    });
  });

  it('accepts only bounded seeded simulation inputs and rejects client authority fields', () => {
    expect(
      studioCommandSchema.parse({
        action: 'simulate',
        testId: 'three-kingdoms-who-are-you',
        sampleCount: 10_000,
        seed: 0xffff_ffff,
        strategy: 'structured_profiles',
      }),
    ).toMatchObject({ sampleCount: 10_000, seed: 0xffff_ffff });
    expect(() =>
      studioCommandSchema.parse({
        action: 'simulate',
        testId: 'three-kingdoms-who-are-you',
        sampleCount: 50_000,
        seed: 42,
        strategy: 'structured_profiles',
      }),
    ).toThrow();
    expect(() =>
      studioCommandSchema.parse({
        action: 'publishTest',
        testId: 'three-kingdoms-who-are-you',
        expectedRevision: 1,
        idempotencyKey: 'unit-test-publish',
        notes: 'strict schema',
        status: 'published',
        role: 'owner',
        versionNumber: 999,
      }),
    ).toThrow();
  });

  it('keeps test lifecycle and world relocation outside ordinary edit commands', () => {
    const editableTest = {
      slug: 'second-world-test',
      name: 'Second world test',
      subtitle: '',
      description: '',
      testType: 'side' as const,
      estimatedMinutes: 3,
      coverAsset: null,
      heroAsset: null,
      locale: 'zh-CN',
      algorithmVersion: 'answer-mystery-weighted-rms-v1' as const,
    };
    expect(
      studioCommandSchema.parse({
        action: 'createTest',
        value: { worldId: 'world:second', ...editableTest },
      }),
    ).toMatchObject({ action: 'createTest' });
    expect(() =>
      studioCommandSchema.parse({
        action: 'createTest',
        value: { worldId: 'world:second', ...editableTest, status: 'published' },
      }),
    ).toThrow();
    expect(() =>
      studioCommandSchema.parse({
        action: 'updateTest',
        id: 'test:second',
        expectedRevision: 1,
        value: { ...editableTest, status: 'offline' },
      }),
    ).toThrow();
    expect(() =>
      studioCommandSchema.parse({
        action: 'updateTest',
        id: 'test:second',
        expectedRevision: 1,
        value: { worldId: 'world:other', ...editableTest },
      }),
    ).toThrow();
    expect(() =>
      studioCommandSchema.parse({
        action: 'updateCharacter',
        id: 'character:second',
        expectedRevision: 1,
        value: {
          worldId: 'world:other',
          stableKey: 'second-character',
          name: 'Second character',
          shortTitle: '',
          summary: '',
          keywords: [],
          freeExplanation: '',
          portraitAsset: null,
          shareAsset: null,
          status: 'draft',
        },
      }),
    ).toThrow();
    expect(() =>
      studioCommandSchema.parse({ action: 'setCurrentPublication', testId: 'test:second' }),
    ).toThrow();
  });

  it.each(['owner', 'admin'] satisfies StudioRole[])(
    'allows %s to publish while an editor remains edit-only',
    async (role) => {
      const auth = new StudioAuthService({
        persistence: {
          findAdminSessionByTokenHash: async () => ({
            id: 'session',
            adminUserId: 'admin',
            tokenHash: 'stored-sha256',
            createdAt: '2026-08-24T00:00:00.000Z',
            expiresAt: '2026-08-25T00:00:00.000Z',
            revokedAt: null,
          }),
          findAdminById: async () => ({
            id: 'admin',
            displayName: 'Gate 4 operator',
            role,
            status: 'active',
            createdAt: '2026-08-24T00:00:00.000Z',
            updatedAt: '2026-08-24T00:00:00.000Z',
          }),
        } as unknown as StudioPersistence,
        environment: 'test',
        mockAdminEnabled: true,
        now: () => new Date('2026-08-24T12:00:00.000Z'),
      });
      const actor = await auth.authenticate('opaque-token');
      expect(() => auth.require(actor, 'PUBLISH_CONTENT')).not.toThrow();
    },
  );

  it('denies editor publication permission', async () => {
    const auth = new StudioAuthService({
      persistence: {
        findAdminSessionByTokenHash: async () => ({
          id: 'session',
          adminUserId: 'editor',
          tokenHash: 'stored-sha256',
          createdAt: '2026-08-24T00:00:00.000Z',
          expiresAt: '2026-08-25T00:00:00.000Z',
          revokedAt: null,
        }),
        findAdminById: async () => ({
          id: 'editor',
          displayName: 'Editor',
          role: 'editor',
          status: 'active',
          createdAt: '2026-08-24T00:00:00.000Z',
          updatedAt: '2026-08-24T00:00:00.000Z',
        }),
      } as unknown as StudioPersistence,
      environment: 'test',
      mockAdminEnabled: true,
      now: () => new Date('2026-08-24T12:00:00.000Z'),
    });
    const editor = await auth.authenticate('opaque-token');
    expect(() => auth.require(editor, 'EDIT_CONTENT')).not.toThrow();
    expect(() => auth.require(editor, 'PUBLISH_CONTENT')).toThrowError(
      expect.objectContaining({ code: 'PERMISSION_DENIED' }),
    );
  });

  it('binds idempotency to semantic publication inputs but excludes failure injection', () => {
    const input = {
      testId: 'test:three-kingdoms',
      expectedRevision: 7,
      idempotencyKey: 'network-key',
      notes: 'publish notes',
      status: 'published' as const,
      failureCheckpoint: 'beforePublication' as const,
    };
    const retriedAtAnotherCheckpoint = {
      ...input,
      failureCheckpoint: 'afterTestVersion' as const,
    };
    expect(publicationRequestFingerprint(input)).toBe(
      publicationRequestFingerprint(retriedAtAnotherCheckpoint),
    );
    expect(publicationRequestFingerprint(input)).not.toBe(
      publicationRequestFingerprint({ ...input, notes: 'different notes' }),
    );
  });

  it('sanitizes secret fields, embedded credentials, signed URLs, and audit reasons', () => {
    const secrets = ['token-value', 'user-name', 'user-password', 'signed-value', 'cookie-value'];
    const sanitized = JSON.stringify(
      sanitizeAuditValue({
        sessionToken: secrets[0],
        databaseUrl: `postgres://${secrets[1]}:${secrets[2]}@localhost:5432/db`,
        nested: {
          url: `https://${secrets[1]}:${secrets[2]}@example.test/a?access_token=${secrets[0]}&signature=${secrets[3]}`,
          cookie: secrets[4],
        },
      }),
    );
    const reason = sanitizeAuditText(
      `retry Bearer ${secrets[0]} session=${secrets[4]} https://example.test/a?api_key=${secrets[3]}`,
    );
    for (const secret of secrets) {
      expect(sanitized).not.toContain(secret);
      expect(reason).not.toContain(secret);
    }
  });

  it('accepts only application/json media types for strict Studio JSON', () => {
    expect(isApplicationJsonContentType('application/json')).toBe(true);
    expect(isApplicationJsonContentType('Application/JSON; Charset=UTF-8')).toBe(true);
    expect(isApplicationJsonContentType(null)).toBe(false);
    expect(isApplicationJsonContentType('text/plain')).toBe(false);
    expect(isApplicationJsonContentType('application/problem+json')).toBe(false);
  });

  it('keeps Studio mutations behind auth, RBAC, exact-origin, strict JSON, and body limits', () => {
    const route = source('apps/studio/app/api/studio/commands/route.ts');
    const http = source('apps/studio/app/_server/http.ts');
    expect(route).toContain('assertExactOrigin(request)');
    expect(route).toContain('auth.authenticate');
    expect(route).toContain('auth.require');
    expect(route).toContain('parseStrictJson(request, studioCommandSchema)');
    // Gate 5 raises the bounded Studio body limit to 512 KiB so a complete
    // 12Q / 48O / 12C Content Pack fits in one transaction while staying finite.
    expect(http).toContain('512 * 1024');
    expect(http).toContain('isApplicationJsonContentType');
    expect(http).toContain("cache-control', 'private, no-store");
    expect(http).not.toContain('DATABASE_URL');
  });

  it('never exposes Draft through the public Client endpoint or imports SQL into client components', () => {
    const publishedRoute = source('apps/client/app/api/public/tests/[slug]/route.ts');
    expect(publishedRoute).toContain("url.searchParams.has('draft')");
    expect(publishedRoute).toContain('draft_access_denied');
    expect(publishedRoute).toContain("'no-store, max-age=0'");
    expect(publishedRoute).not.toContain('public, max-age=31536000, immutable');
    expect(publishedRoute).toContain('published.find');
    expect(publishedRoute).not.toContain('readSnapshot');
    for (const path of [
      'apps/studio/app/_components/studio-live-context.tsx',
      'apps/studio/app/_components/test-editor-live.tsx',
      'apps/studio/app/_components/character-live-views.tsx',
    ]) {
      const component = source(path);
      expect(component).not.toMatch(/drizzle|postgres-js|DATABASE_URL|dangerouslySetInnerHTML/);
    }
  });
});
