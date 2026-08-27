'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  parsePublishedCatalogResponse,
  runtimeWorldFromCatalog,
  sortRuntimeWorlds,
  type RuntimeWorld,
} from './published-client';

export interface PublishedCatalogState {
  readonly worlds: readonly RuntimeWorld[];
  readonly loading: boolean;
  readonly error: string | null;
  readonly retry: () => void;
}

export function usePublishedCatalog(): PublishedCatalogState {
  const [worlds, setWorlds] = useState<readonly RuntimeWorld[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [requestVersion, setRequestVersion] = useState(0);
  const retry = useCallback(() => {
    setLoading(true);
    setError(null);
    setRequestVersion((value) => value + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/public/catalog', {
      cache: 'no-store',
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('published catalog unavailable');
        const parsed = parsePublishedCatalogResponse((await response.json()) as unknown);
        if (!parsed || parsed.length === 0) throw new Error('published catalog invalid');
        setWorlds(
          sortRuntimeWorlds(parsed.map((entry, index) => runtimeWorldFromCatalog(entry, index))),
        );
        setError(null);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setWorlds([]);
        setError(reason instanceof Error ? reason.message : 'published catalog unavailable');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [requestVersion]);

  return { worlds, loading, error, retry };
}
