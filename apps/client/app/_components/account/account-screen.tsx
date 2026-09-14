'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { clientApiRequest } from '../../_lib/use-published-guest-attempt';
import {
  accountErrorMessage,
  claimPendingGuestHistory,
  downloadMyData,
  hasPendingAccountClaim,
  type IdentityStatus,
} from '../../_lib/account-client';
import { BackButton, Topbar } from '../navigation/client-chrome';
import { PrimaryCTA, SecondaryCTA } from '../shared/client-ui';

type AccountMode = 'overview' | 'register' | 'login';

interface AccountScreenProps {
  readonly mode: AccountMode;
  readonly identity: IdentityStatus | null;
  readonly identityLoading: boolean;
  readonly onNavigate: (path: string) => void;
  readonly onIdentityChange: () => Promise<void>;
}

function AccountBenefits() {
  return (
    <ul className="account-benefits">
      <li>保存这次测试，以后随时重新查看</li>
      <li>继续探索不同秘境，形成长期档案</li>
      <li>再次测试时，看见哪些倾向变了、哪些仍然稳定</li>
    </ul>
  );
}

export function AccountScreen({
  mode,
  identity,
  identityLoading,
  onNavigate,
  onIdentityChange,
}: AccountScreenProps) {
  const pendingClaim = hasPendingAccountClaim();
  if (identity?.state === 'AUTHENTICATED') {
    return (
      <AccountOverview
        identity={identity}
        onIdentityChange={onIdentityChange}
        onNavigate={onNavigate}
      />
    );
  }
  if (identityLoading) {
    return (
      <main aria-live="polite" className="account-page account-page--loading" id="main-content">
        正在读取账号状态…
      </main>
    );
  }
  return (
    <AccountForm
      mode={mode === 'overview' ? 'login' : mode}
      pendingClaim={pendingClaim}
      localAuthAvailable={identity?.localAuthAvailable ?? false}
      onIdentityChange={onIdentityChange}
      onNavigate={onNavigate}
    />
  );
}

