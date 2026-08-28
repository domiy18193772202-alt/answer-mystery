'use client';
import { useState } from 'react';
import { growthErrorMessage, growthRequest, useGrowthQuery } from '../../_lib/growth-client';
import { ClientApiError } from '../../_lib/use-published-guest-attempt';

/** Explicit recovery uses the existing expiry contract; it never hides a repository/auth failure. */
export function SessionRecovery() {
  const identity = useGrowthQuery<{ state: string }>('/api/identity/status');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const expiredAccount = identity.errorCode === 'authentication_required';
  if (identity.errorCode !== 'guest_session_unavailable' && !expiredAccount) return null;
  const recover = async () => {
    setBusy(true);
    setError('');
    try {
      if (expiredAccount && process.env.NODE_ENV !== 'production')
        await growthRequest('/api/mock-auth/logout', {});
      try {
        await growthRequest('/api/guest/session', {});
      } catch (cause) {
        if (
          !(cause instanceof ClientApiError) ||
          cause.status !== 401 ||
          cause.code !== 'guest_session_unavailable'
        )
          throw cause;
        // The first response expires only the invalid guest credential, as defined by Gate 3.
        await growthRequest('/api/guest/session', {});
      }
      window.location.reload();
    } catch (cause) {
      setError(growthErrorMessage(cause));
      setBusy(false);
    }
  };
  return (
    <aside className="growth-session-recovery" aria-label="访客会话恢复">
      <p role="alert">
        {expiredAccount
          ? '账号会话已失效，已保存的记录不会改变。当前没有可用的正式登录入口。'
          : '访客会话已失效。尚未绑定账号的旧记录无法自动找回；已保存的账号记录不会改变。'}
      </p>
      {!expiredAccount || process.env.NODE_ENV !== 'production' ? (
        <button
          className="secondary-cta"
          type="button"
          disabled={busy}
          onClick={() => void recover()}
        >
          {busy ? '正在重新进入…' : expiredAccount ? '开始新的本地访客探索' : '开始新的访客探索'}
        </button>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
    </aside>
  );
}
