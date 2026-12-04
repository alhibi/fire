import { after, NextResponse } from 'next/server';
import { countCatalog, recentCatalog, searchCatalog } from '@/lib/catalog';
import { getD1 } from '@/lib/cloud-d1';
import { syncCatalogFromSources } from '@/lib/catalog-sync';
import { asSourceId } from '@/lib/sources';

export const dynamic = 'force-dynamic';

const headers = { 'cache-control': 'no-store' };
let seeding = false;

async function respond(rawQuery: string, scope: string, limitValue: unknown) {
  // A fresh database has no catalog yet. Discover it once in the background;
  // later queries see the sitemap archive. Node has no D1, so local search never
  // pays for a sitemap crawl.
  if (await getD1()) {
    const total = await countCatalog();
    if (!seeding && total === 0) {
      seeding = true;
      const seed = () =>
        syncCatalogFromSources()
          .catch(() => {})
          .finally(() => {
            seeding = false;
          });
      try {
        after(seed);
      } catch {
        void seed();
      }
    }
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
