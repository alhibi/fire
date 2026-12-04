import {
  countArchiveRemaining,
  listArchiveCandidates,
  markArchiveAttempt,
  rememberArticle,
} from './catalog';
import { extractArticle } from './extract';

/**
 * Fill the catalog's full-text archive in bounded batches.
 *
 * A sitemap gives us thousands of URLs but no prose. Fetching them all at once
 * would exhaust workers, memory and D1 storage, so this worker walks a few at a
 * time and records an attempt even when the publisher no longer serves a page.
 * Failures stop after three attempts; successes are indexed by the FTS trigger
 * inside rememberArticle.
 */

const CONCURRENCY = 3;

export interface ArchiveBatchResult {
  attempted: number;
  archived: number;
  failed: number;
  remaining: number;
}

export async function archiveCatalogBatch(
  options: { limit?: number; url?: string } = {},
): Promise<ArchiveBatchResult> {
  const limit = Math.max(1, Math.min(Number(options.limit) || 8, 20));
  const candidates = await listArchiveCandidates(limit, options.url);

  let cursor = 0;
  let archived = 0;
  let failed = 0;

  const worker = async () => {
    while (true) {
      const index = cursor;
      cursor += 1;
      const candidate = candidates[index];
      if (!candidate) return;

      try {
        const result = await extractArticle(candidate.url);
        if (result.ok && result.article && (await rememberArticle(result.article))) {
          archived += 1;
        } else {
          failed += 1;
          await markArchiveAttempt(candidate.id);
        }
      } catch {
        failed += 1;
        await markArchiveAttempt(candidate.id);
      }
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, candidates.length) }, () => worker()),
  );

  return {
    attempted: candidates.length,
    archived,
    failed,
    remaining: await countArchiveRemaining(),
  };
}
