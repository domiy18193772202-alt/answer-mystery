'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { attemptRecordDtoSchema, type AttemptRecordDto } from '@answer-mystery/schemas';
import {
  parsePublishedDefinitionResponse,
  runtimeWorldFromCatalog,
  type PublishedClientDefinition,
} from '../_lib/published-client';
import { ResultRevealScreen, ResultScreen } from '../_components/result/result-screens';

export function StudioPreviewFrame({ studioOrigin }: { studioOrigin: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<{
    definition: PublishedClientDefinition;
    record: AttemptRecordDto;
    screen: 'reveal' | 'result';
    reducedMotion: boolean;
    nonce: number;
  } | null>(null);
  const [error, setError] = useState('');
  const [recordOpen, setRecordOpen] = useState(false);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (
        event.origin !== studioOrigin ||
        event.source !== window.parent ||
        !event.data ||
        event.data.kind !== 'studio-preview-render'
      )
        return;
      try {
        const value = event.data.preview;
        if (value?.kind !== 'studio-experience-preview' || value.readOnly !== true)
          throw new Error('这份内容暂时无法预览。');
        const definition = parsePublishedDefinitionResponse({
          ok: true,
          definition: value.definition,
        });
        const record = attemptRecordDtoSchema.parse(value.record);
        if (!definition || !record.result?.experience || record.testId !== definition.test.id)
          throw new Error('预览内容不完整，请返回上一步检查后重试。');
        setPreview({
          definition,
          record,
          screen: event.data.screen === 'reveal' ? 'reveal' : 'result',
          reducedMotion: event.data.reducedMotion === true,
          nonce: Number(event.data.nonce) || 0,
        });
        setError('');
      } catch (error) {
        setError(error instanceof Error ? error.message : '预览校验失败');
      }
    };
    window.addEventListener('message', receive);
    window.parent.postMessage({ kind: 'studio-preview-ready' }, studioOrigin);
    return () => window.removeEventListener('message', receive);
  }, [studioOrigin]);
  if (!preview)
    return (
      <main className="studio-preview-waiting">
        <h1>内容只读预览</h1>
        <p>{error || '等待运营后台发送草稿预览。'}</p>
      </main>
    );
  const { definition, record } = preview;
  const world = runtimeWorldFromCatalog({
    ...definition,
    questionCount: definition.questions.length,
    availability: 'available',
  });
  return (
    <div
      className={
        preview.reducedMotion ? 'studio-preview-root motion-reduced' : 'studio-preview-root'
      }
    >
      <aside className="studio-preview-banner">
        <strong>草稿 · 只读预览</strong>
        <span>仅用于检查显示效果 · 不会保存为用户记录</span>
        {preview.screen === 'result' ? (
          <button type="button" onClick={() => setRecordOpen((value) => !value)}>
            {recordOpen ? '收起示例回答' : '查看示例回答'}
          </button>
        ) : null}
      </aside>
      {error ? <p role="alert">{error}</p> : null}
      {preview.screen === 'reveal' ? (
        <ResultRevealScreen
          autoComplete={false}
          key={`${record.result!.characterId}-${preview.nonce}-${preview.reducedMotion}`}
          result={record.result!}
          world={world}
          reducedMotion={preview.reducedMotion}
          onComplete={() =>
            setPreview((current) => (current ? { ...current, screen: 'result' } : current))
          }
        />
      ) : (
        <ResultScreen
          previewOnly
          answers={record.answers}
          result={record.result!}
          definition={definition}
          world={world}
          recordOpen={recordOpen}
          onToggleRecord={() => setRecordOpen((value) => !value)}
          onHome={() => router.push('/worlds')}
          onSave={() => undefined}
          onMystery={() => undefined}
          onCollection={() => undefined}
          onRetake={() => undefined}
          saved={false}
          claimedFromGuest={false}
          accountSaveEnabled={false}
        />
      )}
    </div>
  );
}
