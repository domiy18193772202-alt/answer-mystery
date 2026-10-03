'use client';

import type { StudioCommandInput } from '@answer-mystery/schemas';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { OperationStatus, StudioLiveState } from './studio-live-types';
import type { OperationsState, OperationsCommand } from '@answer-mystery/domain/studio-authoring';
import type { ReviewAccountKey } from '../review-accounts';

interface StudioLiveContextValue {
  readonly data: StudioLiveState | null;
  readonly loading: boolean;
  readonly authenticated: boolean;
  readonly status: OperationStatus;
  readonly lastResult: unknown;
  readonly loginMode: 'identity' | 'local' | 'disabled';
  readonly operations: OperationsState | null;
  operationsCommand(
    value: Omit<OperationsCommand, 'requestId' | 'expectedRevision'> & {
      expectedRevision?: number;
    },
  ): Promise<void>;
  reviewLogin(account: ReviewAccountKey): Promise<void>;
  refreshOperations(): Promise<void>;
  login(): Promise<void>;
  logout(): Promise<void>;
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

async function readOperations(): Promise<OperationsState> {
  const path = window.location.pathname;
  const query = new URLSearchParams(window.location.search);
  const focus = new URLSearchParams();
  if (path.startsWith('/users/user/'))
    focus.set('userId', decodeURIComponent(path.slice('/users/user/'.length)));
  else if (path.startsWith('/orders/'))
    focus.set('orderId', decodeURIComponent(path.slice('/orders/'.length)));
  else if (path.startsWith('/payments') && query.get('order'))
    focus.set('orderId', query.get('order')!);
  else if (path === '/support' && query.get('conversation'))
    focus.set('conversationId', query.get('conversation')!);
  const result = await responseJson(
    await fetch('/api/studio/operations-v2' + (focus.size ? '?' + focus.toString() : ''), {
      cache: 'no-store',
    }),
    '读取正式业务记录',
  );
  return result.operations as OperationsState;
}

export function StudioLiveProvider({ children }: { readonly children: ReactNode }) {
  const [data, setData] = useState<StudioLiveState | null>(null);
  const [operations, setOperations] = useState<OperationsState | null>(null);
  const operationsBusy = useRef(false);
  const commandBusy = useRef(false);
  const [loading, setLoading] = useState(true);
  const [loginMode, setLoginMode] = useState<'identity' | 'local' | 'disabled'>('disabled');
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
        setOperations(null);
        return;
      }
      const value = (await responseJson(response, action)) as unknown as StudioLiveState;
      setAuthenticated(true);
      setData(value);
      if (value.operationsV2Enabled) {
        setOperations(await readOperations());
      } else setOperations(null);
    } catch (error) {
      setStatus({
        state: 'error',
        message: '这部分数据暂时没有加载成功。请重新加载。',
        diagnostic: requestDiagnostic(error, action),
      });
      throw error;
    }
  }, []);

  const reviewLogin = useCallback(async (account: ReviewAccountKey) => {
    const result = await responseJson(
      await fetch('/api/studio/review-session', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ account }),
      }),
      '切换本地评审岗位',
    );
    window.location.assign(String(result.home));
  }, []);
  const refreshOperations = useCallback(async () => {
    if (operationsBusy.current) return;
    setOperations(await readOperations());
  }, []);
  const operationsCommand = useCallback(
    async (
      input: Omit<OperationsCommand, 'requestId' | 'expectedRevision'> & {
        expectedRevision?: number;
      },
    ) => {
      if (!operations || operationsBusy.current) return;
      operationsBusy.current = true;
      setStatus({ state: 'saving', message: '正在保存业务记录…' });
      try {
        await responseJson(
          await fetch('/api/studio/operations-v2', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              ...input,
              requestId: crypto.randomUUID(),
              expectedRevision:
                input.expectedRevision ??
                (input.action === 'saveTier'
                  ? input.tier?.revision
                  : input.action === 'savePlan'
                    ? operations.plans.find((p) => p.id === input.plan?.id)?.revision
                    : ['adjustMember', 'revokeMember'].includes(input.action)
                      ? operations.memberships.find((m) => m.userId === input.id)?.revision
                      : input.action === 'submitContent'
                        ? data?.snapshot.tests.find((t) => t.id === input.id)?.revision
                        : (operations.conversations.find((c) => c.id === input.id)?.revision ??
                          operations.refunds.find((r) => r.id === input.id)?.revision ??
                          operations.paymentChannels.find((c) => c.provider === input.id)
                            ?.revision)) ??
                0,
            }),
          }),
          '正式隔离业务记录',
        );
        setOperations(await readOperations());
        setStatus({ state: 'saved', message: '业务记录已保存。' });
      } catch (error) {
        setStatus({
          state: 'error',
          message: error instanceof Error ? error.message : '操作未完成。',
          diagnostic: requestDiagnostic(error, '正式隔离业务记录'),
        });
        throw error;
      } finally {
        operationsBusy.current = false;
      }
    },
    [operations, data],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void (async () => {
        const entry = await responseJson(
          await fetch('/api/studio/identity', { cache: 'no-store' }),
          '读取登录入口',
        );
        setLoginMode(
          entry.mode === 'identity' ? 'identity' : entry.mode === 'local' ? 'local' : 'disabled',
        );
        const assertion = new URLSearchParams(window.location.hash.slice(1)).get('assertion');
        if (assertion) {
          window.history.replaceState(null, '', '/login');
          await responseJson(
            await fetch('/api/studio/identity', {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({ assertion }),
            }),
            '验证管理员身份',
          );
          window.history.replaceState(null, '', '/');
        }
        await refresh();
      })()
        .catch(() => setStatus({ state: 'error', message: '暂时无法验证登录入口，请刷新后重试。' }))
        .finally(() => setLoading(false));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refresh]);

  const login = useCallback(async () => {
    const action = 'POST /api/studio/session';
    setStatus({ state: 'saving', message: '正在进入本地审阅工作台…' });
    try {
      if (loginMode === 'identity') {
        const entry = await responseJson(
          await fetch('/api/studio/identity?start=true', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: '{}',
          }),
          '开始身份验证',
        );
        window.location.assign(String(entry.redirectUrl));
        return;
      }
      if (loginMode !== 'local') throw new Error('身份入口尚未配置');
      await responseJson(
        await fetch('/api/studio/session', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: '{}',
        }),
        action,
      );
      await refresh();
      setStatus({ state: 'saved', message: '已进入本地审阅工作台。' });
    } catch (error) {
      setStatus({
        state: 'error',
        message: '暂时无法登录后台，请重试或联系负责人。',
        diagnostic: requestDiagnostic(error, action),
      });
    }
  }, [refresh, loginMode]);

  const logout = useCallback(async () => {
    try {
      await responseJson(await fetch('/api/studio/session', { method: 'DELETE' }), '退出后台');
      setData(null);
      setOperations(null);
      setAuthenticated(false);
      setStatus({ state: 'idle', message: '' });
    } catch {
      setStatus({ state: 'error', message: '退出未完成，请重试。' });
    }
  }, []);

  const command = useCallback(
    async (value: StudioCommandInput) => {
      if (commandBusy.current) throw new Error('上一项保存还未完成，请稍候。');
      commandBusy.current = true;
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
        setStatus({ state: 'saved', message: '已保存，当前数据已更新。' });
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
      } finally {
        commandBusy.current = false;
      }
    },
    [refresh],
  );

  const value = useMemo<StudioLiveContextValue>(
    () => ({
      data,
      operations,
      operationsCommand,
      reviewLogin,
      refreshOperations,
      loading,
      authenticated,
      status,
      lastResult,
      login,
      loginMode,
      logout,
      refresh,
      command,
      clearStatus: () => setStatus({ state: 'idle', message: '' }),
    }),
    [
      authenticated,
      command,
      data,
      operations,
      operationsCommand,
      reviewLogin,
      refreshOperations,
      lastResult,
      loading,
      login,
      loginMode,
      logout,
      refresh,
      status,
    ],
  );

  return <StudioLiveContext.Provider value={value}>{children}</StudioLiveContext.Provider>;
}

export function useStudioLive(): StudioLiveContextValue {
  const value = useContext(StudioLiveContext);
  if (!value) throw new Error('useStudioLive must be used within StudioLiveProvider');
  return value;
}
