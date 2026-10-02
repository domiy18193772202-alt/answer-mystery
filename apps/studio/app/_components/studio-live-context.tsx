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

class StudioRequestError extends Error {
  constructor(
    message: string,
    readonly action: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = 'StudioRequestError';
  }
}

function requestDiagnostic(error: unknown, action: string) {
  return error instanceof StudioRequestError
    ? { action: error.action, status: error.status, code: error.code }
    : { action, status: 0, code: 'NETWORK_ERROR' };
}

async function responseJson(response: Response, action: string): Promise<Record<string, unknown>> {
  let value: unknown;
  try {
    value = await response.json();
  } catch {
    throw new StudioRequestError(
      '运营后台返回了无法读取的数据。',
      action,
      response.status,
      'INVALID_RESPONSE',
    );
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new StudioRequestError(
      '运营后台返回了无法读取的数据。',
      action,
      response.status,
      'INVALID_RESPONSE',
    );
  }
  const record = value as Record<string, unknown>;
  if (!response.ok) {
    throw new StudioRequestError(
      typeof record.message === 'string' ? record.message : '请求失败',
      action,
      response.status,
      typeof record.code === 'string' ? record.code : 'REQUEST_FAILED',
    );
  }
  return record;
}

export function StudioLiveProvider({ children }: { readonly children: ReactNode }) {
  const [data, setData] = useState<StudioLiveState | null>(null);
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [lastResult, setLastResult] = useState<unknown>(null);
  const [status, setStatus] = useState<OperationStatus>({ state: 'idle', message: '' });

  const refresh = useCallback(async () => {
    const action = 'GET /api/studio/state';
    try {
      const response = await fetch('/api/studio/state', { cache: 'no-store' });
      if (response.status === 401) {
        setAuthenticated(false);
        setData(null);
        return;
      }
      const value = (await responseJson(response, action)) as unknown as StudioLiveState;
      setAuthenticated(true);
      setData(value);
    } catch (error) {
      setStatus({
        state: 'error',
        message: '这部分数据暂时没有加载成功。请重新加载。',
        diagnostic: requestDiagnostic(error, action),
      });
      throw error;
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void refresh()
        .catch(() => undefined)
        .finally(() => setLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const login = useCallback(async () => {
    const action = 'POST /api/studio/session';
    setStatus({ state: 'saving', message: '正在进入本地审阅工作台…' });
    try {
      await responseJson(
        await fetch('/api/studio/session', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        }),
        action,
      );
      setAuthenticated(true);
      await refresh();
      setStatus({ state: 'saved', message: '已进入本地审阅工作台。' });
    } catch (error) {
      setStatus({
        state: 'error',
        message: '无法进入本地审阅工作台，请重试。',
        diagnostic: requestDiagnostic(error, action),
      });
    }
  }, [refresh]);

  const command = useCallback(
    async (value: StudioCommandInput) => {
      const action = `POST /api/studio/commands (${value.action})`;
      setStatus({ state: 'saving', message: '正在保存本次修改…' });
      try {
        const response = await fetch('/api/studio/commands', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(value),
        });
        const payload = await responseJson(response, action);
        setLastResult(payload.result);
        await refresh();
        setStatus({ state: 'saved', message: '已保存，本地数据已更新。' });
        return payload.result;
      } catch (error) {
        const diagnostic = requestDiagnostic(error, action);
        const conflict = diagnostic.code === 'EDIT_CONFLICT';
        setStatus({
          state: conflict ? 'conflict' : 'error',
          message:
            conflict && error instanceof Error
              ? error.message
              : diagnostic.code === 'PERMISSION_DENIED'
                ? '无权限访问：当前角色不能执行此操作。'
                : '这项保存暂时没有完成。请重新加载后重试。',
          diagnostic,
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
