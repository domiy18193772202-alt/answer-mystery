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
  readonly credentialAuthAvailable?: boolean;
  readonly credentialAuthKind?: 'web' | 'local_review' | null;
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

export async function downloadMyData(): Promise<string> {
  const response = await fetch('/api/account/data-export', {
    method: 'POST',
    cache: 'no-store',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!response.ok) {
    let code = 'server_error';
    try {
      const body = (await response.json()) as { readonly error?: unknown };
      if (typeof body.error === 'string') code = body.error;
    } catch {
      // A non-JSON error response is still handled through the same safe client error.
    }
    throw new ClientApiError(response.status, code);
  }
  const disposition = response.headers.get('content-disposition') ?? '';
  const suppliedName = /filename="([A-Za-z0-9._-]{1,128})"/.exec(disposition)?.[1];
  const filename = suppliedName ?? 'answer-mystery-data.json';
  const objectUrl = URL.createObjectURL(await response.blob());
  try {
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    link.rel = 'noopener';
    document.body.append(link);
    link.click();
    link.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
  return filename;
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
      return {
        state: 'EMPTY',
        localAuthAvailable: true,
        credentialAuthAvailable: true,
        credentialAuthKind: 'web',
      };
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
      registration_unavailable: '暂时无法使用这个登录名创建账号，请换一个再试。',
      invalid_credentials: '登录名或密码不正确，请重新输入。',
      invalid_recovery_input: '请检查登录名、恢复密钥和新密码后再试。',
      invalid_recovery: '登录名或恢复密钥不正确，请重新输入。',
      rate_limited: '尝试次数有些多，请稍后再试。',
      local_account_unavailable: '当前环境没有开放账户登录。',
      web_credential_auth_unavailable: '账号服务暂时不可用，请稍后再试。',
      account_deletion_confirmation_required: '请完整填写账号名，并确认永久注销。',
      guest_session_unavailable: '账户已登录，但刚才的游客记录已失效。请返回档案查看已有记录。',
      claim_unavailable: '账户已登录，但刚才的记录不能归档到这个账号。',
      claim_retryable: '账户已登录，保存刚才记录时遇到短暂问题。请重试保存。',
      persistence_unavailable: '账户服务暂时无法连接，请稍后再试。',
      data_export_too_large: '你的记录较多，暂时无法生成单个导出文件。',
      data_export_unavailable: '暂时无法导出数据，请稍后再试。',
      authentication_required: '登录已经失效，请重新登录后再试。',
    };
    return messages[error.code] ?? '这次操作没有完成，请稍后再试。';
  }
  return '网络连接暂时不可用，请稍后再试。';
}
