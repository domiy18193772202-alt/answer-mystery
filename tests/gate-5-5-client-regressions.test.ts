import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentAttemptOrNone } from '../apps/client/app/_lib/use-published-guest-attempt';
import { runtimeWorldFromCatalog } from '../apps/client/app/_lib/published-client';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Gate 5.5 first-visit client bootstrap', () => {
  it('treats only the explicit empty guest-session 401 as no attempt', async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ error: 'guest_session_unavailable' }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(currentAttemptOrNone('shanhai-spirit')).resolves.toBeNull();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/attempt/current?testSlug=shanhai-spirit',
      expect.objectContaining({ cache: 'no-store', credentials: 'same-origin' }),
    );
  });

  it('does not swallow another 401 authentication failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: 'auth_contract_changed' }), {
            status: 401,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );

    await expect(currentAttemptOrNone('shanhai-spirit')).rejects.toMatchObject({
      code: 'auth_contract_changed',
      status: 401,
    });
  });

  it('surfaces non-401 failures to the existing load error boundary', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ error: 'server_error' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );

    await expect(currentAttemptOrNone('shanhai-spirit')).rejects.toMatchObject({
      code: 'server_error',
      status: 503,
    });
  });

  it('returns an existing attempt unchanged', async () => {
    const attempt = {
      attemptId: 'attempt-f1-existing',
      testId: 'test-shanhai',
      testVersion: 'test-version-shanhai-v1',
      testSlug: 'shanhai-spirit',
      publicationVersion: 1,
      questionCount: 12,
      status: 'in_progress',
      currentQuestionIndex: 0,
      answers: [],
      result: null,
      saved: false,
      claimedFromGuest: false,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ attempt }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );

    await expect(currentAttemptOrNone('shanhai-spirit')).resolves.toEqual(attempt);
  });

  it('preserves the normal no-attempt response contract', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ attempt: null }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
      ),
    );

    await expect(currentAttemptOrNone('shanhai-spirit')).resolves.toBeNull();
  });
});

describe('Gate 5.5 published world presentation', () => {
  it('never inserts legacy RPG or canonical placeholders while the real catalog loads or fails', () => {
    const catalogSource = readFileSync(
      join(projectRoot, 'apps/client/app/_lib/use-published-catalog.ts'),
      'utf8',
    );
    expect(catalogSource).toContain('useState<readonly RuntimeWorld[]>([])');
    expect(catalogSource).toContain("fetch('/api/public/catalog'");
    expect(catalogSource).not.toMatch(/legacyFallbackWorlds|WORLDS\.rpg|canonicalCatalogEntry/);
    const prototypeSource = readFileSync(
      join(projectRoot, 'apps/client/app/prototype.tsx'),
      'utf8',
    );
    expect(prototypeSource).toContain('if (catalog.worlds.length === 0)');
    expect(prototypeSource).toContain(
      '<CatalogStatus loading={catalog.loading} onRetry={catalog.retry} />',
    );
  });

  it('maps every formal world theme to a real local raster asset without altering catalog facts', () => {
    const themes = [
      ['three-kingdoms', '三国秘境', 'echo-threshold'],
      ['shanhai', '山海经秘境', 'shanhai-ink-jade'],
      ['journey-west', '西游秘境', 'journey-west-saffron-cloud'],
      ['jianghu', '江湖秘境', 'jianghu-night-tea'],
      ['afterlight', '末日秘境', 'afterlight-signal-amber'],
      ['greek-myth', '希腊神话秘境', 'greek-aegean-marble'],
    ];

    const optimizedWorlds = new Set(['shanhai', 'journey-west', 'jianghu', 'afterlight']);

    for (const [slug, name, themeKey] of themes) {
      const world = runtimeWorldFromCatalog({
        publicationId: `publication-${slug}`,
        publicationVersion: 3,
        availability: 'available',
        questionCount: 12,
        world: {
          id: `world-${slug}`,
          slug,
          name,
          shortDescription: `${name}的简短介绍`,
          longDescription: `${name}的完整介绍`,
          themeKey,
          coverAsset: null,
          heroAsset: null,
        },
        test: {
          id: `test-${slug}`,
          worldId: `world-${slug}`,
          slug: `test-${slug}`,
          name: `${name}的正式测试`,
          subtitle: '',
          description: '正式发布内容',
          estimatedMinutes: 6,
          coverAsset: null,
          heroAsset: null,
          locale: 'zh-CN',
        },
      });

      expect(world.title).toBe(name);
      expect(world.path).toBe(`/world/${slug}`);
      expect(world.questionCount).toBe('12 道选择');
      expect(world.duration).toBe('约 6 分钟');
      expect(world.status).toBe('可探索');
      expect(world.available).toBe(true);
      expect(world.image).toMatch(
        optimizedWorlds.has(slug) ? /^\/assets\/.+\.webp$/ : /^\/assets\/.+\.png$/,
      );
      expect(existsSync(join(projectRoot, 'apps/client/public', world.image))).toBe(true);
    }
  });

  it('keeps only optimized WebP runtime files for the four Gate 5.5 worlds', () => {
    const assetRoot = join(projectRoot, 'apps/client/public/assets/gate-5-5');
    for (const slug of ['shanhai', 'journey-west', 'jianghu', 'afterlight']) {
      expect(existsSync(join(assetRoot, `world-${slug}-editorial.webp`))).toBe(true);
      expect(existsSync(join(assetRoot, `world-${slug}-editorial.png`))).toBe(false);
    }
  });
});
