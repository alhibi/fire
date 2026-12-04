import { NextResponse } from 'next/server';
import { getFeed } from '@/lib/feeds';
import { asSourceId } from '@/lib/sources';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const source = asSourceId(url.searchParams.get('source'));
  if (!source) {
    return NextResponse.json({ error: 'bad-source' }, { status: 400 });
  }

  const force = url.searchParams.get('force') === '1';

  try {
    const snapshot = await getFeed(source, { force });
    return NextResponse.json(snapshot, {
      headers: { 'cache-control': 'no-store' },
    });
  } catch {
    return NextResponse.json({ error: 'feed-unavailable', source }, { status: 502 });
  }
}
