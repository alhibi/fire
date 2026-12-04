/**
 * Request guards for routes with side effects.
 *
 * A browser always sends `Origin` on a cross-site POST, so a warm run can be
 * limited to our own pages without breaking command-line callers (which send
 * no Origin). An optional `FF_WARM_TOKEN` lets an external scheduler trigger
 * the warmer deliberately.
 */

export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;
  try {
    const expected = new URL(request.url);
    const actual = new URL(origin);
    return actual.host === expected.host;
  } catch {
    return false;
  }
}

export function canStartWarm(request: Request): boolean {
  const token = process.env.FF_WARM_TOKEN;
  if (token) {
    return isSameOrigin(request) || request.headers.get('x-warm-token') === token;
  }
  return isSameOrigin(request);
}
