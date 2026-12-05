import type { FeedItem } from './types';

/**
 * Combining the two search sources without losing either one.
 *
 * The feed gives ranked metadata matches; the D1 catalog gives full-text
 * matches, including essays whose only match is inside the prose. Those two
 * sets are not interchangeable: filtering the catalog results through the
 * metadata scorer drops every body-only hit, which is exactly what the full
 * text index exists to find. The merge therefore trusts the catalog's own
 * ranking and only removes duplicates.
 */
export function mergeSearchResults(
  metaMatches: FeedItem[],
  archiveMatches: FeedItem[],
): { results: FeedItem[]; archiveIds: Set<string> } {
  const seen = new Set<string>();
  const results: FeedItem[] = [];
  const archiveIds = new Set<string>();

  for (const item of metaMatches) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    results.push(item);
  }

  for (const item of archiveMatches) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    archiveIds.add(item.id);
    results.push(item);
  }

  return { results, archiveIds };
}
