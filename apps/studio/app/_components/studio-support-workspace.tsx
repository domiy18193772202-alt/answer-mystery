'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useStudioLive } from './studio-live-context';
import { OperationsEnvironmentBadge } from './studio-local-preview-views';
import { confirmUnsavedNavigation, useUnsavedWarning } from './studio-unsaved-warning';
import { SUPPORT_LABELS } from '@answer-mystery/domain/studio-authoring';
import { PageHeader } from './studio-ui';
const labels = SUPPORT_LABELS;
export function SupportWorkspace() {
  const { operations, operationsCommand, refreshOperations, status } = useStudioLive();
  const params = useSearchParams();
  const requestedConversation = params.get('conversation');
  const [view, setView] = useState({
    route: requestedConversation,
    selected: requestedConversation ?? '',
    filter: requestedConversation ? 'auto' : 'open',
  });
  const routeChanged = view.route !== requestedConversation;
  const selected = routeChanged ? (requestedConversation ?? '') : view.selected;
  const filter = routeChanged ? (requestedConversation ? 'auto' : 'open') : view.filter;
  const setSelected = (id: string) =>
    setView({ route: requestedConversation, selected: id, filter });
  const setFilter = (next: string) =>
    setView({ route: requestedConversation, selected, filter: next });
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [note, setNote] = useState(false);
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState<'close' | 'reassign' | null>(null);
  const [newUser, setNewUser] = useState('');
  const [subject, setSubject] = useState('');
  const [pollError, setPollError] = useState('');
  useUnsavedWarning(Object.values(drafts).some((d) => d.trim().length > 0));
  useEffect(() => {
    const update = () =>
      void refreshOperations()
        .then(() => setPollError(''))
        .catch(() => setPollError('队列更新失败，请重新加载。'));
    update();
    const timer = window.setInterval(() => {
      update();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [requestedConversation, refreshOperations]);
  if (!operations) return <p role="status">正在加载客服坐席…</p>;
  const showHistory =
    filter === 'history' ||
    (filter === 'auto' &&
      operations.conversations.find((c) => c.id === selected)?.status === 'CLOSED');
  const list = operations.conversations.filter((c) =>
    showHistory ? c.status === 'CLOSED' : c.status !== 'CLOSED',
  );
  const c = list.find((c) => c.id === selected) ?? list[0];
  const key = (c?.id ?? '') + ':' + (note ? 'note' : 'reply');
  const draft = drafts[key] ?? '';
  const actorId = operations.actorId;
  const assigned = c?.assignedTo === actorId;
  const writable = operations.capabilities.support && assigned && c?.status !== 'CLOSED';
  const seats = operations.seats;
  const transferTarget =
    target && target !== actorId && seats.some((s) => s.id === target)
      ? target
      : (seats.find((s) => s.id !== actorId)?.id ?? '');
  const run = (input: Parameters<typeof operationsCommand>[0]) =>
    void operationsCommand(input).catch(() => undefined);
  return (
    <div className="studio-page support-workspace">
      <PageHeader
        eyebrow="独立客服模式 / 本地会话"
        title={operations.capabilities.lead ? '服务队列与分配' : '我的会话与问题解决'}
        description="消息和内部备注分别存入隔离数据库。对方接受转交或主管重新分配后，原客服立即失去写权限。"
        actions={
          <>
            <button
              className="studio-button"
              type="button"
              disabled={status.state === 'saving'}
              onClick={() => void refreshOperations().catch(() => setPollError('队列更新失败。'))}
            >
              刷新会话
            </button>
            {params.get('from')?.startsWith('/users/') ? (
              <Link className="studio-button" href={params.get('from')!}>
                返回来源用户
              </Link>
            ) : null}
          </>
        }
      />
      <OperationsEnvironmentBadge />
      {pollError ? <p role="alert">{pollError}</p> : null}
      {operations.supportMetrics ? (
        <section className="studio-panel" aria-label="客服队列状态统计">
          <h2>全部服务问题状态</h2>
          <p>按当前完整队列计数；下方列表显示最近 200 个问题，并优先展示选中的问题。</p>
          <dl>
            {Object.entries(operations.supportMetrics).map(([state, count]) => (
              <div key={state}>
                <dt>{labels[state as keyof typeof labels]}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}
      {operations.capabilities.lead ? (
        <details className="studio-panel support-new">
          <summary>代用户创建服务问题</summary>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void operationsCommand({ action: 'createConversation', id: newUser, text: subject })
                .then(() => setSubject(''))
                .catch(() => undefined);
            }}
          >
            <label>
              关联用户
              <select
                aria-label="新会话用户"
                required
                value={newUser}
                onChange={(e) => setNewUser(e.target.value)}
              >
                <option value="">请选择用户</option>
                {operations.users
                  .filter((u) => u.kind === 'user')
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} · {u.number}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              用户问题
              <input
                aria-label="新会话问题"
                required
                maxLength={120}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </label>
            <button className="studio-button" disabled={status.state === 'saving'} type="submit">
              创建服务会话
            </button>
          </form>
        </details>
      ) : null}
      <div className="support-seat">
        <aside className="support-queue">
          <h2>会话队列</h2>
          <div className="preview-tabs">
            <button
              className="studio-button"
              aria-pressed={!showHistory}
              onClick={() => setFilter('open')}
              type="button"
            >
              当前会话
            </button>
            <button
              className="studio-button"
              aria-pressed={showHistory}
              onClick={() => setFilter('history')}
              type="button"
            >
              历史会话
            </button>
          </div>
          {list.length ? (
            list.map((entry) => (
              <button
                className={'support-queue-item ' + (entry.id === c?.id ? 'selected' : '')}
                aria-pressed={entry.id === c?.id}
                data-status={entry.status}
                key={entry.id}
                type="button"
                onClick={() => {
                  if (!confirmUnsavedNavigation()) return;
                  setSelected(entry.id);
                  setReason('');
                  setConfirmation(null);
                }}
              >
                <strong>{entry.userName}</strong>
                <span>{entry.subject}</span>
                <small>
                  {entry.id} · {labels[entry.status]}
                  {entry.transferTo === actorId ? ' · 待我接受' : ''}
                </small>
                <span className="support-queue-cue">
                  {entry.id === c?.id
                    ? '✓ 当前会话'
                    : entry.status === 'NEW'
                      ? '可领取 · 查看 →'
                      : entry.status === 'CLOSED'
                        ? '已关闭 · 查看历史 →'
                        : entry.transferTo === actorId
                          ? '等待我接受 · 查看 →'
                          : '查看会话 →'}
                </span>
              </button>
            ))
          ) : (
            <p>当前范围内没有会话。未分配、分配给他人和已结束会话按服务端范围返回。</p>
          )}
        </aside>
        <section className="support-chat">
          {c ? (
            <>
              <header>
                <h2>
                  <span className="support-current-context">✓ 当前会话</span>
                  {c.userName} · {c.userNumber}
                </h2>
                <p>
                  {c.subject} ·{' '}
                  <span className="support-status" data-status={c.status}>
                    {labels[c.status]}
                  </span>
                </p>
                <small>
                  当前客服：
                  {seats.find((a) => a.id === c.assignedTo)?.name ?? '未领取'}
                </small>
                <div className="support-actions">
                  {c.status === 'NEW' && operations.capabilities.support ? (
                    <button
                      className="studio-button studio-button--primary"
                      type="button"
                      disabled={status.state === 'saving'}
                      onClick={() => run({ action: 'claim', id: c.id })}
                    >
                      领取会话
                    </button>
                  ) : null}
                  {c.transferTo === actorId ? (
                    <button
                      className="studio-button studio-button--primary"
                      type="button"
                      disabled={status.state === 'saving'}
                      onClick={() => run({ action: 'accept', id: c.id })}
                    >
                      接受转交
                    </button>
                  ) : null}
                  {writable ? (
                    <>
                      <button
                        className="studio-button"
                        type="button"
                        disabled={status.state === 'saving'}
                        onClick={() => run({ action: 'wait', id: c.id })}
                      >
                        等待用户
                      </button>
                      <label>
                        转交目标
                        <select
                          aria-label="转交客服"
                          value={transferTarget}
                          onChange={(e) => setTarget(e.target.value)}
                        >
                          {seats
                            .filter((a) => a.id !== actorId)
                            .map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.name}
                              </option>
                            ))}
                        </select>
                      </label>
                      <button
                        className="studio-button"
                        type="button"
                        disabled={status.state === 'saving' || !!c.transferTo}
                        aria-describedby={
                          c.transferTo ? 'support-transfer-disabled-reason' : undefined
                        }
                        onClick={() =>
                          run({ action: 'transfer', id: c.id, target: transferTarget })
                        }
                      >
                        {c.transferTo ? '等待对方接受' : '转交客服'}
                      </button>
                      {c.transferTo ? (
                        <p id="support-transfer-disabled-reason" className="disabled-reason">
                          转交已发出，等待目标客服接受。
                        </p>
                      ) : null}
                      <button
                        className="studio-button studio-button--danger"
                        aria-label="结束会话"
                        type="button"
                        onClick={() => setConfirmation('close')}
                      >
                        结束会话
                      </button>
                    </>
                  ) : null}
                  {operations.capabilities.lead && c.status !== 'CLOSED' ? (
                    <button
                      className="studio-button"
                      type="button"
                      onClick={() => setConfirmation('reassign')}
                    >
                      重新分配
                    </button>
                  ) : null}
                </div>
              </header>
              <div className="support-message-list" aria-label="当前会话消息">
                {c.messages.map((m) => (
                  <article className={'support-message support-message--' + m.kind} key={m.id}>
                    <small>
                      {m.kind === 'note'
                        ? '内部备注 · 不发给用户'
                        : m.kind === 'customer'
                          ? '关联用户消息'
                          : '客服回复 · 正式隔离业务记录'}{' '}
                      · {m.author}
                    </small>
                    <p>{m.text}</p>
                    <time>{new Date(m.at).toLocaleTimeString('zh-CN')}</time>
                  </article>
                ))}
                {!c.messages.length ? <p>领取后才可查看会话正文。</p> : null}
              </div>
              <form
                className={'support-composer' + (note ? ' support-composer--note' : '')}
                onSubmit={(e) => {
                  e.preventDefault();
                  void operationsCommand({ action: note ? 'note' : 'reply', id: c.id, text: draft })
                    .then(() => setDrafts((previous) => ({ ...previous, [key]: '' })))
                    .catch(() => undefined);
                }}
              >
                <div className="preview-tabs">
                  <button
                    className="studio-button"
                    type="button"
                    aria-pressed={!note}
                    onClick={() => setNote(false)}
                  >
                    回复用户
                  </button>
                  <button
                    className="studio-button"
                    type="button"
                    aria-pressed={note}
                    onClick={() => setNote(true)}
                  >
                    内部备注（不发用户）
                  </button>
                </div>
                <label>
                  {note ? '内部备注' : '会话回复'}
                  <textarea
                    aria-label="客服输入"
                    aria-describedby={!writable ? 'support-write-disabled-reason' : undefined}
                    disabled={!writable}
                    value={draft}
                    maxLength={2000}
                    onChange={(e) =>
                      setDrafts((previous) => ({ ...previous, [key]: e.target.value }))
                    }
                  />
                </label>
                <button
                  className="studio-button studio-button--primary"
                  disabled={!writable || !draft.trim() || status.state === 'saving'}
                  aria-describedby={
                    !writable
                      ? 'support-write-disabled-reason'
                      : !draft.trim()
                        ? 'support-draft-disabled-reason'
                        : undefined
                  }
                  type="submit"
                >
                  {note ? '保存内部备注' : '发送客服回复'}
                </button>
                {writable && !draft.trim() ? (
                  <p id="support-draft-disabled-reason" className="disabled-reason">
                    {note ? '填写内部备注后可保存。' : '填写会话回复后可发送。'}
                  </p>
                ) : null}
                {!writable ? (
                  <p role="status" id="support-write-disabled-reason" className="disabled-reason">
                    {c.status === 'CLOSED'
                      ? '已结束会话只读。'
                      : assigned
                        ? '当前身份没有服务操作权限。'
                        : '当前会话未分配给我，仅显示授权范围。'}
                  </p>
                ) : null}
              </form>
            </>
          ) : (
            <div className="support-empty">
              <h2>选择一个会话</h2>
              <p>先从队列领取，再答复或添加内部备注。</p>
            </div>
          )}
        </section>
        <aside className="support-summary">
          <h2>必要用户摘要</h2>
          {c ? (
            <>
              <strong>{c.userName}</strong>
              <p>用户号：{c.userNumber}</p>
              <p>账号状态：{c.accountStatus}</p>
              <p>不加载完整画像、测评答案、余额、全量财务、无关订单或管理员资料。</p>
              <details>
                <summary>会话交接记录</summary>
                <ol>
                  {c.history.map((h, i) => (
                    <li key={i}>
                      {h.action} · {h.actor}
                    </li>
                  ))}
                </ol>
              </details>
            </>
          ) : (
            <p>选中会话后，显示处理当前问题所需的账号信息。</p>
          )}
        </aside>
      </div>
      {confirmation && c ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={confirmation === 'close' ? '结束会话确认' : '重新分配确认'}
          className="preview-confirm"
        >
          <h2>{confirmation === 'close' ? '结束会话' : '重新分配会话'}</h2>
          <p>
            {c.id} · {c.userNumber} · 正式隔离业务记录
          </p>
          {confirmation === 'reassign' ? (
            <label>
              接收客服
              <select
                aria-label="重新分配客服"
                value={target || seats[0]?.id || ''}
                onChange={(e) => setTarget(e.target.value)}
              >
                {seats.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label>
            操作原因
            <textarea
              aria-label="会话操作原因"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <button
            className={
              confirmation === 'close'
                ? 'studio-button studio-button--danger'
                : 'studio-button studio-button--primary'
            }
            type="button"
            disabled={!reason.trim() || status.state === 'saving'}
            onClick={() =>
              void operationsCommand({
                action: confirmation,
                id: c.id,
                ...(confirmation === 'reassign' ? { target } : {}),
                text: reason,
                confirmed: true,
              })
                .then(() => {
                  setConfirmation(null);
                  setReason('');
                })
                .catch(() => undefined)
            }
          >
            确认本地操作
          </button>
          <button
            className="studio-button studio-button--tertiary"
            type="button"
            onClick={() => setConfirmation(null)}
          >
            取消
          </button>
        </div>
      ) : null}
    </div>
  );
}
