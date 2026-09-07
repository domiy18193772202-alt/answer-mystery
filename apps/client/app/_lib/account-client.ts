'use client';

import { useCallback, useEffect, useState } from 'react';
import { ClientApiError, clientApiRequest } from './use-published-guest-attempt';

export interface AccountIdentity {
  readonly displayName: string;
  readonly loginName: string;
}

export interface IdentityStatus {
  readonly state: 'EMPTY' | 'GUEST' | 'AUTHENTICATED';
  readonly localAuthAvailable: boolean;
  readonly account?: AccountIdentity | null;
}

const PENDING_CLAIM_KEY = 'answer-mystery:pending-account-claim:v1';
const CLAIM_SUCCESS_KEY = 'answer-mystery:account-claim-success:v1';

interface PendingClaim {
  readonly idempotencyKey: string;
  readonly createdAt: string;
}

export function beginAccountSaveJourney(): void {
  if (typeof window === 'undefined') return;
  const claim: PendingClaim = {
    idempotencyKey: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
  };
  window.sessionStorage.setItem(PENDING_CLAIM_KEY, JSON.stringify(claim));
}

function pendingClaim(): PendingClaim | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_CLAIM_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<PendingClaim>;
    if (
      typeof value.idempotencyKey !== 'string' ||
      !/^[A-Za-z0-9._:-]{16,128}$/.test(value.idempotencyKey) ||
      typeof value.createdAt !== 'string'
    ) {
      return null;
    }
    return { idempotencyKey: value.idempotencyKey, createdAt: value.createdAt };
  } catch {
    return null;
  }
}

export function hasPendingAccountClaim(): boolean {
  return pendingClaim() !== null;
}

export async function claimPendingGuestHistory(): Promise<boolean> {
  const pending = pendingClaim();
  if (!pending) return false;
  await clientApiRequest('/api/claim', {
    method: 'POST',
    body: JSON.stringify({ idempotencyKey: pending.idempotencyKey }),
  });
  window.sessionStorage.removeItem(PENDING_CLAIM_KEY);
  window.sessionStorage.setItem(CLAIM_SUCCESS_KEY, '1');
  return true;
}

export function consumeClaimSuccess(): boolean {
  if (typeof window === 'undefined') return false;
  const value = window.sessionStorage.getItem(CLAIM_SUCCESS_KEY) === '1';
  if (value) window.sessionStorage.removeItem(CLAIM_SUCCESS_KEY);
  return value;
}

async function readIdentity(): Promise<IdentityStatus> {
  try {
    return (await clientApiRequest('/api/identity/status')) as IdentityStatus;
  } catch (error) {
    if (
      error instanceof ClientApiError &&
      error.status === 401 &&
      error.code === 'authentication_required'
    ) {
      return { state: 'EMPTY', localAuthAvailable: true };
    }
    throw error;
  }
}

export function useAccountIdentity() {
  const [identity, setIdentity] = useState<IdentityStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setIdentity(await readIdentity());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh().catch(() => setLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  return { identity, loading, refresh };
}

export function accountErrorMessage(error: unknown): string {
  if (error instanceof ClientApiError) {
    const messages: Record<string, string> = {
      invalid_account_input: '请检查登录名、昵称和密码后再试。',
      login_name_unavailable: '这个登录名暂时不能使用，请换一个再试。',
      invalid_credentials: '登录名或密码不正确，请重新输入。',
      rate_limited: '尝试次数有些多，请稍后再试。',
      local_account_unavailable: '当前环境没有开放账户登录。',
      guest_session_unavailable: '账户已登录，但刚才的游客记录已失效。请返回档案查看已有记录。',
      claim_unavailable: '账户已登录，但刚才的记录不能归档到这个账号。',
      claim_retryable: '账户已登录，保存刚才记录时遇到短暂问题。请重试保存。',
      persistence_unavailable: '账户服务暂时无法连接，请稍后再试。',
    };
    return messages[error.code] ?? '这次操作没有完成，请稍后再试。';
  }
  return '网络连接暂时不可用，请稍后再试。';
}
