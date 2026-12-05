import { after } from 'next/server';
import { catalogSeedDone, claimCatalogSeed, markCatalogSeedDone } from './catalog';
import { syncCatalogSource } from './catalog-sync';
import { SOURCE_IDS } from './sources';
import type { SourceId } from './types';

/**
 * Discover each publisher's sitemap, independently and repeatedly.
 *
 * The old single marker meant a crawl that died halfway — a network failure or
 * the daily row budget running out — left one publisher permanently out of the
 * catalog. Per-source markers make the seed resumable: a source is only marked
 * done after its whole sitemap has been stored, and a claimed-but-unfinished
 * crawl is retried later.
 *
 * The marker carries a date, not a boolean: a completed crawl is trusted for a
 * week and then refreshed. Without that, an essay that left the feed before a
 * reader opened it could never enter the archive, and "the complete index"
 * would only ever describe the day the site was first deployed.
 *
 * World pages call this too, not just /api/catalog: the archive is read
 * straight from D1, so a page must be able to start the crawl even when the
 * reader never presses "load more".
 */
let checkedAt = 0;

export async function ensureCatalogSeeded(): Promise<void> {
  // Three marker reads on every page view add up; within a few minutes the
  // answer cannot change in any way that matters here.
  if (Date.now() - checkedAt < 5 * 60_000) return;
  checkedAt = Date.now();

  const pending: SourceId[] = [];
  for (const source of SOURCE_IDS) {
    if (await catalogSeedDone(source)) continue;
    if (await claimCatalogSeed(source)) pending.push(source);
  }
  if (!pending.length) return;

  const seed = async () => {
    for (const source of pending) {
      try {
        const result = await syncCatalogSource(source);
        // A partial crawl stores what it found but stays unmarked, so the
        // missing sitemap is retried within hours instead of a week.
        if (result.complete) await markCatalogSeedDone(source);
      } catch {
        /* the claim expires and a later request retries this source */
      }
    }
  };

  try {
    after(seed);
  } catch {
    void seed();
  }
}
