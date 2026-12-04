import { after, NextResponse } from 'next/server';
import { archiveCatalogBatch } from '@/lib/catalog-archive';
import { catalogAuth } from '@/lib/catalog-auth';
import { syncCatalogFromSources } from '@/lib/catalog-sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const headers = { 'cache-control': 'no-store' };

/** Admin-only, idempotent discovery. Existing rows and content are never removed. */
export async function POST(request: Request) {
  const auth = catalogAuth(request);
  if (auth === 'unconfigured') {
    return NextResponse.json({ ok: false, error: 'sync-not-configured' }, { status: 503, headers });
  }
  if (auth !== 'ok') {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401, headers });
  }

  try {
    const result = await syncCatalogFromSources();
    // Every sync also advances the body archive, without making the caller wait.
    try {
      after(() => archiveCatalogBatch({ limit: 6 }).catch(() => {}));
    } catch {
      void archiveCatalogBatch({ limit: 6 }).catch(() => {});
    }
    return NextResponse.json({ ok: true, ...result }, { headers });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: String((error as Error)?.message ?? error) },
      { status: 502, headers },
    );
  }
}
