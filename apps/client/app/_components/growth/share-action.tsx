'use client';
import { useRef, useState } from 'react';
import type { ShareCreateInput } from '@answer-mystery/schemas';
import { growthErrorMessage, growthRequest } from '../../_lib/growth-client';

type ShareTarget =
  | Omit<Extract<ShareCreateInput, { kind: 'PRODUCT' }>, 'requestId'>
  | Omit<Extract<ShareCreateInput, { kind: 'WORLD' }>, 'requestId'>
  | Omit<Extract<ShareCreateInput, { kind: 'RESULT' }>, 'requestId'>
  | Omit<Extract<ShareCreateInput, { kind: 'IDENTITY' }>, 'requestId'>
  | Omit<Extract<ShareCreateInput, { kind: 'PROFILE' }>, 'requestId'>;
export function ShareAction({
  target,
  label = '分享我的身份',
}: {
  target: ShareTarget;
  label?: string;
}) {
  const [path, setPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const requestId = useRef<string | null>(null);
  const create = async () => {
    setBusy(true);
    setMessage('');
    requestId.current ??= crypto.randomUUID();
    try {
      const result = await growthRequest<{ path: string }>('/api/share', {
        ...target,
        requestId: requestId.current,
      });
      setPath(result.path);
    } catch (error) {
      setMessage(growthErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="growth-share-action">
      <button type="button" className="secondary-cta" disabled={busy} onClick={() => void create()}>
        {busy ? '正在生成分享链接…' : label}
      </button>
      {path ? (
        <div className="growth-share-link">
          <label>
            公开分享链接
            <input
              aria-label="公开分享链接"
              readOnly
              value={`${typeof window === 'undefined' ? '' : window.location.origin}${path}`}
            />
          </label>
          <div className="growth-inline-actions">
            <a href={path}>查看分享页</a>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard
                  .writeText(`${window.location.origin}${path}`)
                  .then(() => setMessage('分享链接已复制。'))
                  .catch(() => setMessage('无法自动复制，请选中链接后复制。'));
              }}
            >
              复制链接
            </button>
          </div>
          <small>
            {target.kind === 'PROFILE'
              ? '只展示创建链接时固定下来的公开阶段摘要，不包含答案、完整私人档案、账号或商业信息。之后的探索不会改写这条旧分享。'
              : '只展示这次身份的公开摘要，不包含答案、完整画像或账号信息。'}
          </small>
        </div>
      ) : null}
      {message ? <p role="status">{message}</p> : null}
    </div>
  );
}
