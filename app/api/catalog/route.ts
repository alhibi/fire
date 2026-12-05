import { after, NextResponse } from 'next/server';
import {
  catalogSeedDone,
  claimCatalogSeed,
  markCatalogSeedDone,
  recentCatalog,
  searchCatalog,
} from '@/lib/catalog';
import { getD1 } from '@/lib/cloud-d1';
import { scheduleArchiveBatch } from '@/lib/catalog-archive';
import { syncCatalogSource } from '@/lib/catalog-sync';
import { SOURCE_IDS, asSourceId } from '@/lib/sources';
import type { SourceId } from '@/lib/types';

export const dynamic = 'force-dynamic';

const headers = { 'cache-control': 'no-store' };

/**
 * Seed each publisher's sitemap once, independently.
 *
 * The old single marker meant a crawl that died halfway — a network failure or
 * the daily row budget running out — left one publisher (the last one, noema)
 * permanently out of the catalog. Per-source completion markers make the seed
 * resumable: the next request picks up whichever source is still missing, and a
 * source is only marked done after its whole sitemap has been stored.
 */
async function ensureSeeded(): Promise<void> {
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

async function respond(rawQuery: string, scope: string, limitValue: unknown) {
  // A fresh database has no catalog yet. Discover it once in the background;
  // later queries see the sitemap archive. Node has no D1, so local search never
  // pays for a sitemap crawl.
  if (await getD1()) {
    await ensureSeeded();
    // Bounded full-text backfill: one small batch per ten minutes.
    await scheduleArchiveBatch(10);
  }

  const source = asSourceId(scope);
  const limit = Math.max(1, Math.min(Number(limitValue) || 80, 200));
  const query = rawQuery.trim();
  const items = query
    ? await searchCatalog(query, source, limit)
    : await recentCatalog(source, limit);

  return NextResponse.json({ items, count: items.length }, { headers });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return respond(
    params.get('q') ?? '',
    params.get('scope') ?? 'all',
    params.get('limit'),
  );
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | { q?: unknown; scope?: unknown; limit?: unknown }
    | null;
  return respond(
    typeof body?.q === 'string' ? body.q : '',
    typeof body?.scope === 'string' ? body.scope : 'all',
    body?.limit,
  );
}
