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
import { recordPageEvent } from '../../_lib/growth-client';
import { BackButton, Topbar } from '../navigation/client-chrome';
import { PrimaryCTA, SecondaryCTA } from '../shared/client-ui';

type AccountMode = 'overview' | 'register' | 'login' | 'recover' | 'cancellation';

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

function recordAccountEvent(
  name:
    | 'registration_succeeded'
    | 'registration_failed'
    | 'login_succeeded'
    | 'login_failed'
    | 'guest_claim_succeeded'
    | 'guest_claim_failed'
    | 'return_visit'
    | 'recovery_started'
    | 'recovery_succeeded'
    | 'recovery_failed'
    | 'account_export_started'
    | 'account_export_succeeded'
    | 'account_export_failed'
    | 'account_delete_started'
    | 'account_delete_failed',
): void {
  void recordPageEvent(name, crypto.randomUUID()).catch(() => undefined);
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
    if (mode === 'cancellation') {
      return (
        <AccountCancellation
          identity={identity}
          onIdentityChange={onIdentityChange}
          onNavigate={onNavigate}
        />
      );
    }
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
  if (mode === 'recover') {
    return (
      <AccountRecovery
        credentialAuthKind={identity?.credentialAuthKind ?? null}
        onNavigate={onNavigate}
      />
    );
  }
  return (
    <AccountForm
      mode={mode === 'register' ? 'register' : 'login'}
      pendingClaim={pendingClaim}
      credentialAuthAvailable={
        identity?.credentialAuthAvailable ?? identity?.localAuthAvailable ?? false
      }
      credentialAuthKind={identity?.credentialAuthKind ?? 'local_review'}
      onIdentityChange={onIdentityChange}
      onNavigate={onNavigate}
    />
  );
}

