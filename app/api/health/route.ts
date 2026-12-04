import { NextResponse } from 'next/server';
import { warmState } from '@/lib/prewarm';
import { TRANSLATION_VERSION, translationStats } from '@/lib/translate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Operational readout: one request answers "is the archive prepared, is the
 * warmer running, and which translation format is live?". It reads only local
 * state — no upstream calls, so a monitor can poll it cheaply.
 */
export async function GET() {
  const translations = await translationStats();

  return NextResponse.json(
    {
      ok: true,
      app: 'fire-and-frost',
      translationVersion: TRANSLATION_VERSION,
      uptimeSeconds: Math.round(process.uptime()),
      node: process.version,
      translations,
      warm: warmState(),
    },
    { headers: { 'cache-control': 'no-store' } },
  );
}
