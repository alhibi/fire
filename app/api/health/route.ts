import { NextResponse } from 'next/server';
import { countArchiveRemaining, countCatalog } from '@/lib/catalog';
import { getD1 } from '@/lib/cloud-d1';
import { warmState } from '@/lib/prewarm';
import { TRANSLATION_VERSION, translationStats } from '@/lib/translate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Operational readout: one request answers "is the archive prepared, is the
 * catalog reachable, is the warmer running, and which translation format is
 * live?". It reads only local and D1 state — no upstream calls — so a monitor
 * can poll it cheaply.
 */
export async function GET() {
  const [translations, catalog] = await Promise.all([
    translationStats(),
    (async () => {
      const db = await getD1();
      if (!db) return { available: false, articles: 0, missingBodies: 0 };
      try {
        const [articles, missingBodies] = await Promise.all([
          countCatalog(),
          countArchiveRemaining(),
        ]);
        return { available: true, articles, missingBodies };
      } catch {
        return { available: false, articles: 0, missingBodies: 0 };
      }
    })(),
  ]);

  // Workers expose a `process` polyfill; not every field of it exists there.
  const uptime = typeof process.uptime === 'function' ? Math.round(process.uptime()) : 0;

  return NextResponse.json(
    {
      ok: true,
      app: 'fire-and-frost',
      translationVersion: TRANSLATION_VERSION,
      uptimeSeconds: uptime,
      node: typeof process.version === 'string' ? process.version : 'workerd',
      translations,
      catalog,
      warm: warmState(),
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