function AccountForm({
  mode,
  pendingClaim,
  localAuthAvailable,
  onNavigate,
  onIdentityChange,
}: {
  readonly mode: 'register' | 'login';
  readonly pendingClaim: boolean;
  readonly localAuthAvailable: boolean;
  readonly onNavigate: (path: string) => void;
  readonly onIdentityChange: () => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState('');
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimRetry, setClaimRetry] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const descriptionId = useId();

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const finish = async () => {
    await onIdentityChange();
    if (pendingClaim) {
      try {
        await claimPendingGuestHistory();
      } catch (reason) {
        setClaimRetry(true);
        setError(accountErrorMessage(reason));
        return;
      }
    }
    onNavigate('/my-mystery/profile');
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setClaimRetry(false);
    const normalizedLogin = loginName.trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(normalizedLogin)) {
      setError('登录名需为 3–32 位小写字母、数字、点、下划线或连字符。');
      return;
    }
    if (password.length < 10 || password.length > 72) {
      setError('密码需为 10–72 个字符。');
      return;
    }
    if (mode === 'register' && (displayName.trim().length < 1 || displayName.trim().length > 24)) {
      setError('昵称需为 1–24 个字符。');
      return;
    }
    setSubmitting(true);
    try {
      await clientApiRequest(`/api/local-account/${mode}`, {
        method: 'POST',
        body: JSON.stringify(
          mode === 'register'
            ? { displayName: displayName.trim(), loginName: normalizedLogin, password }
            : { loginName: normalizedLogin, password },
        ),
      });
      await finish();
    } catch (reason) {
      setError(accountErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  const retryClaim = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await claimPendingGuestHistory();
      onNavigate('/my-mystery/profile');
    } catch (reason) {
      setError(accountErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="account-page-shell">
      <Topbar meta="我的档案" onHome={() => onNavigate('/')} />
      <main className="account-page" id="main-content">
        <section className="account-page__story" aria-labelledby="account-title">
          <BackButton label="返回" onClick={() => onNavigate(pendingClaim ? '/worlds' : '/')} />
          <p className="eyebrow">MY ARCHIVE / 此刻开始长期保存</p>
          <h1 id="account-title">
            {pendingClaim
              ? mode === 'register'
                ? '把刚才的结果，保存成你的第一条档案'
                : '登录后，刚才的结果会自动回到你的档案'
              : mode === 'register'
                ? '建立你的答案秘境档案'
                : '回到你的答案秘境'}
          </h1>
          <p id={descriptionId}>
            {pendingClaim
              ? '你的本次结果已经生成。完成账号步骤后，系统会自动保存，不需要再点一次。'
              : '登录后可以继续查看历史结果、阶段变化、角色图鉴与已有权益。'}
          </p>
          <AccountBenefits />
        </section>
        <section className="account-form-card" aria-labelledby="account-form-title">
          <div className="account-form-card__heading">
            <span>{mode === 'register' ? '新账号' : '已有账号'}</span>
            <h2 id="account-form-title">{mode === 'register' ? '创建账号' : '登录'}</h2>
          </div>
          {!localAuthAvailable ? (
            <div className="account-unavailable" role="status">
              <strong>当前环境没有开放本地账号</strong>
              <p>请返回首页继续浏览；正式身份提供方接入前不会伪装短信或第三方登录。</p>
            </div>
          ) : (
            <form aria-describedby={descriptionId} noValidate onSubmit={submit}>
              {mode === 'register' ? (
                <label>
                  <span>昵称</span>
                  <input
                    autoComplete="nickname"
                    maxLength={24}
                    onChange={(event) => setDisplayName(event.target.value)}
                    required
                    value={displayName}
                  />
                  <small>会显示在你的档案首页。</small>
                </label>
              ) : null}
              <label>
                <span>登录名</span>
                <input
                  autoCapitalize="none"
                  autoComplete="username"
                  maxLength={32}
                  onChange={(event) => setLoginName(event.target.value)}
                  pattern="[a-z0-9][a-z0-9._-]{2,31}"
                  required
                  spellCheck={false}
                  value={loginName}
                />
                <small>3–32 位小写字母、数字、点、下划线或连字符。</small>
              </label>
              <label>
                <span>密码</span>
                <input
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  maxLength={72}
                  minLength={10}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  type="password"
                  value={password}
                />
                <small>
                  {mode === 'register'
                    ? '至少 10 个字符；不会明文保存。'
                    : '请输入你注册时设置的密码。'}
                </small>
              </label>
              {error ? (
                <p className="account-form-error" ref={errorRef} role="alert" tabIndex={-1}>
                  {error}
                </p>
              ) : null}
              {claimRetry ? (
                <PrimaryCTA disabled={submitting} onClick={() => void retryClaim()}>
                  {submitting ? '正在重新保存…' : '重试保存刚才的结果'}
                </PrimaryCTA>
              ) : (
                <PrimaryCTA disabled={submitting} type="submit">
                  {submitting
                    ? mode === 'register'
                      ? pendingClaim
                        ? '正在创建并保存…'
                        : '正在创建账号…'
                      : pendingClaim
                        ? '正在登录并保存…'
                        : '正在登录…'
                    : mode === 'register'
                      ? pendingClaim
                        ? '创建账号并保存'
                        : '创建账号'
                      : pendingClaim
                        ? '登录并保存'
                        : '登录'}
                </PrimaryCTA>
              )}
            </form>
          )}
          <div className="account-form-switch">
            <span>{mode === 'register' ? '已经有账号？' : '还没有账号？'}</span>
            <button
              onClick={() =>
                onNavigate(mode === 'register' ? '/account/login' : '/account/register')
              }
              type="button"
            >
              {mode === 'register' ? '直接登录' : '创建账号'}
            </button>
          </div>
          {localAuthAvailable ? <p className="account-local-note">本地测试环境</p> : null}
        </section>
      </main>
    </div>
  );
}

function AccountOverview({
  identity,
  onNavigate,
  onIdentityChange,
}: {
  readonly identity: IdentityStatus;
  readonly onNavigate: (path: string) => void;
  readonly onIdentityChange: () => Promise<void>;
}) {
  const [loggingOut, setLoggingOut] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const account = identity.account;
  const logout = async () => {
    setLoggingOut(true);
    setError(null);
    try {
      await clientApiRequest('/api/local-account/logout', { method: 'POST', body: '{}' });
      await onIdentityChange();
      onNavigate('/');
    } catch (reason) {
      setError(accountErrorMessage(reason));
    } finally {
      setLoggingOut(false);
    }
  };
  const exportData = async () => {
    setExporting(true);
    setError(null);
    setNotice(null);
    try {
      const filename = await downloadMyData();
      setNotice(`数据已导出：${filename}`);
    } catch (reason) {
      setError(accountErrorMessage(reason));
    } finally {
      setExporting(false);
    }
  };
  return (
    <div className="account-page-shell">
      <Topbar meta="账号" onHome={() => onNavigate('/')} />
      <main className="account-page account-page--overview" id="main-content">
        <section className="account-overview-card">
          <p className="eyebrow">ACCOUNT / 已登录</p>
          <h1>{account?.displayName ?? '我的账号'}</h1>
          <p>你的探索历史、阶段画像与角色图鉴会继续保存在同一个档案里。</p>
          <dl>
            <div>
              <dt>登录名</dt>
              <dd>{account?.loginName ?? '开发评审账号'}</dd>
            </div>
            <div>
              <dt>档案状态</dt>
              <dd>已连接</dd>
            </div>
          </dl>
          <div className="account-overview-actions">
            <PrimaryCTA onClick={() => onNavigate('/my-mystery/profile')}>查看我的档案</PrimaryCTA>
            <SecondaryCTA onClick={() => onNavigate('/my-mystery/timeline')}>
              查看探索历史
            </SecondaryCTA>
            <SecondaryCTA disabled={exporting} onClick={() => void exportData()}>
              {exporting ? '正在整理数据…' : '导出我的数据'}
            </SecondaryCTA>
            <button disabled={loggingOut} onClick={() => void logout()} type="button">
              {loggingOut ? '正在退出…' : '退出账号'}
            </button>
          </div>
          <div className="account-unavailable" role="note">
            <strong>注销账号</strong>
            <p>正式账号的注销入口会在已验证的身份渠道中显示；本地测试账号不会冒充正式账号。</p>
          </div>
          {notice ? <p role="status">{notice}</p> : null}
          {error ? <p role="alert">{error}</p> : null}
        </section>
      </main>
    </div>
  );
}
