'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  userAttemptHistoryDtoSchema,
  userCollectionDtoSchema,
  type RuntimeSchema,
  type UserAttemptHistoryDto,
  type UserCollectionDto,
} from '@answer-mystery/schemas';

export interface ArchiveQueryState<T> {
  readonly data: T | null;
  readonly loading: boolean;
  readonly authenticated: boolean;
  readonly error: string | null;
  readonly retry: () => void;
}

function useArchiveQuery<T>(path: string, schema: RuntimeSchema<T>): ArchiveQueryState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setRequestVersion((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(path, {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.status === 401) {
          setAuthenticated(false);
          setData(null);
          return;
        }
        if (!response.ok) throw new Error('archive unavailable');
        const parsed = schema.safeParse((await response.json()) as unknown);
        if (!parsed.success) throw new Error('invalid archive response');
        setAuthenticated(true);
        setData(parsed.data);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setError(reason instanceof Error ? reason.message : 'archive unavailable');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [path, requestVersion, schema]);

  return { data, loading, authenticated, error, retry };
}

export function useUserAttemptHistory(): ArchiveQueryState<UserAttemptHistoryDto> {
  return useArchiveQuery('/api/me/attempts', userAttemptHistoryDtoSchema);
}

export function useUserCollection(): ArchiveQueryState<UserCollectionDto> {
  return useArchiveQuery('/api/me/collection', userCollectionDtoSchema);
}
