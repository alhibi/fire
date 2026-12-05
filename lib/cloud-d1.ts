/**
 * The single Cloudflare D1 binding accessor.
 *
 * Both the article catalog and the translation store need the same binding.
 * Keeping the dynamic import and cache here avoids a second copy of the
 * OpenNext context bridge and makes the fallback to plain Node explicit.
 */

export type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results?: T[] }>;
  run(): Promise<unknown>;
};

export type D1Database = {
  prepare(query: string): D1Statement;
  batch(statements: D1Statement[]): Promise<unknown>;
};

type CloudflareContext = {
  env?: Record<string, unknown>;
};

let database: Promise<D1Database | null> | null = null;
let retryAt = 0;

/** A short cooldown keeps a hard failure from becoming a retry storm. */
const RETRY_COOLDOWN = 5_000;

async function connect(): Promise<D1Database | null> {
  try {
    const mod = (await import('@opennextjs/cloudflare')) as unknown as {
      getCloudflareContext?: () => CloudflareContext | Promise<CloudflareContext>;
    };
    if (!mod.getCloudflareContext) return null;
    const context = await mod.getCloudflareContext();
    const binding = context?.env?.DB as D1Database | undefined;
    return binding ?? null;
  } catch {
    // Node, tests, a deployment without the binding, or a call made outside a
    // request scope (for example during static generation).
    return null;
  }
}

export async function getD1(): Promise<D1Database | null> {
  if (database) return database;
  if (retryAt && Date.now() < retryAt) return null;

  const attempt = connect();
  database = attempt;
  const resolved = await attempt;
  if (resolved) return resolved;

  /*
   * A missing binding is not memoised forever. An isolate that asked before
   * the Cloudflare context existed (or during a transient platform hiccup)
   * used to be stuck without D1 for its whole lifetime — no catalog, no
   * translation store — until the isolate happened to be recycled. A short
   * cooldown keeps the retry cheap while letting the isolate recover.
   */
  database = null;
  retryAt = Date.now() + RETRY_COOLDOWN;
  return null;
}
