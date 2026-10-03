import { NextRequest } from 'next/server';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMockAuthAdapter, createOpaqueTokenCodec } from '../packages/auth/src';
import { createInMemoryCloudIdentityRepositories } from '../packages/database/src';
import { getServerRuntime, resetServerRuntimeForTests } from '../apps/client/app/_server/runtime';
import { MOCK_AUTH_SESSION_COOKIE } from '../apps/client/app/_server/http';
import { POST as registerLocal } from '../apps/client/app/api/local-account/register/route';
import { POST as loginLocal } from '../apps/client/app/api/local-account/login/route';
import { POST as logoutLocal } from '../apps/client/app/api/local-account/logout/route';
import { GET as identityStatus } from '../apps/client/app/api/identity/status/route';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'a-review-password-2026';

function request(path: string, body?: unknown, cookie?: string) {
  return new NextRequest(`${ORIGIN}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'x-answer-mystery-client-subject': 'gate-8-f1-local-account-client',
      ...(body === undefined ? {} : { origin: ORIGIN, 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function cookieFrom(response: Response): string {
  const header = response.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${MOCK_AUTH_SESSION_COOKIE}=`));
  if (!header) throw new Error('Local account session cookie was not issued');
  expect(header).toMatch(/httponly/i);
  expect(header).toMatch(/samesite=lax/i);
  return header.split(';')[0]!;
}

