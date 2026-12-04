import type { Translation } from './translate';

/**
 * Durable translation storage for Workers.
 *
 * A Worker isolate has no writable disk, and its memory disappears with the
 * isolate. When the D1 `DB` binding is present, finished translations are
 * written there so every isolate and every later request reads the same
 * edition. In plain Node the binding is absent and the file store remains the
 * only backend.
 */

type D1Statement = {
  bind(...values: unknown[]): D1Statement;
  first<T = unknown>(): Promise<T | null>;
  run(): Promise<unknown>;
};

type D1Database = {
  prepare(query: string): D1Statement;
};

type CloudflareContext = {
  env?: Record<string, unknown>;
};

let database: Promise<D1Database | null> | null = null;
let schema: Promise<boolean> | null = null;

async function getDatabase(): Promise<D1Database | null> {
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
        // Node, tests, or an environment without the binding.
        return null;
      }
    })();
  }
  return database;
}

async function ensureSchema(db: D1Database): Promise<boolean> {
  if (!schema) {
    schema = db
      .prepare(
        `CREATE TABLE IF NOT EXISTS translations (
          key TEXT PRIMARY KEY,
          url TEXT NOT NULL,
          json TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )`,
      )
      .run()
      .then(() => true)
      .catch(() => {
        // A later request may retry after a transient D1 error.
        schema = null;
        return false;
      });
  }
  return schema;
}

export async function readCloudTranslation(
  key: string,
  expectedUrl: string,
): Promise<Translation | null> {
  const db = await getDatabase();
  if (!db) return null;

  try {
    if (!(await ensureSchema(db))) return null;
    const row = await db
      .prepare('SELECT json FROM translations WHERE key = ?')
      .bind(key)
      .first<{ json?: unknown }>();
    if (!row || typeof row.json !== 'string') return null;

    const parsed = JSON.parse(row.json) as Partial<Translation>;
    if (
      parsed &&
      parsed.url === expectedUrl &&
      parsed.v === 4 &&
      typeof parsed.html === 'string' &&
      parsed.html.length > 0
    ) {
      return parsed as Translation;
    }
    return null;
  } catch {
    return null;
  }
}

export async function writeCloudTranslation(
  key: string,
  translation: Translation,
): Promise<boolean> {
  const db = await getDatabase();
  if (!db) return false;

  try {
    if (!(await ensureSchema(db))) return false;
    await db
      .prepare(
        `INSERT INTO translations (key, url, json, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           json = excluded.json,
           updated_at = excluded.updated_at`,
      )
      .bind(key, translation.url, JSON.stringify(translation), Date.now())
      .run();
    return true;
  } catch {
    return false;
  }
}
