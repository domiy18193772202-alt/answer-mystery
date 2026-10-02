import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadServerRuntimeConfig } from '../apps/client/app/_server/config';
import {
  createServerRuntime,
  installServerRuntimeForTests,
  resetServerRuntimeForTests,
  type ServerRuntime,
} from '../apps/client/app/_server/runtime';
import { TestWeChatIdentityProvider } from '../apps/client/app/_server/wechat-identity';
import { POST as deleteAccount } from '../apps/client/app/api/miniapp/account/delete/route';
import { POST as unlinkWeChat } from '../apps/client/app/api/miniapp/account/wechat-unlink/route';
import { resolveMiniappAuthority } from '../apps/client/app/api/miniapp/_server';
import { LocalReviewApiClient } from '../apps/wechat-miniapp/src/services/api/local-review';
import {
  InMemoryRateLimitStore,
  TestRateLimitStore,
  createApplicationRateLimiter,
} from '../packages/application/src/rate-limit';
import { FORMAL_THREE_KINGDOMS_CONTENT } from '../packages/application/src/three-kingdoms';
import {
  migrationPlan,
  requireProductionMigrationUrl,
} from '../packages/database/scripts/migration-support.mjs';
import { inspectCommercialAssetWorkflow } from '../scripts/gate-11/commercial-asset-workflow.mjs';

const ORIGIN = 'http://localhost:3000';
const FIXED_NOW = '2026-09-09T10:00:00.000Z';
const temporaryDirectories: string[] = [];

function localConfig(instanceCount = 1) {
  return loadServerRuntimeConfig({
    NODE_ENV: 'test',
    ANSWER_MYSTERY_ENV: 'WECHAT_DEV',
    ANSWER_MYSTERY_APP_ORIGIN: ORIGIN,
    ANSWER_MYSTERY_API_ORIGIN: ORIGIN,
    ANSWER_MYSTERY_ASSET_BASE_URL: ORIGIN,
    ANSWER_MYSTERY_INSTANCE_COUNT: String(instanceCount),
    LOG_LEVEL: 'error',
  });
}

function provider() {
  return new TestWeChatIdentityProvider(async (code) => ({
    openId: code.startsWith('user-b') ? 'gate11-openid-b' : 'gate11-openid-a',
    unionId: null,
  }));
}

function accountRequest(pathname: string, token: string, body: unknown) {
  return new NextRequest(`${ORIGIN}${pathname}`, {
    method: 'POST',
    headers: {
      authorization: `WeChat ${token}`,
      'content-type': 'application/json',
      'x-answer-mystery-miniapp': 'wechat-miniapp-v1',
      'x-answer-mystery-client-subject': 'gate11-account-lifecycle-client',
    },
    body: JSON.stringify(body),
  });
}

async function createGuestResult(runtime: ServerRuntime) {
  const guest = await runtime.guestSessions.issue();
  const principal = {
    kind: 'anonymous' as const,
    anonymousIdentityId: guest.anonymousIdentity.id,
  };
  const attempt = await runtime.attempts.startAttempt({ principal });
  for (const [index, question] of FORMAL_THREE_KINGDOMS_CONTENT.test.questions.entries()) {
    const option = question.options[index % question.options.length]!;
    await runtime.attempts.saveAnswer({
      principal,
      attemptId: attempt.id,
      questionId: question.questionId,
      optionId: option.optionId,
    });
  }
  await runtime.attempts.completeAttempt({ principal, attemptId: attempt.id });
  return { guest, attemptId: attempt.id };
}

async function claimResult(runtime: ServerRuntime, code: string) {
  const result = await createGuestResult(runtime);
  const authentication = await runtime.wechatIdentity.authenticate(code);
  await runtime.claims.claimGuestHistory({
    principal: authentication.principal,
    rawGuestToken: result.guest.rawToken,
    idempotencyKey: `claim-${code}-0001`,
  });
  return { ...result, authentication };
}

afterEach(() => {
  vi.unstubAllEnvs();
  resetServerRuntimeForTests();
  while (temporaryDirectories.length) {
    rmSync(temporaryDirectories.pop()!, { recursive: true, force: true });
  }
});

