import { readFileSync } from 'node:fs';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';
import { loadServerRuntimeConfig } from '../apps/client/app/_server/config';
import { WEB_AUTH_SESSION_COOKIE } from '../apps/client/app/_server/http';
import {
  closeServerRuntimeForTests,
  createServerRuntime,
  installServerRuntimeForTests,
} from '../apps/client/app/_server/runtime';
import { POST as exportAccount } from '../apps/client/app/api/account/data-export/route';
import { POST as registerAccount } from '../apps/client/app/api/web-account/register/route';
import { migrationPlan } from '../packages/database/scripts/migration-support.mjs';

const ORIGIN = 'http://localhost:3000';
const NOW = '2026-09-20T12:00:00.000Z';

function request(path: string, body: unknown, cookie?: string) {
  return new NextRequest(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: {
      host: 'localhost:3000',
      origin: ORIGIN,
      'content-type': 'application/json',
      'x-answer-mystery-client-subject': 'gate13-f2-client',
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

function cookiePair(response: Response): string {
  const match = new RegExp(`${WEB_AUTH_SESSION_COOKIE}=([^;]+)`).exec(
    response.headers.get('set-cookie') ?? '',
  );
  if (!match) throw new Error('Web auth cookie was not issued');
  return `${WEB_AUTH_SESSION_COOKIE}=${match[1]}`;
}

afterEach(async () => {
  await closeServerRuntimeForTests();
});

describe('Gate 13 F2 lifecycle boundaries', () => {
  it('derives export ownership only from the authenticated session and rejects caller-supplied IDs', async () => {
    const runtime = createServerRuntime(
      loadServerRuntimeConfig({
        NODE_ENV: 'test',
        ANSWER_MYSTERY_ENV: 'TEST',
        ANSWER_MYSTERY_APP_ORIGIN: ORIGIN,
        ANSWER_MYSTERY_API_ORIGIN: ORIGIN,
        ANSWER_MYSTERY_ASSET_BASE_URL: ORIGIN,
        AUTH_PROVIDER: 'disabled',
        ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED: 'false',
        WEB_CREDENTIAL_AUTH_ENABLED: 'true',
        WEB_CREDENTIAL_PEPPER: 'gate13-f2-test-credential-pepper-material',
        LOG_LEVEL: 'error',
      }),
      () => NOW,
    );
    installServerRuntimeForTests(runtime);

    const primaryPassword = 'Gate13-F2-Primary-Pass';
    const primary = await registerAccount(
      request('/api/web-account/register', {
        displayName: 'F2 主账号',
        loginName: 'gate13.f2.primary',
        password: primaryPassword,
        passwordConfirmation: primaryPassword,
      }),
    );
    const primaryBody = (await primary.json()) as { readonly recoveryKey: string };
    const primaryCookie = cookiePair(primary);
    const unrelated = await registerAccount(
      request('/api/web-account/register', {
        displayName: 'F2 隔离账号',
        loginName: 'gate13.f2.other',
        password: 'Gate13-F2-Other-Pass',
        passwordConfirmation: 'Gate13-F2-Other-Pass',
      }),
    );
    expect(unrelated.status).toBe(201);

    const attemptedIdOverride = await exportAccount(
      request('/api/account/data-export', { userId: 'another-user-id' }, primaryCookie),
    );
    expect(attemptedIdOverride.status).toBe(400);

    const exported = await exportAccount(request('/api/account/data-export', {}, primaryCookie));
    expect(exported.status).toBe(200);
    const serialized = await exported.text();
    const document = JSON.parse(serialized) as {
      readonly schemaVersion: number;
      readonly data: {
        readonly webCredentialProfiles: readonly {
          readonly loginName: string;
          readonly displayName: string;
        }[];
      };
    };
    expect(document.schemaVersion).toBe(2);
    expect(document.data.webCredentialProfiles).toEqual([
      { loginName: 'gate13.f2.primary', displayName: 'F2 主账号', createdAt: NOW, updatedAt: NOW },
    ]);
    expect(serialized).not.toContain('gate13.f2.other');
    expect(serialized).not.toContain(primaryPassword);
    expect(serialized).not.toContain(primaryBody.recoveryKey);
    expect(serialized).not.toMatch(/passwordHash|passwordSalt|recoveryHash|recoverySalt|tokenHash/);
  }, 30_000);

  it('locks the migration manifest and distinguishes active deletion from backup retention', () => {
    const plan = migrationPlan();
    expect(plan.entries).toHaveLength(19);
    expect(plan.entries.at(-1)).toMatchObject({
      index: 18,
      tag: '0018_gate14b_studio_operations_v2',
    });
    expect(plan.entries).toContainEqual(
      expect.objectContaining({
        tag: '0015_gate_13_data_lifecycle',
        timestamp: 1789910577185,
      }),
    );
    expect(plan.entries[16]).toMatchObject({
      tag: '0016_gate_13_f3_web_funnel',
      timestamp: 1789953108335,
    });
    expect(plan.entries.at(17)).toMatchObject({
      tag: '0017_gate14a_admin_governance',
      timestamp: 1790899200000,
    });
    expect(plan.required.requiredMigrationTimestamps).toEqual(
      plan.entries.map((entry) => entry.timestamp),
    );

    const policySource = readFileSync(
      'apps/client/app/_components/account/policy-screen.tsx',
      'utf8',
    );
    const accountSource = readFileSync(
      'apps/client/app/_components/account/account-screen.tsx',
      'utf8',
    );
    expect(policySource).toContain('隔离备份的数据不会被即时改写');
    expect(policySource).toContain('不代表所有相关记录到期后立即从数据库物理删除');
    expect(policySource).toContain('相关副本按照实际备份轮换与到期机制处理');
    expect(policySource).not.toContain('待人工法务确认');
    expect(accountSource).toContain('注销后无法恢复');
    expect(accountSource).toContain('你的登录状态也会失效');
    expect(accountSource).toContain('历史备份不会在你点击注销的这一刻全部同步改写');
    expect(accountSource).toContain('我已了解：注销后账号和相关数据无法恢复');
    expect(accountSource).toContain('我已把恢复密钥保存到安全的地方');
    expect(accountSource).toContain('如果密码和恢复密钥都丢失，我们将无法帮你恢复这个账号');
    for (const internalPhrase of [
      '活动系统',
      '结果快照',
      '登录凭据',
      '撤销所有会话',
      '备份保留窗口',
      '去除直接身份',
      '具体法定期限仍待人工法务确认',
      '明文',
      '免费首发阶段',
    ]) {
      expect(accountSource).not.toContain(internalPhrase);
    }
  });
});
