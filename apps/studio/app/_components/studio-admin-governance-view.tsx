'use client';

import { useEffect, useState } from 'react';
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
      setMessage('操作已保存并记录操作日志。');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="studio-panel admin-governance-page">
      <header>
        <p>系统治理</p>
        <h1>{mode === 'roles' ? '权限管理' : '管理员'}</h1>
        <p>角色分配决定有效权限。每次修改都必须填写原因，操作日志保留修改前后状态。</p>
      </header>
      {message ? <p role="status">{message}</p> : null}
      {mode === 'roles' ? (
        <div>
          {data?.roles.map((entry) => (
            <article key={entry.id}>
              <h2>{entry.name}</h2>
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
                      <td>{permission.resource}</td>
                      <td>{permission.action}</td>
                      <td>{permission.scope}</td>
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
              void submit({ action: 'create', displayName, role });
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
                    {entry.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="studio-button" disabled={busy || !data} type="submit">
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
                        void submit({
                          action: 'assignRole',
                          adminId: admin.id,
                          role: event.target.value,
                        })
                      }
                    >
                      {Object.values(ADMIN_ROLES).map((entry) => (
                        <option key={entry.id} value={entry.id}>
                          {entry.name}
                        </option>
                      ))}
                    </select>
                    <details>
                      <summary>查看权限</summary>
                      <ul>
                        {ADMIN_ROLES[admin.role].permissions.map((permission) => (
                          <li key={`${permission.resource}:${permission.action}`}>
                            {permission.resource} / {permission.action} / {permission.scope}
                          </li>
                        ))}
                      </ul>
                    </details>
                  </td>
                  <td>
                    <button
                      className="studio-button"
                      disabled={busy || admin.status === 'disabled'}
                      onClick={() => void submit({ action: 'disable', adminId: admin.id })}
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
    </section>
  );
}
