'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  CommerceService,
  RewardLedgerService,
  StageProfileService,
} from '@answer-mystery/application';
import type {
  AccessDecision,
  ClientAnalyticsEventName,
  StageProfile,
} from '@answer-mystery/domain/growth';
import { ClientApiError, clientApiRequest } from './use-published-guest-attempt';
import { screenFromPath } from '../_components/client-contract';

export type ProfileResponse = { profile: StageProfile | null; authenticated: boolean };
export type RewardResponse = Awaited<ReturnType<RewardLedgerService['summary']>>;
export type CommerceCatalog = Awaited<ReturnType<CommerceService['catalog']>>;
export type EntitlementResponse = Awaited<ReturnType<CommerceService['account']>>;
export type CollectionResponse = Awaited<ReturnType<StageProfileService['collection']>>;
export type WorldAccessResponse = { entries: readonly (AccessDecision & { worldId: string })[] };

export function growthErrorMessage(error: unknown): string {
  if (error instanceof ClientApiError) {
    const messages: Record<string, string> = {
      authentication_required: '请先保存你的秘境，再查看能量与权益。',
      guest_session_unavailable: '访客会话已失效，请重新进入秘境。已保存的记录不会改变。',
      forbidden: '你没有查看或操作这项内容的权限。',
      not_found: '这项内容不存在，或不属于当前账号。',
      insufficient_energy: '秘境能量不足。本次兑换没有扣除任何能量。',
      entitlement_required: '需要对应权益才能进入这项体验。',
      order_conflict: '订单状态已经变化，请重新读取订单。',
      payment_pending: '付款结果尚在确认，请稍后重新读取。',
      payment_invalid: '付款验证未通过，未发放权益。',
      validation: '提交内容不符合要求，请检查后重试。',
      idempotency_conflict: '这次请求与已有记录不一致，请重新读取。',
      referral_conflict: '这位旅人已经有一个邀请来源，不会重复归因。',
      rate_limited: '操作有些频繁，请稍后再试。',
      provider_unavailable: '这项服务尚未开放，请稍后再试。',
      persistence_unavailable: '记录暂时无法读取，请稍后重试。',
    };
    return messages[error.code] ?? '服务暂时不可用，记录没有被改写。请稍后重试。';
  }
  return '连接暂时不可用，请稍后重试。';
}
export async function growthRequest<T>(path: string, body?: unknown): Promise<T> {
  return (await clientApiRequest(
    path,
    body === undefined ? undefined : { method: 'POST', body: JSON.stringify(body) },
  )) as T;
}
export async function ensureGrowthSession(): Promise<void> {
  const identity = await growthRequest<{ state: 'EMPTY' | 'GUEST' | 'AUTHENTICATED' }>(
    '/api/identity/status',
  );
  if (identity.state === 'EMPTY') await growthRequest('/api/guest/session', {});
}
export async function saveGuestMystery(requestId: string): Promise<void> {
  await growthRequest('/api/mock-auth/register', {});
  await growthRequest('/api/claim', { idempotencyKey: requestId });
}
export function useGrowthQuery<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [version, setVersion] = useState(0);
  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setErrorCode(null);
    setVersion((value) => value + 1);
  }, []);
  useEffect(() => {
    let cancelled = false;
    void growthRequest<T>(path)
      .then((result) => {
        if (!cancelled) {
          setData(result);
          setUnauthenticated(false);
        }
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setData(null);
        setErrorCode(reason instanceof ClientApiError ? reason.code : 'connection_failed');
        if (
          reason instanceof ClientApiError &&
          reason.code === 'authentication_required' &&
          reason.status === 401
        )
          setUnauthenticated(true);
        else setError(growthErrorMessage(reason));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [path, version]);
  return { data, error, errorCode, loading, unauthenticated, retry };
}
export async function recordPageEvent(
  name: ClientAnalyticsEventName,
  requestId: string,
  worldSlug?: string,
) {
  await ensureGrowthSession();
  await growthRequest('/api/analytics/events', {
    name,
    requestId,
    ...(worldSlug ? { worldSlug } : {}),
  });
}
export function GrowthPageEvents({
  path,
  worldSlug,
  resultReady,
  showSave,
}: {
  path: string;
  worldSlug?: string;
  resultReady: boolean;
  showSave: boolean;
}) {
  const eventRef = useRef<{ path: string; id: string } | null>(null);
  const sessionRef = useRef<Promise<void> | null>(null);
  useEffect(() => {
    if (path.startsWith('/s/')) return;
    const screen = screenFromPath(path);
    const name: ClientAnalyticsEventName | null =
      path === '/'
        ? 'landing_view'
        : path === '/worlds'
          ? 'world_list_view'
          : path.startsWith('/world/')
            ? 'world_view'
            : screen === 'result' && resultReady
              ? 'result_viewed'
              : screen === 'benefits'
                ? 'offer_viewed'
                : screen === 'mystery'
                  ? 'profile_viewed'
                  : screen === 'collection'
                    ? 'collection_viewed'
                    : null;
    if (!name) return;
    if (eventRef.current?.path !== path) eventRef.current = { path, id: crypto.randomUUID() };
    const requestId = eventRef.current.id;
    sessionRef.current ??= ensureGrowthSession();
    void sessionRef.current
      .then(async () => {
        await growthRequest('/api/analytics/events', {
          name,
          requestId,
          ...(worldSlug ? { worldSlug } : {}),
        });
        if (name === 'result_viewed' && showSave)
          await growthRequest('/api/analytics/events', {
            name: 'save_archive_cta_viewed',
            requestId: `${requestId}-save`,
            ...(worldSlug ? { worldSlug } : {}),
          });
      })
      .catch(() => {
        /* Optional view telemetry never blocks the guest journey; critical events are server-side. */
      });
  }, [path, worldSlug, resultReady, showSave]);
  return null;
}
export const profileConfidenceLabel: Record<StageProfile['profileConfidence'], string> = {
  LOW_OBSERVATION: '初次形成',
  GROWING: '正在丰富',
  MULTI_WORLD: '已有多个世界观察',
  ESTABLISHED: '画像逐渐稳定',
};
export const dimensionLabel: Record<string, string> = {
  socialEnergy: '社交能量',
  exploration: '探索倾向',
  decisionWarmth: '决策温度',
  structure: '结构偏好',
  risk: '风险倾向',
  dominance: '主导倾向',
  principle: '原则坚持',
  stress: '压力反应',
};
export function displayDate(at: string) {
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(new Date(at));
}
export const displayMoney = (cents: number) => `¥${(cents / 100).toFixed(2)}`;
