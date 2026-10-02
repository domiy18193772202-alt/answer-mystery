import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  createGuestAttempt,
  restoreGuestAttempt,
  serializeGuestAttempt,
} from '../apps/client/app/_lib/guest-attempt';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

function source(relativePath: string): string {
  return readFileSync(join(projectRoot, relativePath), 'utf8');
}

describe('Gate 3C-R1 Client server-record contract', () => {
  it('keeps sessionStorage as an attempt-linked UX cache without credentials or result truth', () => {
    const cached = {
      ...createGuestAttempt(),
      serverAttemptId: 'attempt-server-1',
      currentQuestionIndex: 4,
    };
    const serialized = serializeGuestAttempt(cached);

    expect(restoreGuestAttempt(serialized)).toEqual(cached);
    expect(serialized).not.toMatch(
      /token|credential|anonymousIdentityId|userId|finalCharacter|matchScore|resultSnapshot/,
    );
  });

  it('uses only the secured server routes as the real hook result path', () => {
    const hook = source('apps/client/app/_lib/use-three-kingdoms-guest-attempt.ts');

    for (const endpoint of [
      '/api/attempt/current',
      '/api/guest/session',
      '/api/attempt/start',
      '/api/attempt/answer',
      '/api/attempt/complete',
      '/api/mock-auth/register',
      '/api/claim',
    ]) {
      expect(hook).toContain(endpoint);
    }
    expect(hook).not.toMatch(/calculateThreeKingdomsResult|scoreAttempt|rankCharacters/);
    expect(hook).not.toMatch(/localStorage|rawToken|anonymousIdentityId|userId/);
    expect(hook).toContain('sessionStorage is an optional optimistic UX cache only');
    expect(hook).toContain('if (cancelled) return');
  });

  it('keeps Client components away from the database adapter and technical copy off consumer pages', () => {
    const prototype = source('apps/client/app/prototype.tsx');
    const clientSources = [
      prototype,
      source('apps/client/app/_lib/use-three-kingdoms-guest-attempt.ts'),
      source('apps/client/app/_components/test/test-screens.tsx'),
      source('apps/client/app/_components/result/result-screens.tsx'),
    ].join('\n');

    expect(clientSources).not.toContain('@answer-mystery/database');
    expect(prototype).toContain(
      'accountSaveEnabled={account.identity?.credentialAuthAvailable ?? false}',
    );
    expect(clientSources).toContain('保存到我的档案');
    expect(clientSources).toContain('建立账号后，这次结果会自动保存，不需要重新测试。');
    expect(clientSources).not.toMatch(
      /当前开发账号|canonical ResultSnapshot|Mock Auth|开发服务器|本 Gate/,
    );
    expect(clientSources).not.toMatch(/跨设备同步已就绪|长期阶段画像|微信登录成功|手机号登录成功/);
  });

  it('provides explicit answer, session, completion, and account-save recovery messages', () => {
    const hook = source('apps/client/app/_lib/use-three-kingdoms-guest-attempt.ts');
    const question = source('apps/client/app/_components/test/test-screens.tsx');
    const account = source('apps/client/app/_components/account/account-screen.tsx');
    const accountClient = source('apps/client/app/_lib/account-client.ts');

    expect(hook).toContain('访客会话已失效');
    expect(hook).toContain('这个选择尚未保存');
    expect(hook).toContain('十二道选择尚未完整保存');
    expect(hook).toContain('保存未完成');
    expect(question).toContain('重试保存这一题');
    expect(account).toContain('重试保存刚才的结果');
    expect(accountClient).toContain('保存刚才记录时遇到短暂问题');
  });
});
