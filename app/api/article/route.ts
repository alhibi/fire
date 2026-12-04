import { NextResponse } from 'next/server';
import { extractArticle } from '@/lib/extract';
import { isAllowedUrl } from '@/lib/sources';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const url = new URL(request.url).searchParams.get('url');
  if (!url || !isAllowedUrl(url)) {
    return NextResponse.json({ error: 'url-not-allowed' }, { status: 400 });
  }

  try {
    const result = await extractArticle(url);
    return NextResponse.json(result, {
      headers: { 'cache-control': 'no-store' },
    });
  } catch {
    return NextResponse.json({ error: 'extraction-failed', url }, { status: 502 });
  }
}