describe('Gate 11 account lifecycle', () => {
  it('clears only the local-review storage boundary and cannot impersonate formal deletion', async () => {
    const values = new Map<string, unknown>();
    const storage = {
      get<T>(key: string) {
        return values.get(key) as T | undefined;
      },
      set<T>(key: string, value: T) {
        values.set(key, value);
      },
      remove(key: string) {
        values.delete(key);
      },
    };
    const client = new LocalReviewApiClient(storage);
    await client.startAttempt({ testSlug: 'three-kingdoms-rebuild', retake: false });
    await expect(client.getCurrentAttempt('three-kingdoms-rebuild')).resolves.not.toBeNull();

    await client.clearLocalReviewData();

    await expect(client.getCurrentAttempt('three-kingdoms-rebuild')).resolves.toBeNull();
    await expect(client.deleteAccount()).rejects.toMatchObject({
      message: expect.stringContaining('本地审查模式没有正式账号'),
    });
  });

  it('deletes only the session-authorized account, revokes every session, and preserves user B', async () => {
    const runtime = createServerRuntime(localConfig(), () => FIXED_NOW, {
      wechatIdentityProvider: provider(),
    });
    const a = await claimResult(runtime, 'user-a-code-0001');
    const secondSessionA = await runtime.wechatIdentity.authenticate('user-a-code-0002');
    const b = await claimResult(runtime, 'user-b-code-0001');
    const bSnapshotsBefore = JSON.stringify(
      await runtime.repositories.resultSnapshots.findByAttemptIds([b.attemptId]),
    );

    const receipt = await runtime.accountLifecycle.requestDeletion({
      rawSessionToken: a.authentication.rawSessionToken,
      idempotencyKey: 'delete-account-a-0001',
    });
    expect(receipt).toMatchObject({
      state: 'ACCOUNT_DELETED',
      outcome: 'deleted',
      deletedAttemptCount: 1,
      deletedResultSnapshotCount: 1,
      revokedSessionCount: 2,
    });
    expect(
      await runtime.wechatIdentity.resolveSession(a.authentication.rawSessionToken),
    ).toBeNull();
    expect(await runtime.wechatIdentity.resolveSession(secondSessionA.rawSessionToken)).toBeNull();
    expect(
      await runtime.repositories.testAttempts.findByUserOwner(a.authentication.principal.userId),
    ).toHaveLength(0);
    expect(await runtime.repositories.resultSnapshots.findByAttemptIds([a.attemptId])).toHaveLength(
      0,
    );
    expect(await runtime.wechatIdentity.resolveSession(b.authentication.rawSessionToken)).toEqual(
      b.authentication.principal,
    );
    expect(
      JSON.stringify(await runtime.repositories.resultSnapshots.findByAttemptIds([b.attemptId])),
    ).toBe(bSnapshotsBefore);
  });

  it('is retry-safe, rejects stale/foreign authority, and starts a new account after relogin', async () => {
    const runtime = createServerRuntime(localConfig(), () => FIXED_NOW, {
      wechatIdentityProvider: provider(),
    });
    const a = await claimResult(runtime, 'user-a-code-0003');
    const b = await runtime.wechatIdentity.authenticate('user-b-code-0002');
    const first = await runtime.accountLifecycle.requestDeletion({
      rawSessionToken: a.authentication.rawSessionToken,
      idempotencyKey: 'delete-account-a-0002',
    });
    const retry = await runtime.accountLifecycle.requestDeletion({
      rawSessionToken: a.authentication.rawSessionToken,
      idempotencyKey: 'delete-account-a-0002',
    });
    expect(first.outcome).toBe('deleted');
    expect(retry).toMatchObject({ requestId: first.requestId, outcome: 'already_deleted' });
    await expect(
      runtime.accountLifecycle.requestDeletion({
        rawSessionToken: a.authentication.rawSessionToken,
        idempotencyKey: 'delete-account-a-new-key',
      }),
    ).rejects.toMatchObject({ code: 'AUTH_REQUIRED' });
    await expect(
      runtime.accountLifecycle.requestWeChatUnlink({
        rawSessionToken: b.rawSessionToken,
        idempotencyKey: 'unlink-account-b-0001',
      }),
    ).rejects.toMatchObject({ code: 'UNLINK_REQUIRES_ACCOUNT_DELETION' });
    expect(await runtime.wechatIdentity.resolveSession(b.rawSessionToken)).toEqual(b.principal);

    const relogin = await runtime.wechatIdentity.authenticate('user-a-code-0004');
    expect(relogin.principal.userId).not.toBe(a.authentication.principal.userId);
    expect(
      await runtime.repositories.testAttempts.findByUserOwner(relogin.principal.userId),
    ).toHaveLength(0);
  });

  it('rejects guessed client user IDs and returns only the original deletion receipt on retry', async () => {
    const runtime = createServerRuntime(localConfig(), () => FIXED_NOW, {
      wechatIdentityProvider: provider(),
    });
    const a = await runtime.wechatIdentity.authenticate('user-a-code-0005');
    const b = await runtime.wechatIdentity.authenticate('user-b-code-0003');
    installServerRuntimeForTests(runtime);

    const guessed = await deleteAccount(
      accountRequest('/api/miniapp/account/delete', a.rawSessionToken, {
        idempotencyKey: 'delete-account-http-0001',
        userId: b.principal.userId,
      }),
    );
    expect(guessed.status).toBe(400);
    expect(await guessed.json()).toEqual({ error: 'unexpected_body_field' });

    const unlink = await unlinkWeChat(
      accountRequest('/api/miniapp/account/wechat-unlink', a.rawSessionToken, {
        idempotencyKey: 'unlink-account-http-0001',
      }),
    );
    expect(unlink.status).toBe(409);
    expect(await unlink.json()).toEqual({
      error: 'wechat_unlink_requires_account_deletion',
      retryable: false,
    });

    const first = await deleteAccount(
      accountRequest('/api/miniapp/account/delete', a.rawSessionToken, {
        idempotencyKey: 'delete-account-http-0001',
      }),
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ state: 'ACCOUNT_DELETED', outcome: 'deleted' });
    const retry = await deleteAccount(
      accountRequest('/api/miniapp/account/delete', a.rawSessionToken, {
        idempotencyKey: 'delete-account-http-0001',
      }),
    );
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({
      state: 'ACCOUNT_DELETED',
      outcome: 'already_deleted',
    });
    await expect(
      resolveMiniappAuthority(accountRequest('/api/miniapp/me/timeline', a.rawSessionToken, {})),
    ).rejects.toMatchObject({ status: 401 });
    expect(await runtime.wechatIdentity.resolveSession(b.rawSessionToken)).toEqual(b.principal);
  });

  it('rejects an oversized deletion payload before account authority is used', async () => {
    const runtime = createServerRuntime(localConfig(), () => FIXED_NOW, {
      wechatIdentityProvider: provider(),
    });
    const a = await runtime.wechatIdentity.authenticate('user-a-code-oversized');
    installServerRuntimeForTests(runtime);

    const response = await deleteAccount(
      accountRequest('/api/miniapp/account/delete', a.rawSessionToken, {
        idempotencyKey: `delete-${'x'.repeat(600)}`,
      }),
    );

    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'request_too_large' });
    expect(await runtime.wechatIdentity.resolveSession(a.rawSessionToken)).toEqual(a.principal);
  });
});

