'use client';

import type { StudioCommandInput } from '@answer-mystery/schemas';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { OperationStatus, StudioLiveState } from './studio-live-types';

interface StudioLiveContextValue {
  readonly data: StudioLiveState | null;
  readonly loading: boolean;
  readonly authenticated: boolean;
  readonly status: OperationStatus;
  readonly lastResult: unknown;
  login(): Promise<void>;
  refresh(): Promise<void>;
  command(value: StudioCommandInput): Promise<unknown>;
  clearStatus(): void;
}

const StudioLiveContext = createContext<StudioLiveContextValue | null>(null);

async function responseJson(response: Response): Promise<Record<string, unknown>> {
  const value = (await response.json()) as Record<string, unknown>;
  if (!response.ok) {
    const error = new Error(
      typeof value.message === 'string' ? value.message : '请求失败',
    ) as Error & {
      code?: string;
      details?: unknown;
    };
    error.code = typeof value.code === 'string' ? value.code : undefined;
    error.details = value.details;
    throw error;
  }
  return value;
}

export function StudioLiveProvider({ children }: { readonly children: ReactNode }) {
  const [data, setData] = useState<StudioLiveState | null>(null);
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [lastResult, setLastResult] = useState<unknown>(null);
  const [status, setStatus] = useState<OperationStatus>({ state: 'idle', message: '' });

  const refresh = useCallback(async () => {
    const response = await fetch('/api/studio/state', { cache: 'no-store' });
    if (response.status === 401) {
      setAuthenticated(false);
      setData(null);
      return;
    }
    const value = (await responseJson(response)) as unknown as StudioLiveState;
    setAuthenticated(true);
    setData(value);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh().finally(() => setLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const login = useCallback(async () => {
    setStatus({ state: 'saving', message: '正在建立安全的开发管理员会话…' });
    try {
      await responseJson(
        await fetch('/api/studio/session', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        }),
      );
      setAuthenticated(true);
      await refresh();
      setStatus({ state: 'saved', message: '开发管理员会话已建立。' });
    } catch (error) {
      setStatus({ state: 'error', message: error instanceof Error ? error.message : '登录失败。' });
    }
  }, [refresh]);

  const command = useCallback(
    async (value: StudioCommandInput) => {
      setStatus({ state: 'saving', message: '正在保存到 PostgreSQL…' });
      try {
        const response = await fetch('/api/studio/commands', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(value),
        });
        const payload = await responseJson(response);
        setLastResult(payload.result);
        await refresh();
        setStatus({ state: 'saved', message: '已保存，数据库修订号已更新。' });
        return payload.result;
      } catch (error) {
        const typed = error as Error & { code?: string };
        setStatus({
          state: typed.code === 'EDIT_CONFLICT' ? 'conflict' : 'error',
          message: typed.message,
        });
        throw error;
      }
    },
    [refresh],
  );

  const value = useMemo<StudioLiveContextValue>(
    () => ({
      data,
      loading,
      authenticated,
      status,
      lastResult,
      login,
      refresh,
      command,
      clearStatus: () => setStatus({ state: 'idle', message: '' }),
    }),
    [authenticated, command, data, lastResult, loading, login, refresh, status],
  );

  return <StudioLiveContext.Provider value={value}>{children}</StudioLiveContext.Provider>;
}

export function useStudioLive(): StudioLiveContextValue {
  const value = useContext(StudioLiveContext);
  if (!value) throw new Error('useStudioLive must be used within StudioLiveProvider');
  return value;
}
