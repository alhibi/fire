import { after, NextResponse } from 'next/server';
import { extractArticle } from '@/lib/extract';
import { isAllowedUrl } from '@/lib/sources';
import { ensureTranslation, readTranslation } from '@/lib/translate';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const headers = { 'cache-control': 'no-store' };

async function respond(url: string | null, wait: boolean) {
  if (!url || !isAllowedUrl(url)) {
    return NextResponse.json({ error: 'url-not-allowed' }, { status: 400, headers });
  }

  try {
    const result = await extractArticle(url);
    if (!result.ok || !result.article) {
      return NextResponse.json(
        { ready: false, reason: result.reason ?? 'unavailable' },
        { headers },
      );
    }

    const existing = await readTranslation(result.article);
    if (existing) {
      return NextResponse.json({ ready: true, translation: existing }, { headers });
    }

    if (wait) {
      // A translation takes longer than the 30 seconds Workers keep a
      // `waitUntil` task alive. Holding this request open is deliberate: the
      // reader already has the English text, and the poll swaps in Arabic when
      // this promise resolves.
      try {
        const translation = await ensureTranslation(result.article);
        return NextResponse.json({ ready: true, translation }, { headers });
      } catch (error) {
        const reason =
          error instanceof Error && 'code' in error
            ? String((error as { code?: unknown }).code ?? 'translation-failed')
            : 'translation-failed';
        const detail = error instanceof Error ? error.message : undefined;
        return NextResponse.json({ ready: false, reason, detail }, { status: 502, headers });
      }
    }

    // Legacy GET callers may ask for the old fire-and-forget behaviour.
    after(async () => {
      try {
        await ensureTranslation(result.article!);
      } catch {
        /* the next poll retries */
      }
    });
    return NextResponse.json(
      { ready: false, status: 'translating' },
      { status: 202, headers },
    );
  } catch {
    return NextResponse.json(
      { error: 'translation-failed', url },
      { status: 502, headers },
    );
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get('url');
  const wait = new URL(request.url).searchParams.get('wait') === '1';
  return respond(url, wait);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { url?: unknown } | null;
  const url = typeof body?.url === 'string' ? body.url : null;
  // POST is the reader's path: the URL is kept out of the query string (the
  // custom domain redirects URL-bearing queries to another origin) and the
  // request waits for the finished edition.
  return respond(url, true);
}