describe('Gate 11 rate limits and startup guard', () => {
  it('keeps operation buckets separate and fails closed when its store is unavailable', async () => {
    const store = new TestRateLimitStore();
    const limiter = createApplicationRateLimiter({
      store,
      limits: { account_delete: 1, identity_unlink: 1 },
    });
    await limiter.consume('account_delete', 'subject-a');
    await limiter.consume('identity_unlink', 'subject-a');
    expect(() => limiter.consume('account_delete', 'subject-a')).toThrowError(
      expect.objectContaining({ code: 'RATE_LIMITED' }),
    );
    store.setAvailable(false);
    expect(() => limiter.consume('identity_unlink', 'subject-b')).toThrowError(
      expect.objectContaining({ code: 'RATE_LIMIT_STORE_UNAVAILABLE' }),
    );
    expect(await limiter.readiness()).toMatchObject({ ready: false, kind: 'test' });
  });

  it('requires an actually shared store whenever more than one instance is configured', async () => {
    const local = createServerRuntime(localConfig(2), () => FIXED_NOW, {
      wechatIdentityProvider: provider(),
      rateLimitStore: new InMemoryRateLimitStore(),
    });
    expect((await local.readiness()).checks.multiInstanceRateLimit).toMatchObject({
      required: true,
      ready: false,
    });
    await local.close();

    const shared = createServerRuntime(localConfig(2), () => FIXED_NOW, {
      wechatIdentityProvider: provider(),
      rateLimitStore: new TestRateLimitStore({ shared: true }),
    });
    expect((await shared.readiness()).checks.multiInstanceRateLimit).toMatchObject({
      required: true,
      ready: true,
    });
    await shared.close();
  });

  it('refuses production startup when a required production dependency is absent', async () => {
    const unsafe = {
      ...localConfig(),
      environment: 'production' as const,
      answerMysteryEnvironment: 'PRODUCTION' as const,
      mockAuthTokenKey: null,
    };
    const runtime = createServerRuntime(unsafe, () => FIXED_NOW, {
      wechatIdentityProvider: provider(),
      rateLimitStore: new TestRateLimitStore({ shared: true }),
    });
    await expect(runtime.assertProductionStartupReady()).rejects.toThrow(
      'PRODUCTION_STARTUP_READINESS_FAILED',
    );
    await runtime.close();
  });
});

