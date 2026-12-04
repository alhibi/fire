/**
 * Admin authorization for catalog mutation routes.
 *
 * Sync and archive are server-to-server operations, not public endpoints. The
 * token is a Sites secret; no default means the route refuses to run rather than
 * silently becoming public.
 */

export type CatalogAuth = 'ok' | 'unauthorized' | 'unconfigured';

function sameSecret(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

export function catalogAuth(request: Request): CatalogAuth {
  const expected = (process.env.CATALOG_SYNC_TOKEN ?? '').trim();
  if (!expected) return 'unconfigured';

  const authorization = request.headers.get('authorization') ?? '';
  const bearer = /^Bearer\s+(.+)$/i.exec(authorization.trim())?.[1]?.trim();
  const supplied = bearer || (request.headers.get('x-catalog-token') ?? '').trim();
  return supplied && sameSecret(supplied, expected) ? 'ok' : 'unauthorized';
}
