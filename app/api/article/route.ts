import { NextResponse } from 'next/server';
import { getStoredArticle, rememberArticle } from '@/lib/catalog';
import { extractArticle } from '@/lib/extract';
import { isAllowedUrl } from '@/lib/sources';

export const dynamic = 'force-dynamic';

async function respond(url: string | null) {
  if (!url || !isAllowedUrl(url)) {
    return NextResponse.json({ error: 'url-not-allowed' }, { status: 400 });
  }

  let result: Awaited<ReturnType<typeof extractArticle>> | null = null;
  try {
    result = await extractArticle(url);
    if (result.ok && result.article) {
      await rememberArticle(result.article).catch(() => {});
      return NextResponse.json(result, { headers: { 'cache-control': 'no-store' } });
    }
  } catch {
    // The publisher may be down. The stored copy below is the whole point of
    // the catalog; do not turn a transport failure into a lost article.
    result = null;
  }

  const stored = await getStoredArticle(url).catch(() => null);
  if (stored) {
    return NextResponse.json(
      { ok: true, meta: stored, article: stored },
      { headers: { 'cache-control': 'no-store' } },
    );
  }
  if (result) {
    return NextResponse.json(result, { headers: { 'cache-control': 'no-store' } });
  }
  return NextResponse.json({ error: 'extraction-failed', url }, { status: 502 });
}

export async function GET(request: Request) {
  return respond(new URL(request.url).searchParams.get('url'));
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
  return respond(typeof body?.url === 'string' ? body.url : null);
}