describe('Gate 11 migration and commercial asset contracts', () => {
  it('pins the ordered migration plan and keeps production execution explicitly guarded', () => {
    const plan = migrationPlan();
    expect(plan.entries[13]).toMatchObject({
      index: 13,
      tag: '0013_gate_12_production_release_candidate',
      timestamp: 1788998400000,
    });
    expect(() => requireProductionMigrationUrl({})).toThrow(/PRODUCTION/);
    expect(() =>
      requireProductionMigrationUrl({
        ANSWER_MYSTERY_ENV: 'PRODUCTION',
        ANSWER_MYSTERY_DATABASE_HOSTING: 'MANAGED_REMOTE',
        ANSWER_MYSTERY_PRODUCTION_MIGRATION_CONFIRM: 'APPLY_ORDERED_MIGRATIONS',
        DATABASE_URL: 'postgresql://test:test@127.0.0.1/test?sslmode=verify-full',
      }),
    ).toThrow(/loopback/);
  });

  it('invalidates an approval when source bytes change and excludes a revoked asset', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'answer-mystery-gate11-assets-'));
    temporaryDirectories.push(root);
    const config = path.join(root, 'apps', 'wechat-miniapp', 'config');
    const webConfig = path.join(root, 'apps', 'client', 'config');
    const sourceFolder = path.join(root, 'apps', 'wechat-miniapp', 'src', 'review-assets');
    mkdirSync(config, { recursive: true });
    mkdirSync(webConfig, { recursive: true });
    mkdirSync(sourceFolder, { recursive: true });
    const sourcePath = path.join(sourceFolder, 'candidate.webp');
    writeFileSync(sourcePath, 'approved-bytes', 'utf8');
    const hash = `sha256:${createHash('sha256').update(readFileSync(sourcePath)).digest('hex')}`;
    const record = {
      id: 'asset-approval-001',
      source: 'internal-art-review-001',
      sourcePath: 'apps/wechat-miniapp/src/review-assets/candidate.webp',
      owner: 'owner-record-001',
      licenseProofReference: 'license-record-001',
      sourceReference: '/assets/characters/candidate.webp',
      reviewStatus: 'approved',
      commercialUseApproved: true,
      approvedAt: '2026-09-09T10:00:00.000Z',
      approvedByReference: 'review-record-001',
      contentHash: hash,
      remoteUrl: 'https://assets.example.cn/characters/candidate.webp',
    };
    writeFileSync(
      path.join(config, 'commercial-asset-approvals.json'),
      JSON.stringify({ schemaVersion: 1, assets: [record] }),
    );
    writeFileSync(path.join(config, 'production-assets.json'), '[]\n');
    const first = inspectCommercialAssetWorkflow(root);
    for (const manifestPath of first.productionManifestPaths) {
      writeFileSync(manifestPath, first.expectedManifest);
    }
    expect(inspectCommercialAssetWorkflow(root).status).toMatchObject({
      ready: true,
      approvedProductionAssetCount: 1,
    });

    writeFileSync(sourcePath, 'changed-bytes', 'utf8');
    const stale = inspectCommercialAssetWorkflow(root).status;
    expect(stale.approvedProductionAssetCount).toBe(0);
    expect(stale.issues.map((entry) => entry.code)).toContain('SOURCE_HASH_CHANGED');

    writeFileSync(sourcePath, 'approved-bytes', 'utf8');
    writeFileSync(
      path.join(config, 'commercial-asset-approvals.json'),
      JSON.stringify({ schemaVersion: 1, assets: [{ ...record, reviewStatus: 'revoked' }] }),
    );
    writeFileSync(path.join(config, 'production-assets.json'), '[]\n');
    writeFileSync(path.join(webConfig, 'production-assets.json'), '[]\n');
    expect(inspectCommercialAssetWorkflow(root).status).toMatchObject({
      ready: true,
      approvedProductionAssetCount: 0,
      revokedAssetCount: 1,
    });
  });
});
