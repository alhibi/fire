import { NextResponse } from 'next/server';
import { startWarm, warmState } from '@/lib/prewarm';
import { canStartWarm } from '@/lib/request';
import { asSourceId } from '@/lib/sources';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(warmState(), { headers: { 'cache-control': 'no-store' } });
}

export async function POST(request: Request) {
  // Warming is expensive work; only our own pages (or a caller holding the
  // optional token) may start it. Cross-site forms always carry an Origin.
  if (!canStartWarm(request)) {
    return NextResponse.json(
      { error: 'forbidden-origin' },
      { status: 403, headers: { 'cache-control': 'no-store' } },
    );
  }

  const url = new URL(request.url);
  const perSource = Number(url.searchParams.get('perSource') ?? '');
  const source = asSourceId(url.searchParams.get('source'));

  const state = startWarm({
    perSource: Number.isFinite(perSource) && perSource > 0 ? perSource : undefined,
    sources: source ? [source] : undefined,
  });

  return NextResponse.json(state, {
    status: 202,
    headers: { 'cache-control': 'no-store' },
  });
}
