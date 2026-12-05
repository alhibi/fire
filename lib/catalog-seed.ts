import { after } from 'next/server';
import { catalogSeedDone, claimCatalogSeed, markCatalogSeedDone } from './catalog';
import { syncCatalogSource } from './catalog-sync';
import { SOURCE_IDS } from './sources';
import type { SourceId } from './types';

/**
 * Seed each publisher's sitemap once, independently.
 *
 * The old single marker meant a crawl that died halfway — a network failure or
 * the daily row budget running out — left one publisher permanently out of the
 * catalog. Per-source completion markers make the seed resumable: the next
 * request picks up whichever source is still missing, and a source is only
 * marked done after its whole sitemap has been stored.
 *
 * World pages call this too, not just /api/catalog: the archive is read
 * straight from D1, so a page must be able to start the crawl even when the
 * reader never presses "load more".
 */
export async function ensureCatalogSeeded(): Promise<void> {
  const pending: SourceId[] = [];
  for (const source of SOURCE_IDS) {
    if (await catalogSeedDone(source)) continue;
    if (await claimCatalogSeed(source)) pending.push(source);
  }
  if (!pending.length) return;

  const seed = async () => {
    for (const source of pending) {
      try {
        await syncCatalogSource(source);
        await markCatalogSeedDone(source);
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
