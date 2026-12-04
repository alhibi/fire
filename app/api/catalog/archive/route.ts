import { NextResponse } from 'next/server';
import { archiveCatalogBatch } from '@/lib/catalog-archive';
import { catalogAuth } from '@/lib/catalog-auth';
import { isAllowedUrl } from '@/lib/sources';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const headers = { 'cache-control': 'no-store' };

/**
 * Bounded full-text backfill. Protected because it fetches publisher pages and
 * writes to D1; normal search triggers small batches on its own.
 */
export async function POST(request: Request) {
  const auth = catalogAuth(request);
  if (auth === 'unconfigured') {
    return NextResponse.json(
      { ok: false, error: 'archive-not-configured' },
      { status: 503, headers },
    );
  }
  if (auth !== 'ok') {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401, headers });
  }

  const body = (await request.json().catch(() => null)) as
    | { limit?: unknown; url?: unknown }
    | null;
  const url = typeof body?.url === 'string' ? body.url : undefined;
  if (url && !isAllowedUrl(url)) {
    return NextResponse.json({ ok: false, error: 'url-not-allowed' }, { status: 400, headers });
  }

  try {
    const result = await archiveCatalogBatch({
      limit: Number(body?.limit) || 8,
      url,
    });
    return NextResponse.json({ ok: true, ...result }, { headers });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: String((error as Error)?.message ?? error) },
      { status: 502, headers },
    );
  }
}
