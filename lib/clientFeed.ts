'use client';

import { cacheFeedSnapshot } from './offline';
import type { FeedSnapshot, SourceId } from './types';

export async function refreshFeed(source: SourceId): Promise<FeedSnapshot> {
  const response = await fetch(`/api/feed?source=${source}&force=1`, { cache: 'no-store' });
  if (!response.ok) throw new Error('feed-unavailable');
  const snapshot = (await response.json()) as FeedSnapshot;
  if (!snapshot || !Array.isArray(snapshot.items) || snapshot.items.length === 0) {
    throw new Error('feed-empty');
  }
  cacheFeedSnapshot(snapshot);
  return snapshot;
}

export async function fetchArticle(url: string): Promise<Response> {
  return fetch('/api/article', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ url }),
    cache: 'no-store',
  });
}
