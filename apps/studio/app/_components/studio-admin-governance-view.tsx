'use client';

import { useEffect, useState } from 'react';
import { StudioDialog, PageHeader } from './studio-ui';
import {
  ADMIN_ROLE_LABELS,
  ADMIN_RESOURCE_LABELS,
  ADMIN_ACTION_LABELS,
  scopeLabel,
} from './product-language';
import {
  ADMIN_ROLES,
  type AdminRole,
  type StudioAdminUser,
  type StudioRole,
} from '@answer-mystery/domain/studio-authoring';

interface GovernanceData {
  admins: readonly StudioAdminUser[];
  roles: readonly AdminRole[];
}
export function AdminGovernanceView({ mode }: { readonly mode: 'admins' | 'roles' }) {
  const [data, setData] = useState<GovernanceData | null>(null);
  const [message, setMessage] = useState('正在加载管理员信息…');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<StudioRole>('editor');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Record<string, unknown> | null>(null);
  async function load() {
    const response = await fetch('/api/studio/admins', { cache: 'no-store' });
    if (!response.ok)
      throw new Error(response.status === 403 ? '无权限访问' : '管理员信息加载失败，请重试。');
    setData((await response.json()) as GovernanceData);
    setMessage('');
  }
  useEffect(() => {
    let active = true;
    void fetch('/api/studio/admins', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok)
          throw new Error(response.status === 403 ? '无权限访问' : '管理员信息加载失败。');
        const value = (await response.json()) as GovernanceData;
        if (active) {
          setData(value);
          setMessage('');
        }
      })
      .catch((error) => {
        if (active) setMessage(error instanceof Error ? error.message : '加载失败');
      });
    return () => {
      active = false;
    };
  }, []);
  async function submit(command: Record<string, unknown>) {
    if (reason.trim().length < 5) {
      setMessage('请填写至少五个字的修改原因。');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/studio/admins', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...command, reason }),
      });
      const result = (await response.json()) as { error?: { message?: string } };
      if (!response.ok) throw new Error(result.error?.message ?? '操作失败，请检查权限与输入。');
      await load();
      setReason('');
      setPending(null);
      setMessage('操作已保存并记录操作日志。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="studio-panel admin-governance-page">
      <PageHeader
        eyebrow="系统 / 人员与权限"
        title={mode === 'roles' ? '岗位权限' : '管理员管理'}
        description="按岗位分配业务权限。修改前确认影响、填写原因，系统保留操作前后状态。"
      />
      {message ? <p role="status">{message}</p> : null}
      {mode === 'roles' ? (
        <div>
          {data?.roles.map((entry) => (
            <article key={entry.id}>
              <h2>{ADMIN_ROLE_LABELS[entry.id]}</h2>
              <table>
                <thead>
                  <tr>
                    <th>资源</th>
                    <th>动作</th>
                    <th>范围</th>
                  </tr>
                </thead>
                <tbody>
                  {entry.permissions.map((permission) => (
                    <tr key={`${permission.resource}:${permission.action}:${permission.scope}`}>
                      <td>{ADMIN_RESOURCE_LABELS[permission.resource]}</td>
                      <td>{ADMIN_ACTION_LABELS[permission.action]}</td>
                      <td>{scopeLabel(permission.scope)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </article>
          ))}
        </div>
      ) : (
        <>
          <label>
            修改原因（必填）
            <textarea
              value={reason}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setPending({ action: 'create', displayName, role });
            }}
          >
            <h2>创建管理员</h2>
            <label>
              姓名
              <input
                value={displayName}
                maxLength={80}
                required
                onChange={(event) => setDisplayName(event.target.value)}
              />
            </label>
            <label>
              角色
              <select value={role} onChange={(event) => setRole(event.target.value as StudioRole)}>
                {Object.values(ADMIN_ROLES).map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {ADMIN_ROLE_LABELS[entry.id]}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="studio-button studio-button--primary"
              disabled={busy || !data}
              type="submit"
            >
              创建管理员
            </button>
            <p>创建身份记录后，登录接入沿用既有身份提供方；本页面不设置或显示密码、令牌。</p>
          </form>
          <h2>管理员列表</h2>
          <table>
            <thead>
              <tr>
                <th>姓名</th>
                <th>状态</th>
                <th>角色与权限</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {data?.admins.map((admin) => (
                <tr key={admin.id}>
                  <td>{admin.displayName}</td>
                  <td>{admin.status === 'active' ? '启用' : '已停用'}</td>
                  <td>
                    <select
                      aria-label={`${admin.displayName}角色`}
                      value={admin.role}
                      disabled={busy}
                      onChange={(event) =>
                        setPending({
                          action: 'assignRole',
                          adminId: admin.id,
                          role: event.target.value,
                        })
                      }
                    >
                      {Object.values(ADMIN_ROLES).map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {ADMIN_ROLE_LABELS[entry.id]}
                        </option>
                      ))}
                    </select>
                    <details>
                      <summary>查看权限</summary>
                      <ul>
                        {ADMIN_ROLES[admin.role].permissions.map((permission) => (
                          <li key={`${permission.resource}:${permission.action}`}>
                            {ADMIN_RESOURCE_LABELS[permission.resource]} /{' '}
                            {ADMIN_ACTION_LABELS[permission.action]} /{' '}
                            {scopeLabel(permission.scope)}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </td>
                  <td>
                    <button
                      className="studio-button studio-button--danger"
                      disabled={busy || admin.status === 'disabled'}
                      onClick={() => setPending({ action: 'disable', adminId: admin.id })}
                      type="button"
                    >
                      停用
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <StudioDialog
        open={!!pending}
        onClose={() => !busy && setPending(null)}
        title="确认管理员变更"
        description="此操作会改变管理员的业务权限；停用会立即撤销其会话。"
      >
        <p>
          操作：
          {pending?.action === 'disable'
            ? '停用管理员'
            : pending?.action === 'assignRole'
              ? '调整岗位权限'
              : '创建管理员'}
        </p>
        <p>
          对象：
          {pending?.adminId
            ? data?.admins.find((admin) => admin.id === pending.adminId)?.displayName
            : String(pending?.displayName ?? '')}
        </p>
        {pending?.role ? <p>岗位：{ADMIN_ROLE_LABELS[pending.role as StudioRole]}</p> : null}
        <p>操作原因：{reason || '尚未填写，请返回填写至少五个字的原因。'}</p>
        <div className="dialog-actions">
          <button
            className="studio-button"
            disabled={busy}
            onClick={() => setPending(null)}
            type="button"
          >
            返回修改
          </button>
          <button
            className="studio-button studio-button--danger"
            disabled={busy || reason.trim().length < 5}
            onClick={() => pending && void submit(pending)}
            type="button"
          >
            {busy ? '正在保存…' : '确认变更并记录'}
          </button>
        </div>
      </StudioDialog>
    </section>
  );
}
