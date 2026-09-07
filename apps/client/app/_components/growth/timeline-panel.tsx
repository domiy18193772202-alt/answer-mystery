'use client';

import { useEffect, useRef, useState } from 'react';
import type { ProfileTimelinePageResponse } from '@answer-mystery/schemas';
import { displayDate, growthErrorMessage, growthRequest } from '../../_lib/growth-client';
import { Eyebrow } from '../shared/client-ui';

const checkpointCopy = {
  RESULT_COMPLETED: '新结果更新了你的阶段观察',
  CLAIM_RECONCILIATION: '游客历史已经连续保存到账号档案',
  LEGACY_BASELINE: '根据已有历史，形成第一份阶段记录',
  RECONCILIATION: '系统补齐了一份真实缺失的阶段记录',
} as const;
const changeCopy = {
  NO_MATERIAL_CHANGE: '长期档案暂时没有足够明显的变化',
  SMALL_CHANGE: '长期档案出现小幅变化',
  NOTABLE_CHANGE: '长期档案出现较明显变化',
} as const;

export function TimelinePanel({
  onNavigate,
  full = false,
}: {
  onNavigate: (path: string) => void;
  full?: boolean;
}) {
  const [events, setEvents] = useState<ProfileTimelinePageResponse['events']>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const initial = useRef<Promise<ProfileTimelinePageResponse> | null>(null);
  useEffect(() => {
    let cancelled = false;
    initial.current ??= growthRequest<ProfileTimelinePageResponse>(
      `/api/me/timeline?limit=${full ? 12 : 6}`,
    );
    void initial.current
      .then((page) => {
        if (!cancelled) {
          setEvents(page.events);
          setNextCursor(page.nextCursor);
          setError('');
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(growthErrorMessage(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [full]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await growthRequest<ProfileTimelinePageResponse>(
        `/api/me/timeline?limit=12&cursor=${encodeURIComponent(nextCursor)}`,
      );
      setEvents((current) => [
        ...current,
        ...page.events.filter((event) => !current.some((item) => item.id === event.id)),
      ]);
      setNextCursor(page.nextCursor);
      setError('');
    } catch (cause) {
      setError(growthErrorMessage(cause));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section className="gate8-timeline" aria-labelledby="profile-timeline-heading">
      <div className="growth-section-heading">
        <div>
          <Eyebrow>长期记录 / TIMELINE</Eyebrow>
          <h2 id="profile-timeline-heading">每一步都来自真实留下的记录</h2>
        </div>
        {!full ? (
          <a
            href="/my-mystery/timeline"
            onClick={(event) => {
              event.preventDefault();
              onNavigate('/my-mystery/timeline');
            }}
          >
            查看完整时间线
          </a>
        ) : null}
      </div>
      <p>这里按完成时间保留每次探索，也会标出阶段观察真正形成或变化的时间。</p>
      {loading ? <p role="status">正在读取时间线…</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {!loading && !events.length ? (
        <div className="growth-empty">
          <h3>时间线还没有记录</h3>
          <p>完成并保存一次探索后，这里会按时间保留你的结果；再次测试也不会覆盖旧记录。</p>
          <button className="secondary-cta" onClick={() => onNavigate('/worlds')} type="button">
            去选择秘境
          </button>
        </div>
      ) : null}
      <ol className="gate8-timeline__list">
        {events.map((event) => (
          <li key={event.id}>
            <time dateTime={event.occurredAt}>{displayDate(event.occurredAt)}</time>
            {event.type === 'TEST_COMPLETED' || event.type === 'RETAKE' ? (
              <div>
                <span>{event.type === 'RETAKE' ? '复测记录' : '探索完成'}</span>
                <h3>
                  {event.type === 'RETAKE' ? '再次完成' : '完成'}「{event.worldName}」
                </h3>
                <p>
                  获得：{event.identityName}
                  {event.profileChange ? ` · ${changeCopy[event.profileChange]}` : ''}
                </p>
                <a
                  href={event.resultPath}
                  onClick={(click) => {
                    click.preventDefault();
                    onNavigate(event.resultPath);
                  }}
                >
                  查看当时的结果
                </a>
              </div>
            ) : event.type === 'PROFILE_CHECKPOINT' ? (
              <div>
                <span>阶段记录</span>
                <h3>{checkpointCopy[event.reason]}</h3>
                <p>
                  {event.legacyBaseline
                    ? '这是阶段变化功能启用后，根据已有历史形成的第一份记录；不会假装它更早就存在。'
                    : changeCopy[event.overallChange]}
                </p>
              </div>
            ) : event.type === 'CLAIM_CONTINUITY' ? (
              <div>
                <span>档案连续性</span>
                <h3>访客历史已保存到账户</h3>
                <p>连续保留 {event.claimedAttemptCount} 次探索；注册前的结果没有被改写。</p>
              </div>
            ) : null}
          </li>
        ))}
      </ol>
      {full && nextCursor ? (
        <button
          type="button"
          className="secondary-cta"
          disabled={loadingMore}
          onClick={() => void loadMore()}
        >
          {loadingMore ? '正在读取更早记录…' : '读取更早记录'}
        </button>
      ) : null}
    </section>
  );
}
