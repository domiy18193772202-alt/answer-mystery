'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { GenderPreference } from '@answer-mystery/domain';
import type { buildStudioExperiencePreview } from '@answer-mystery/application';
import { useStudioLive } from './studio-live-context';
import { EmptyState, FormField, PageHeader } from './studio-ui';

type Preview = ReturnType<typeof buildStudioExperiencePreview>;
export function WorldExperiencePreview() {
  const { data } = useStudioLive();
  const [testId, setTestId] = useState('');
  const [characterId, setCharacterId] = useState('');
  const [preference, setPreference] = useState<GenderPreference>('unrestricted');
  const [viewport, setViewport] = useState('375x812');
  const [screen, setScreen] = useState<'reveal' | 'result'>('result');
  const [reducedMotion, setReducedMotion] = useState(false);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [nonce, setNonce] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [focused, setFocused] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const clientOrigin = data?.clientOrigin;
  useEffect(() => {
    if (focused) previewDialog.current?.showModal();
  }, [focused]);
  useEffect(() => {
    if (!clientOrigin || !preview) return;
    const send = () =>
      frame.current?.contentWindow?.postMessage(
        { kind: 'studio-preview-render', preview, screen, reducedMotion, nonce },
        clientOrigin,
      );
    const ready = (event: MessageEvent) => {
      if (
        event.origin === clientOrigin &&
        event.source === frame.current?.contentWindow &&
        event.data?.kind === 'studio-preview-ready'
      )
        send();
    };
    window.addEventListener('message', ready);
    send();
    return () => window.removeEventListener('message', ready);
  }, [clientOrigin, preview, screen, reducedMotion, nonce]);
  if (!data) return null;
  const tests = data.snapshot.tests.filter((test) => test.experience);
  const selectedTest = tests.find((test) => test.id === testId) ?? tests[0];
  if (!selectedTest)
    return (
      <EmptyState
        title="没有可预览的完整内容"
        description="请先在测试编辑器保存世界体验说明、完整人物档案和真实素材，再打开用户端预览。"
      />
    );
  const ids = new Set(
    data.snapshot.testCharacters
      .filter((link) => link.testId === selectedTest.id)
      .map((link) => link.characterId),
  );
  const characters = data.snapshot.characters.filter((c) => ids.has(c.id) && c.profile);
  const selectedCharacter = characters.find((c) => c.id === characterId) ?? characters[0];
  const [width, height] = viewport.split('x').map(Number);
  const generate = async () => {
    if (!selectedCharacter) return;
    setBusy(true);
    setError('');
    try {
      const query = new URLSearchParams({
        testId: selectedTest.id,
        characterId: selectedCharacter.id,
        preference,
      });
      const response = await fetch(`/api/studio/preview?${query}`, { cache: 'no-store' });
      const payload = (await response.json()) as {
        ok?: boolean;
        preview?: Preview;
        message?: string;
      };
      if (!response.ok || !payload.preview)
        throw new Error(payload.message ?? '无法生成实际命中的示例。');
      setPreview(payload.preview);
      setNonce((n) => n + 1);
    } catch (error) {
      setError(error instanceof Error ? error.message : '预览失败');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="studio-page">
      <PageHeader
        eyebrow="内容预览"
        title="世界与人物预览"
        description="这里展示用户实际看到的揭晓与结果页面。示例会真实匹配所选人物；只读，不会产生用户、发布、游客归档、奖励或订单记录。"
      />
      <section className="studio-panel experience-preview-controls">
        <FormField label="世界 / 测试">
          <select
            aria-label="预览世界"
            value={selectedTest.id}
            onChange={(e) => {
              setTestId(e.target.value);
              setCharacterId('');
            }}
          >
            {tests.map((t) => (
              <option key={t.id} value={t.id}>
                {data.snapshot.worlds.find((w) => w.id === t.worldId)?.name} · {t.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="人物">
          <select
            aria-label="预览人物"
            value={selectedCharacter?.id ?? ''}
            onChange={(e) => setCharacterId(e.target.value)}
          >
            {characters.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} · {c.profile?.identityLine}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label="人物性别偏好">
          <select
            aria-label="预览性别偏好"
            value={preference}
            onChange={(e) => setPreference(e.target.value as GenderPreference)}
          >
            <option value="unrestricted">不限</option>
            <option value="preferMale">优先男性人物</option>
            <option value="preferFemale">优先女性人物</option>
          </select>
        </FormField>
        <FormField label="Viewport">
          <select
            aria-label="预览尺寸"
            value={viewport}
            onChange={(e) => setViewport(e.target.value)}
          >
            {['320x568', '375x812', '1280x720', '1440x900'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </FormField>
        <FormField label="页面">
          <select
            aria-label="预览页面"
            value={screen}
            onChange={(e) => {
              setScreen(e.target.value as typeof screen);
              setNonce((n) => n + 1);
            }}
          >
            <option value="reveal">揭晓页</option>
            <option value="result">结果页</option>
          </select>
        </FormField>
        <label>
          <input
            type="checkbox"
            checked={reducedMotion}
            onChange={(e) => setReducedMotion(e.target.checked)}
          />{' '}
          减少动态效果
        </label>
        <button
          type="button"
          className="studio-button studio-button--primary"
          disabled={busy || !selectedCharacter}
          onClick={() => void generate()}
        >
          {busy ? '正在寻找可用于预览的真实示例…' : '生成示例并打开预览'}
        </button>
        <button
          type="button"
          className="studio-button"
          disabled={!preview}
          onClick={() => setNonce((n) => n + 1)}
        >
          重新播放揭晓
        </button>
        <button
          type="button"
          className="studio-button"
          disabled={!preview}
          onClick={() => setFocused(true)}
        >
          全窗口预览
        </button>
        {error ? <p role="alert">{error}</p> : null}
        {preview ? (
          <p role="status">
            当前已加载：{preview.record.result?.displayName} · 草稿第 {preview.draftRevision}{' '}
            次修改。切换人物或偏好后需重新生成预览。
          </p>
        ) : (
          <p>生成示例后即可查看完整的揭晓与结果流程。预览内容仅供编辑时检查。</p>
        )}
      </section>
      {focused ? (
        createPortal(
          <dialog
            ref={previewDialog}
            className="studio-preview-dialog"
            aria-label="用户端全窗口预览"
            onClose={() => setFocused(false)}
          >
            <button
              type="button"
              className="studio-preview-exit"
              onClick={() => previewDialog.current?.close()}
            >
              返回编辑
            </button>
            <iframe
              ref={frame}
              title="用户实际看到的世界人物只读预览"
              src={`${data.clientOrigin}/studio-preview`}
            />
          </dialog>,
          document.body,
        )
      ) : (
        <div className="studio-preview-scroll">
          <iframe
            ref={frame}
            title="用户实际看到的世界人物只读预览"
            src={`${data.clientOrigin}/studio-preview`}
            style={{ width, height }}
          />
        </div>
      )}
    </div>
  );
}