function AccountForm({
  mode,
  pendingClaim,
  credentialAuthAvailable,
  credentialAuthKind,
  onNavigate,
  onIdentityChange,
}: {
  readonly mode: 'register' | 'login';
  readonly pendingClaim: boolean;
  readonly credentialAuthAvailable: boolean;
  readonly credentialAuthKind: 'web' | 'local_review' | null;
  readonly onNavigate: (path: string) => void;
  readonly onIdentityChange: () => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState('');
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [issuedRecoveryKey, setIssuedRecoveryKey] = useState<string | null>(null);
  const [recoverySaved, setRecoverySaved] = useState(false);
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
        recordAccountEvent('guest_claim_succeeded');
      } catch (reason) {
        recordAccountEvent('guest_claim_failed');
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
    if (mode === 'register' && password !== passwordConfirmation) {
      setError('两次输入的密码不一致。');
      return;
    }
    if (mode === 'register' && (displayName.trim().length < 1 || displayName.trim().length > 24)) {
      setError('昵称需为 1–24 个字符。');
      return;
    }
    setSubmitting(true);
    try {
      const response = (await clientApiRequest(
        credentialAuthKind === 'web' ? `/api/web-account/${mode}` : `/api/local-account/${mode}`,
        {
          method: 'POST',
          body: JSON.stringify(
            mode === 'register'
              ? {
                  displayName: displayName.trim(),
                  loginName: normalizedLogin,
                  password,
                  ...(credentialAuthKind === 'web' ? { passwordConfirmation } : {}),
                }
              : { loginName: normalizedLogin, password },
          ),
        },
      )) as { readonly recoveryKey?: unknown };
      recordAccountEvent(mode === 'register' ? 'registration_succeeded' : 'login_succeeded');
      if (mode === 'login') recordAccountEvent('return_visit');
      if (mode === 'register' && credentialAuthKind === 'web') {
        if (typeof response.recoveryKey !== 'string') {
          throw new Error('Missing one-time recovery key');
        }
        setIssuedRecoveryKey(response.recoveryKey);
        return;
      }
      await finish();
    } catch (reason) {
      recordAccountEvent(mode === 'register' ? 'registration_failed' : 'login_failed');
      setError(accountErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  if (issuedRecoveryKey) {
    return (
      <RecoveryKeyPanel
        recoveryKey={issuedRecoveryKey}
        saved={recoverySaved}
        title="请保存你的账号恢复密钥"
        onSavedChange={setRecoverySaved}
        onContinue={() => void finish()}
      />
    );
  }

  const retryClaim = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await claimPendingGuestHistory();
      recordAccountEvent('guest_claim_succeeded');
      onNavigate('/my-mystery/profile');
    } catch (reason) {
      recordAccountEvent('guest_claim_failed');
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
          {!credentialAuthAvailable ? (
            <div className="account-unavailable" role="status">
              <strong>当前环境没有开放账号服务</strong>
              <p>请返回首页继续浏览；系统不会伪装短信、邮箱或第三方登录。</p>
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
                    ? '至少 10 个字符，请使用不容易猜到的密码。'
                    : '请输入你注册时设置的密码。'}
                </small>
              </label>
              {mode === 'register' ? (
                <label>
                  <span>再次输入密码</span>
                  <input
                    autoComplete="new-password"
                    maxLength={72}
                    minLength={10}
                    onChange={(event) => setPasswordConfirmation(event.target.value)}
                    required
                    type="password"
                    value={passwordConfirmation}
                  />
                </label>
              ) : null}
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
          {mode === 'login' && credentialAuthKind === 'web' ? (
            <div className="account-form-switch">
              <span>忘记密码？</span>
              <button onClick={() => onNavigate('/account/recover')} type="button">
                使用恢复密钥
              </button>
            </div>
          ) : null}
          {credentialAuthAvailable && credentialAuthKind === 'local_review' ? (
            <p className="account-local-note">本地评审账号（非生产身份）</p>
          ) : null}
        </section>
      </main>
    </div>
  );
}

function RecoveryKeyPanel({
  recoveryKey,
  saved,
  title,
  onSavedChange,
  onContinue,
}: {
  readonly recoveryKey: string;
  readonly saved: boolean;
  readonly title: string;
  readonly onSavedChange: (saved: boolean) => void;
  readonly onContinue: () => void;
}) {
  return (
    <div className="account-page-shell">
      <main className="account-page" id="main-content">
        <section
          className="account-overview-card account-recovery-card"
          aria-labelledby="recovery-key-title"
        >
          <p className="eyebrow">账号恢复 / 只显示一次</p>
          <h1 id="recovery-key-title">{title}</h1>
          <p>这是你的账号恢复密钥，只显示这一次。请把它保存到安全的地方。以后忘记密码时需要它。</p>
          <p className="account-recovery-key" role="status">
            <code>{recoveryKey}</code>
          </p>
          <p>如果密码和恢复密钥都丢失，我们将无法帮你恢复这个账号。</p>
          <label className="account-confirmation">
            <input
              checked={saved}
              onChange={(event) => onSavedChange(event.target.checked)}
              type="checkbox"
            />
            我已把恢复密钥保存到安全的地方
          </label>
          <PrimaryCTA disabled={!saved} onClick={onContinue}>
            我已安全保存，继续
          </PrimaryCTA>
        </section>
      </main>
    </div>
  );
}

function AccountRecovery({
  credentialAuthKind,
  onNavigate,
}: {
  readonly credentialAuthKind: 'web' | 'local_review' | null;
  readonly onNavigate: (path: string) => void;
}) {
  const [loginName, setLoginName] = useState('');
  const [recoveryKey, setRecoveryKey] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordConfirmation, setPasswordConfirmation] = useState('');
  const [replacementKey, setReplacementKey] = useState<string | null>(null);
  const [replacementSaved, setReplacementSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (replacementKey) {
    return (
      <RecoveryKeyPanel
        recoveryKey={replacementKey}
        saved={replacementSaved}
        title="请保存新的账号恢复密钥"
        onSavedChange={setReplacementSaved}
        onContinue={() => onNavigate('/account/login')}
      />
    );
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (newPassword !== passwordConfirmation) {
      setError('两次输入的新密码不一致。');
      return;
    }
    setSubmitting(true);
    recordAccountEvent('recovery_started');
    try {
      const response = (await clientApiRequest('/api/web-account/recover', {
        method: 'POST',
        body: JSON.stringify({
          loginName: loginName.trim().toLowerCase(),
          recoveryKey: recoveryKey.trim(),
          newPassword,
          passwordConfirmation,
        }),
      })) as { readonly recoveryKey?: unknown };
      if (typeof response.recoveryKey !== 'string') {
        throw new Error('Missing replacement recovery key');
      }
      setRecoveryKey('');
      setNewPassword('');
      setPasswordConfirmation('');
      setReplacementKey(response.recoveryKey);
      recordAccountEvent('recovery_succeeded');
    } catch (reason) {
      recordAccountEvent('recovery_failed');
      setError(accountErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="account-page-shell">
      <Topbar meta="恢复账号" onHome={() => onNavigate('/')} />
      <main className="account-page" id="main-content">
        <section className="account-form-card">
          <BackButton label="返回登录" onClick={() => onNavigate('/account/login')} />
          <p className="eyebrow">账号恢复 / 设置新密码</p>
          <h1>使用恢复密钥设置新密码</h1>
          {credentialAuthKind !== 'web' ? (
            <div className="account-unavailable" role="status">
              当前无法使用账号恢复功能。
            </div>
          ) : (
            <form noValidate onSubmit={submit}>
              <label>
                <span>登录名</span>
                <input
                  autoCapitalize="none"
                  autoComplete="username"
                  onChange={(event) => setLoginName(event.target.value)}
                  required
                  spellCheck={false}
                  value={loginName}
                />
              </label>
              <label>
                <span>恢复密钥</span>
                <input
                  autoCapitalize="none"
                  autoComplete="off"
                  onChange={(event) => setRecoveryKey(event.target.value)}
                  required
                  spellCheck={false}
                  value={recoveryKey}
                />
              </label>
              <label>
                <span>新密码</span>
                <input
                  autoComplete="new-password"
                  minLength={10}
                  onChange={(event) => setNewPassword(event.target.value)}
                  required
                  type="password"
                  value={newPassword}
                />
              </label>
              <label>
                <span>再次输入新密码</span>
                <input
                  autoComplete="new-password"
                  minLength={10}
                  onChange={(event) => setPasswordConfirmation(event.target.value)}
                  required
                  type="password"
                  value={passwordConfirmation}
                />
              </label>
              {error ? <p role="alert">{error}</p> : null}
              <PrimaryCTA disabled={submitting} type="submit">
                {submitting ? '正在验证并更新…' : '更新密码'}
              </PrimaryCTA>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}

function AccountCancellation({
  identity,
  onNavigate,
  onIdentityChange,
}: {
  readonly identity: IdentityStatus;
  readonly onNavigate: (path: string) => void;
  readonly onIdentityChange: () => Promise<void>;
}) {
  const [loginName, setLoginName] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKey = useRef<string | null>(null);
  const expectedLoginName = identity.account?.loginName ?? '';

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    if (!confirmed || loginName.trim().toLowerCase() !== expectedLoginName) {
      setError('请输入当前登录名，并勾选永久注销确认。');
      return;
    }
    setSubmitting(true);
    idempotencyKey.current ??= crypto.randomUUID();
    recordAccountEvent('account_delete_started');
    try {
      await clientApiRequest('/api/account/delete', {
        method: 'POST',
        body: JSON.stringify({
          idempotencyKey: idempotencyKey.current,
          loginName: loginName.trim().toLowerCase(),
          confirmation: 'DELETE',
        }),
      });
      await onIdentityChange();
      onNavigate('/');
    } catch (reason) {
      recordAccountEvent('account_delete_failed');
      setError(accountErrorMessage(reason));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="account-page-shell">
      <Topbar meta="注销账号" onHome={() => onNavigate('/')} />
      <main className="account-page" id="main-content">
        <section className="account-form-card">
          <BackButton label="返回账号" onClick={() => onNavigate('/account')} />
          <p className="eyebrow">注销账号 / 无法恢复</p>
          <h1>注销账号</h1>
          {identity.credentialAuthKind !== 'web' ? (
            <div className="account-unavailable" role="status">
              当前账号无法在这里注销。
            </div>
          ) : (
            <form noValidate onSubmit={submit}>
              <p>
                注销后无法恢复。当前账号，以及账号内保存的测试结果和个人档案都会被删除；你的登录状态也会失效。因法律规定或保障账号与服务安全所必需，少量记录可能在有限期限内继续保留，并且只用于这些目的。历史备份不会在你点击注销的这一刻全部同步改写，相关副本会按照既定的备份周期逐步清除。
              </p>
              <label>
                <span>输入当前登录名 {expectedLoginName}</span>
                <input
                  autoCapitalize="none"
                  autoComplete="username"
                  onChange={(event) => setLoginName(event.target.value)}
                  required
                  spellCheck={false}
                  value={loginName}
                />
              </label>
              <label className="account-confirmation">
                <input
                  checked={confirmed}
                  onChange={(event) => setConfirmed(event.target.checked)}
                  type="checkbox"
                />
                我已了解：注销后账号和相关数据无法恢复
              </label>
              {error ? <p role="alert">{error}</p> : null}
              <PrimaryCTA disabled={submitting} type="submit">
                {submitting ? '正在注销…' : '永久注销账号'}
              </PrimaryCTA>
            </form>
          )}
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
      await clientApiRequest(
        identity.credentialAuthKind === 'web'
          ? '/api/web-account/logout'
          : '/api/local-account/logout',
        { method: 'POST', body: '{}' },
      );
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
    recordAccountEvent('account_export_started');
    try {
      const filename = await downloadMyData();
      recordAccountEvent('account_export_succeeded');
      setNotice(`数据已导出：${filename}`);
    } catch (reason) {
      recordAccountEvent('account_export_failed');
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
            {identity.credentialAuthKind === 'web' ? (
              <>
                <p>注销后，当前账号和保存在账号里的测试及档案数据将无法恢复。</p>
                <button onClick={() => onNavigate('/account/cancellation')} type="button">
                  前往注销账号
                </button>
              </>
            ) : (
              <p>本地评审账号不会冒充正式账号，也不会显示生产注销入口。</p>
            )}
          </div>
          <p>
            <button onClick={() => onNavigate('/legal/privacy')} type="button">
              隐私政策
            </button>
            {' · '}
            <button onClick={() => onNavigate('/legal/terms')} type="button">
              用户协议
            </button>
            {' · '}
            <button onClick={() => onNavigate('/support')} type="button">
              联系支持
            </button>
          </p>
          {notice ? <p role="status">{notice}</p> : null}
          {error ? <p role="alert">{error}</p> : null}
        </section>
      </main>
    </div>
  );
}
