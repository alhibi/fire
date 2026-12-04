import { after, NextResponse } from 'next/server';
import { extractArticle } from '@/lib/extract';
import { isAllowedUrl } from '@/lib/sources';
import { ensureTranslation, readTranslation } from '@/lib/translate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get('url');
  if (!url || !isAllowedUrl(url)) {
    return NextResponse.json({ error: 'url-not-allowed' }, { status: 400 });
  }

  try {
    const result = await extractArticle(url);
    if (!result.ok || !result.article) {
      return NextResponse.json(
        { ready: false, reason: result.reason ?? 'unavailable' },
        { headers: { 'cache-control': 'no-store' } },
      );
    }

    const existing = await readTranslation(result.article);
    if (existing) {
      return NextResponse.json(
        { ready: true, translation: existing },
        { headers: { 'cache-control': 'no-store' } },
      );
    }

    // Start it and let the reader keep reading the English text meanwhile.
    // `after` maps to the Workers `waitUntil`, so the translation survives
    // the response instead of being cancelled with the request.
    after(async () => {
      try {
        await ensureTranslation(result.article!);
      } catch {
        /* the next poll retries */
      }
    });
    return NextResponse.json(
      { ready: false, status: 'translating' },
      { status: 202, headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { error: 'translation-failed', url },
      { status: 502, headers: { 'cache-control': 'no-store' } },
    );
  }
}
