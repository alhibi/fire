import { NextResponse, type NextRequest } from 'next/server';

/**
 * Freebuff Sites serves dynamic API calls (and POST) from the primary site
 * origin.
 *
 * Next 16 calls this file convention `proxy`; the old `middleware` name still
 * runs but is deprecated, and `next build` prints a warning for every deploy. The custom hostname is an alias that redirects URL-bearing API
 * requests and rejects POST with 409 "Use the primary site domain", so opening
 * the app there would leave search, article fallback and translation polling
 * broken. Send pages to the primary origin before the client makes any API
 * call. Preview and local hosts are untouched.
 */
const CUSTOM_HOST = 'fire-amp-frost-psyche-aeon-s8a4rk.freebuff.site';
const PRIMARY_HOST = 'art.freebuff.site';

export function proxy(request: NextRequest) {
  const host = (request.headers.get('host') ?? '').split(':')[0].toLowerCase();
  if (host !== CUSTOM_HOST) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.protocol = 'https:';
  url.host = PRIMARY_HOST;
  return NextResponse.redirect(url, 308);
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|icon.svg).*)'],
};
