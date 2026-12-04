'use client';

import { useCallback, useEffect, useState } from 'react';
import { refreshFeed } from './clientFeed';
import { cacheFeedSnapshot, readCachedFeed } from './offline';
import type { FeedSnapshot, SourceId } from './types';

export function useWorldFeed(source: SourceId, initial: FeedSnapshot | null) {
  const [snapshot, setSnapshot] = useState<FeedSnapshot | null>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError(false);
    try {
      const next = await refreshFeed(source);
      setSnapshot(next);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, [source]);

  useEffect(() => {
    if (initial) {
      cacheFeedSnapshot(initial);
      return;
    }
    const cached = readCachedFeed(source);
    if (cached) {
      setSnapshot(cached);
      return;
    }
    void refresh();
  }, [initial, source, refresh]);

  /* balanced background sync: refresh a stale snapshot when the tab wakes up */
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (!snapshot) return;
      if (Date.now() - snapshot.fetchedAt > 15 * 60 * 1000) void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [snapshot, refresh]);

  return { snapshot, busy, error, refresh };
}