describe.sequential('Gate 8 F1 local account provider', () => {
  beforeEach(() => {
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('ANSWER_MYSTERY_APP_ORIGIN', ORIGIN);
    vi.stubEnv('ANSWER_MYSTERY_PERSISTENCE_PROVIDER', 'memory');
    resetServerRuntimeForTests();
  });

  it('registers, stores only a salted scrypt verifier, logs out, and logs back into the same User', async () => {
    const registered = await registerLocal(
      request('/api/local-account/register', {
        displayName: '山岚',
        loginName: 'Gate8.Reviewer',
        password: PASSWORD,
      }),
    );
    expect(registered.status).toBe(201);
    const registeredBody = (await registered.json()) as Record<string, unknown>;
    expect(registeredBody).not.toHaveProperty('providerSubject');
    expect(registeredBody).not.toHaveProperty('userId');
    expect(registeredBody.account).toEqual({ displayName: '山岚', loginName: 'gate8.reviewer' });

    const firstCookie = cookieFrom(registered);
    const runtime = getServerRuntime();
    const firstPrincipal = await runtime.mockAuth!.resolve(firstCookie.split('=')[1]);
    expect(firstPrincipal).not.toBeNull();
    const stored = await runtime.repositories.unitOfWork.run((repositories) =>
      repositories.localMockCredentials.findByAuthIdentityId(firstPrincipal!.authIdentityId),
    );
    expect(stored).toMatchObject({
      loginNameNormalized: 'gate8.reviewer',
      passwordHashAlgorithm: 'scrypt-v1',
    });
    expect(stored?.passwordHash).not.toContain(PASSWORD);
    expect(stored?.passwordSalt).not.toContain(PASSWORD);

    const identity = await identityStatus(request('/api/identity/status', undefined, firstCookie));
    expect(await identity.json()).toMatchObject({
      state: 'AUTHENTICATED',
      account: { displayName: '山岚', loginName: 'gate8.reviewer' },
    });

    const loggedOut = await logoutLocal(request('/api/local-account/logout', {}, firstCookie));
    expect(loggedOut.status).toBe(200);
    expect(await runtime.mockAuth!.resolve(firstCookie.split('=')[1])).toBeNull();

    const loggedIn = await loginLocal(
      request('/api/local-account/login', {
        loginName: 'gate8.reviewer',
        password: PASSWORD,
      }),
    );
    expect(loggedIn.status).toBe(200);
    const secondCookie = cookieFrom(loggedIn);
    const secondPrincipal = await runtime.mockAuth!.resolve(secondCookie.split('=')[1]);
    expect(secondPrincipal?.userId).toBe(firstPrincipal?.userId);
    expect(secondPrincipal?.authIdentityId).toBe(firstPrincipal?.authIdentityId);
  });

  it('uses one non-enumerating error for an unknown login and a wrong password', async () => {
    await registerLocal(
      request('/api/local-account/register', {
        displayName: '评审者',
        loginName: 'known-reviewer',
        password: PASSWORD,
      }),
    );
    const missing = await loginLocal(
      request('/api/local-account/login', {
        loginName: 'missing-reviewer',
        password: 'a-different-password',
      }),
    );
    const wrong = await loginLocal(
      request('/api/local-account/login', {
        loginName: 'known-reviewer',
        password: 'a-different-password',
      }),
    );
    expect(missing.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(await missing.json()).toEqual({ error: 'invalid_credentials' });
    expect(await wrong.json()).toEqual({ error: 'invalid_credentials' });
  });

  it('rejects foreign origins, extra JSON fields, and duplicate local login names', async () => {
    const foreign = request('/api/local-account/register', {
      displayName: 'A',
      loginName: 'reviewer-a',
      password: PASSWORD,
    });
    foreign.headers.set('origin', 'https://foreign.example');
    expect((await registerLocal(foreign)).status).toBe(403);

    const extra = await registerLocal(
      request('/api/local-account/register', {
        displayName: 'A',
        loginName: 'reviewer-a',
        password: PASSWORD,
        providerSubject: 'must-not-be-accepted',
      }),
    );
    expect(extra.status).toBe(400);

    expect(
      (
        await registerLocal(
          request('/api/local-account/register', {
            displayName: 'A',
            loginName: 'reviewer-a',
            password: PASSWORD,
          }),
        )
      ).status,
    ).toBe(201);
    const duplicate = await registerLocal(
      request('/api/local-account/register', {
        displayName: 'B',
        loginName: 'REVIEWER-A',
        password: PASSWORD,
      }),
    );
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toEqual({ error: 'login_name_unavailable' });
  });

  it('cannot construct the mock provider in production', () => {
    const repositories = createInMemoryCloudIdentityRepositories();
    expect(() =>
      createMockAuthAdapter({
        environment: 'production',
        unitOfWork: repositories.unitOfWork,
        tokenCodec: createOpaqueTokenCodec({
          keys: [{ version: 'v1', secret: 'x'.repeat(32) }],
          activeKeyVersion: 'v1',
        }),
        now: () => new Date().toISOString(),
        sessionExpiresAt: () => new Date(Date.now() + 60_000).toISOString(),
        nextId: (kind) => `${kind}-production-forbidden`,
      }),
    ).toThrow(/unavailable in production/i);
  });
});

describe('Gate 8 F1 product information architecture', () => {
  const source = (path: string) => readFileSync(resolve(path), 'utf8');

  it('keeps the seven Gate14B Studio V2 primary domains and secondary publication path', () => {
    const shell = source('apps/studio/app/_components/studio-navigation.ts');
    const primary = shell.split('export const studioNavigation = [')[1]!.split('] as const;')[0]!;
    expect([...primary.matchAll(/label: '([^']+)'/g)].map((match) => match[1])).toEqual([
      '首页',
      '用户中心',
      '内容运营',
      '交易中心',
      '营销中心',
      '数据中心',
      '系统管理',
    ]);
    expect(shell).toContain("href: '/publications'");
    expect(primary).not.toContain("href: '/support'");
    for (const engineeringLabel of [
      'Content Pack',
      '题库',
      '维度',
      '角色模型',
      '模型模拟器',
      '发布验证',
      '审计日志',
    ]) {
      expect(primary).not.toContain(`label: '${engineeringLabel}'`);
    }
  });

  it('provides the seven-step content workflow, user routes and centralized product language', () => {
    const productViews = source('apps/studio/app/_components/studio-product-views.tsx');
    const routing = source('apps/studio/app/_components/studio-application.tsx');
    const language = source('apps/studio/app/_components/product-language.ts');
    expect(productViews).toContain("{ id: 'basics', label: '基本信息' }");
    expect(productViews).toContain("{ id: 'questions', label: '题目' }");
    expect(productViews).toContain("{ id: 'characters', label: '人物' }");
    expect(productViews).toContain("{ id: 'mapping', label: '结果映射' }");
    expect(productViews).toContain("{ id: 'assets', label: '素材' }");
    expect(productViews).toContain("{ id: 'preview', label: '预览' }");
    expect(productViews).toContain("{ id: 'publish', label: '发布准备' }");
    expect(routing).toContain("pathname === '/users'");
    expect(routing).toContain("parts[0] === 'users'");
    expect(language).toContain("identityClaim: '游客记录归档到账户'");
    expect(language).toContain("offer: '活动方案'");
    expect(language).toContain("resultSnapshot: '历史结果'");
  });

  it('labels the current launch worlds in natural Chinese instead of internal set language', () => {
    const home = source('apps/client/app/_components/home/home-screen.tsx');
    const worlds = source('apps/client/app/_components/world/world-screens.tsx');
    const commerce = source('apps/client/app/_components/growth/commerce-screen.tsx');

    expect(home).toContain('<Eyebrow>当前开放</Eyebrow>');
    expect(home).not.toContain('FOUNDATION SET');
    expect(home).toContain('更多秘境也会持续开放');
    expect(worlds).toContain('更多秘境会持续加入');
    expect(home).not.toContain('六个世界使用同一套清晰入口');
    expect(worlds).not.toContain('六个世界已经开放');
    expect(commerce).not.toContain('现有六个世界继续免费探索');
  });

  it('keeps machine and migration language out of the reviewed Client and Studio surfaces', () => {
    const intro = source('apps/client/app/_components/test/test-screens.tsx');
    const application = source('apps/studio/app/_components/studio-application.tsx');
    const shell = source('apps/studio/app/_components/studio-shell.tsx');
    const operations = source('apps/studio/app/_components/studio-operations-view.tsx');
    const productViews = source('apps/studio/app/_components/studio-product-views.tsx');

    expect(intro).toContain('秘境入口 / 02');
    expect(intro).not.toContain('THRESHOLD / 02');
    expect(application).toContain('答案秘境 / 运营后台');
    expect(source('apps/studio/app/_components/product-language.ts')).toContain("owner: '负责人'");
    expect(shell).not.toContain('{data?.actor.displayName} / {data?.actor.role}');
    expect(operations).toContain('本地测试能量');
    expect(operations).toContain('仅用于本地功能验证');
    expect(operations).toContain('这些能量不可提现');
    expect(operations).not.toContain('旧模型');
    expect(productViews).toContain('当前版本：');
    expect(productViews).toContain('本地审核不会直接发布到正式环境');
    expect(productViews).not.toContain('当前线上版本');
    expect(productViews).not.toContain('不可变版本和事务');
  });

  it('makes local Studio data and request recovery human readable', () => {
    const application = source('apps/studio/app/_components/studio-application.tsx');
    const users = source('apps/studio/app/_components/studio-user-views.tsx');
    const live = source('apps/studio/app/_components/studio-live-context.tsx');
    const shell = source('apps/studio/app/_components/studio-shell.tsx');

    expect(application).toContain('统一用户工作台');
    expect(users).toContain('在同一工作台查看账户、测评结果、会员权益、积分与订单');
    expect(users).not.toContain('登录凭据');
    expect(users).toContain('当前筛选范围内没有注册账户');
    expect(live).toContain("action = 'GET /api/studio/state'");
    expect(live).toContain("code: 'NETWORK_ERROR'");
    expect(live).not.toContain('details = value.details');
    expect(live).not.toContain('开发管理员会话');
    expect(shell).not.toContain('本地诊断：');
    expect(shell).toContain('请重新加载');
    expect(shell).toContain('重新加载');
  });
});
