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

export async function getD1(): Promise<D1Database | null> {
  if (!database) {
    database = (async () => {
      try {
        const mod = (await import('@opennextjs/cloudflare')) as unknown as {
          getCloudflareContext?: () => CloudflareContext | Promise<CloudflareContext>;
        };
        if (!mod.getCloudflareContext) return null;
        const context = await mod.getCloudflareContext();
        const binding = context?.env?.DB as D1Database | undefined;
        return binding ?? null;
      } catch {
        // Node, tests, or a deployment without the binding.
        return null;
      }
    })();
  }
  return database;
}
