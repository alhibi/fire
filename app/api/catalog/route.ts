import { NextResponse } from 'next/server';
import {
  countCatalog,
  countCatalogSource,
  recentCatalog,
  searchCatalog,
} from '@/lib/catalog';
import { getD1 } from '@/lib/cloud-d1';
import { scheduleArchiveBatch } from '@/lib/catalog-archive';
import { ensureCatalogSeeded } from '@/lib/catalog-seed';
import { asSourceId } from '@/lib/sources';

export const dynamic = 'force-dynamic';

const headers = { 'cache-control': 'no-store' };

async function respond(
  rawQuery: string,
  scope: string,
  limitValue: unknown,
  offsetValue: unknown,
) {
  // A fresh database has no catalog yet. Discover it once in the background;
  // later queries see the sitemap archive. Node has no D1, so local search never
  // pays for a sitemap crawl.
  if (await getD1()) {
    await ensureCatalogSeeded();
    // Bounded full-text backfill: one small batch per ten minutes.
    await scheduleArchiveBatch(10);
  }

  const source = asSourceId(scope);
  const limit = Math.max(1, Math.min(Number(limitValue) || 80, 200));
  const offset = Math.max(0, Math.min(Math.trunc(Number(offsetValue) || 0), 100_000));
  const query = rawQuery.trim();
  const items = query
    ? await searchCatalog(query, source, limit, offset)
    : await recentCatalog(source, limit, offset);
  // `total` describes the whole browsable archive, not just this page, so the
  // reader can show "N of M" and know how much remains. A search result count
  // is intentionally null: relevance ranking, not archive size, is the story.
  const total = query
    ? null
    : source
      ? await countCatalogSource(source)
      : await countCatalog();

  return NextResponse.json(
    { items, count: items.length, total, limit, offset },
    { headers },
  );
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return respond(
    params.get('q') ?? '',
    params.get('scope') ?? 'all',
    params.get('limit'),
    params.get('offset'),
  );
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | { q?: unknown; scope?: unknown; limit?: unknown; offset?: unknown }
    | null;
  return respond(
    typeof body?.q === 'string' ? body.q : '',
    typeof body?.scope === 'string' ? body.scope : 'all',
    body?.limit,
    body?.offset,
  );
}
