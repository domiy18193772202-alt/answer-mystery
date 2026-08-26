'use client';

import { useCallback, useEffect, useState } from 'react';
import { WORLDS } from '../_components/client-contract';
import {
  canonicalCatalogEntry,
  parsePublishedCatalogResponse,
  runtimeWorldFromCatalog,
  sortRuntimeWorlds,
  type RuntimeWorld,
} from './published-client';

function legacyFallbackWorlds(): readonly RuntimeWorld[] {
  // Development-only fallback when the published catalog endpoint is unreachable.
  // Three Kingdoms is the canonical read-only adapter; RPG is the only still-unreleased
  // world kept as an explicit forming placeholder. Published worlds such as Greek Myth
  // are never listed here as unavailable, because their source of truth is the catalog.
  const canonical = runtimeWorldFromCatalog(canonicalCatalogEntry(), 0);
  return [
    canonical,
    {
      ...WORLDS.rpg,
      slug: 'rpg',
      testSlug: null,
      longDescription: WORLDS.rpg.description,
      available: false,
    },
  ];
}

export interface PublishedCatalogState {
  readonly worlds: readonly RuntimeWorld[];
  readonly loading: boolean;
  readonly fallback: boolean;
  readonly error: string | null;
  readonly retry: () => void;
}

export function usePublishedCatalog(): PublishedCatalogState {
  const [worlds, setWorlds] = useState<readonly RuntimeWorld[]>(legacyFallbackWorlds);
  const [loading, setLoading] = useState(true);
  const [fallback, setFallback] = useState(true);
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
        setFallback(false);
        setError(null);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setWorlds(legacyFallbackWorlds());
        setFallback(true);
        setError(reason instanceof Error ? reason.message : 'published catalog unavailable');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [requestVersion]);

  return { worlds, loading, fallback, error, retry };
}
