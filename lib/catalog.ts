import { getD1 } from './cloud-d1';
import { cleanText } from './html';
import { escapeLike, foldSearch, searchTerms } from './search-text';
import { SOURCE_IDS, articleSections, plausibleTitle, sectionOf } from './sources';
import type { Article, FeedItem, ItemKind, SourceId } from './types';

/**
 * The durable article catalog.
 *
 * The live feeds only carry the newest items; once an item falls out of the
 * feed, it used to disappear from search. This table is the site's memory:
 * every sitemap article, every feed item and every opened essay is upserted and
 * never deleted. Bodies are filled gradually by lib/catalog-archive.ts and are
 * indexed in FTS5 next to the metadata, so search reaches the archived prose.
 */

/**
 * Video pages carry a blurb, not an essay, and the reader refuses to present
 * them as articles. Leaving them in the archive and its search results only
 * produced dead ends, so browse, search and both counts skip them. Video rows
 * are still stored and still enriched — they just never surface as reading.
 */
const ARTICLE_ONLY = "kind != 'video'";

const COLUMNS = `id, source, url, title, author, published_at, excerpt, image,
  image_alt, section, kind, minutes, content, enriched, translated, first_seen, last_seen`;

const COLUMNS_A = COLUMNS.split(',')
  .map((column) => `a.${column.trim()}`)
  .join(', ');

function sqlList(values: string[]): string {
  return values.map((value) => `'${value.replace(/'/g, "''")}'`).join(', ');
}

const ARCHIVE_SCOPE_SQL = `(${SOURCE_IDS.map((source) => {
  if (source === 'noema') return "source = 'noema'";
  return `(source = '${source}' AND LOWER(section) IN (${sqlList(articleSections(source))}))`;
}).join(' OR ')})`;

type CatalogRow = {
  id: string;
  source: SourceId;
  url: string;
  title: string;
  author: string | null;
  published_at: string | null;
  excerpt: string | null;
  image: string | null;
  image_alt: string | null;
  section: string | null;
  kind: ItemKind;
  minutes: number | null;
  content: string | null;
  enriched: number;
  translated: number;
  first_seen: number;
  last_seen: number;
};

let schema: Promise<boolean> | null = null;
let ftsAvailable = false;

const FTS_TRIGGERS = [
  `CREATE TRIGGER IF NOT EXISTS articles_fts_ai AFTER INSERT ON articles BEGIN
     INSERT INTO articles_fts(rowid, search_text, body_text)
     VALUES (new.rowid, new.search_text, new.body_text);
   END`,
  `CREATE TRIGGER IF NOT EXISTS articles_fts_ad AFTER DELETE ON articles BEGIN
     INSERT INTO articles_fts(articles_fts, rowid, search_text, body_text)
     VALUES ('delete', old.rowid, old.search_text, old.body_text);
   END`,
  `CREATE TRIGGER IF NOT EXISTS articles_fts_au
   AFTER UPDATE OF search_text, body_text ON articles BEGIN
     INSERT INTO articles_fts(articles_fts, rowid, search_text, body_text)
     VALUES ('delete', old.rowid, old.search_text, old.body_text);
     INSERT INTO articles_fts(rowid, search_text, body_text)
     VALUES (new.rowid, new.search_text, new.body_text);
   END`,
];

async function ensureSchema(db: NonNullable<Awaited<ReturnType<typeof getD1>>>) {
  if (!schema) {
    schema = (async () => {
      await db
        .prepare(
          `CREATE TABLE IF NOT EXISTS articles (
            id TEXT PRIMARY KEY,
            source TEXT NOT NULL,
            url TEXT NOT NULL UNIQUE,
            title TEXT NOT NULL,
            author TEXT,
            published_at TEXT,
            excerpt TEXT,
            image TEXT,
            image_alt TEXT,
            section TEXT,
            kind TEXT NOT NULL,
            minutes INTEGER,
            content TEXT,
            enriched INTEGER NOT NULL DEFAULT 0,
            translated INTEGER NOT NULL DEFAULT 0,
            search_text TEXT NOT NULL,
            body_text TEXT,
            archive_attempts INTEGER NOT NULL DEFAULT 0,
            archived_at INTEGER,
            first_seen INTEGER NOT NULL,
            last_seen INTEGER NOT NULL
          )`,
        )
        .run();

      // Small additive migrations for catalogs created before this version.
      for (const statement of [
        'ALTER TABLE articles ADD COLUMN translated INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE articles ADD COLUMN body_text TEXT',
        'ALTER TABLE articles ADD COLUMN archive_attempts INTEGER NOT NULL DEFAULT 0',
        'ALTER TABLE articles ADD COLUMN archived_at INTEGER',
      ]) {
        await db.prepare(statement).run().catch(() => {});
      }

      await db
        .prepare(
          'CREATE INDEX IF NOT EXISTS articles_source_date ON articles(source, published_at DESC)',
        )
        .run();
      await db
        .prepare(
          'CREATE INDEX IF NOT EXISTS articles_archive_queue ON articles(archive_attempts, published_at)',
        )
        .run();

      try {
        await db
          .prepare(
            'CREATE TABLE IF NOT EXISTS catalog_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
          )
          .run();

        const version = await db
          .prepare("SELECT value FROM catalog_meta WHERE key = 'fts_version'")
          .first<{ value?: string }>();
        const existed = await db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'articles_fts'")
          .first<{ name?: string }>();

        await db
          .prepare(
            `CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
               search_text, body_text,
               content='articles', content_rowid='rowid',
               tokenize='unicode61 remove_diacritics 2'
             )`,
          )
          .run();
        for (const trigger of FTS_TRIGGERS) {
          await db.prepare(trigger).run();
        }

        let rebuilt = false;
        if (!existed) {
          await db.prepare("INSERT INTO articles_fts(articles_fts) VALUES('rebuild')").run();
          rebuilt = true;
        } else if (!version?.value) {
          // An interrupted first rebuild must not leave a silently empty index.
          const articles = await db
            .prepare('SELECT COUNT(*) AS total FROM articles')
            .first<{ total?: number }>();
          const indexed = await db
            .prepare('SELECT COUNT(*) AS total FROM articles_fts')
            .first<{ total?: number }>();
          if (Number(articles?.total ?? 0) !== Number(indexed?.total ?? 0)) {
            await db.prepare("INSERT INTO articles_fts(articles_fts) VALUES('rebuild')").run();
            rebuilt = true;
          }
        }

        if (rebuilt || !version?.value) {
          await db
            .prepare(
              "INSERT INTO catalog_meta (key, value) VALUES ('fts_version', '1')\n               ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            )
            .run();
        }
        ftsAvailable = true;
      } catch {
        // Search falls back to LIKE if a deployment cannot create FTS5.
        ftsAvailable = false;
      }

      return true;
    })().catch(() => {
      schema = null;
      return false;
    });
  }
  return schema;
}

function metadataSearchText(
  title: string,
  excerpt: string | undefined,
  author: string | undefined,
  section: string | undefined,
  kind: string,
  url: string,
): string {
  return foldSearch(
    [title, excerpt, author, section, kind, plausibleTitle(url), url]
      .filter(Boolean)
      .join(' '),
  );
}

function searchText(item: FeedItem): string {
  return metadataSearchText(
    item.title,
    item.excerpt,
    item.author,
    item.section,
    item.kind,
    item.url,
  );
}

function bodyText(article: Article): string {
  return foldSearch(cleanText(article.html));
}

function rowToItem(row: CatalogRow): FeedItem {
  return {
    id: row.id,
    source: row.source,
    title: row.title,
    url: row.url,
    author: row.author ?? undefined,
    publishedAt: row.published_at ?? undefined,
    excerpt: row.excerpt ?? undefined,
    image: row.image ?? undefined,
    imageAlt: row.image_alt ?? undefined,
    section: row.section ?? undefined,
    kind: row.kind,
    minutes: row.minutes ?? undefined,
  };
}

/**
 * A feed snapshot is written only when one of its rows actually changed.
 *
 * Cold Worker isolates have no in-memory feed cache, so every first page view
 * used to re-upsert all fifty items of every feed. D1 counts those as row
 * writes, and the FTS triggers below turn each one into two more — enough to
 * exhaust the daily row budget on its own. `IS NOT` is null-safe in SQLite, so
 * an unchanged row is skipped entirely.
 */
const ROW_CHANGED = [
  'articles.title IS NOT excluded.title',
  'articles.author IS NOT excluded.author',
  'articles.published_at IS NOT excluded.published_at',
  'articles.excerpt IS NOT excluded.excerpt',
  'articles.image IS NOT excluded.image',
  'articles.image_alt IS NOT excluded.image_alt',
  'articles.section IS NOT excluded.section',
  'articles.kind IS NOT excluded.kind',
  'articles.minutes IS NOT excluded.minutes',
  'articles.enriched IS NOT excluded.enriched',
  'articles.translated IS NOT excluded.translated',
  // Keep the recency ordering alive without touching every row on every view.
  `articles.last_seen < excluded.last_seen - ${24 * 60 * 60 * 1000}`,
].join('\n            OR ');

function chunks<T>(values: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let index = 0; index < values.length; index += size) {
    out.push(values.slice(index, index + size));
  }
  return out;
}

/**
 * Feed/translated rows carry real metadata. Sitemap rows are insert-only: a
 * slug title must never overwrite a title that came from a feed or an article.
 */
async function upsert(
  items: FeedItem[],
  mode: 'insert' | 'upsert' | 'translated',
): Promise<boolean> {
  if (!items.length) return true;
  const db = await getD1();
  if (!db) return false;

  try {
    if (!(await ensureSchema(db))) return false;
    const now = Date.now();
    const prefix = mode === 'insert' ? 'INSERT OR IGNORE' : 'INSERT';
    const suffix =
      mode === 'insert'
        ? ''
        : ` ON CONFLICT(id) DO UPDATE SET
            url = excluded.url,
            title = CASE WHEN articles.translated = 1 AND excluded.translated = 0
              THEN articles.title ELSE excluded.title END,
            author = CASE WHEN articles.translated = 1 AND excluded.translated = 0
              THEN articles.author ELSE COALESCE(excluded.author, articles.author) END,
            published_at = COALESCE(excluded.published_at, articles.published_at),
            excerpt = CASE WHEN articles.translated = 1 AND excluded.translated = 0
              THEN articles.excerpt ELSE COALESCE(excluded.excerpt, articles.excerpt) END,
            image = COALESCE(excluded.image, articles.image),
            image_alt = COALESCE(excluded.image_alt, articles.image_alt),
            section = COALESCE(excluded.section, articles.section),
            kind = excluded.kind,
            minutes = COALESCE(excluded.minutes, articles.minutes),
            enriched = 1,
            translated = MAX(articles.translated, excluded.translated),
            search_text = CASE WHEN articles.translated = 1 AND excluded.translated = 0
              THEN articles.search_text ELSE excluded.search_text END,
            last_seen = excluded.last_seen
          WHERE ${ROW_CHANGED}`;

    const statements = items.map((item) =>
      db
        .prepare(
          `${prefix} INTO articles (id, source, url, title, author, published_at,
            excerpt, image, image_alt, section, kind, minutes, content, enriched,
            translated, search_text, body_text, archive_attempts, archived_at,
            first_seen, last_seen)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, NULL, 0, NULL, ?, ?)${suffix}`,
        )
        .bind(
          item.id,
          item.source,
          item.url,
          item.title,
          item.author ?? null,
          item.publishedAt ?? null,
          item.excerpt ?? null,
          item.image ?? null,
          item.imageAlt ?? null,
          item.section ?? null,
          item.kind,
          item.minutes ?? null,
          mode === 'insert' ? 0 : 1,
          mode === 'translated' ? 1 : 0,
          searchText(item),
          now,
          now,
        ),
    );

    for (const batch of chunks(statements, 80)) {
      await db.batch(batch);
    }
    return true;
  } catch {
    return false;
  }
}

const SEED_WINDOW = 6 * 60 * 60 * 1000;

/**
 * How long a completed sitemap crawl is trusted.
 *
 * A one-shot seed only ever sees the archive as it looked on the site's first
 * day. Essays that were published before the site existed but left the twenty
 * item feed before a reader saw them would then never enter the catalog. Each
 * publisher is therefore re-crawled weekly; the write path is insert-only, so a
 * re-crawl costs a handful of reads and writes only genuinely new rows.
 */
const SEED_TTL = 7 * 24 * 60 * 60 * 1000;

function seedKey(source: SourceId, kind: 'claimed_at' | 'done'): string {
  return `catalog_seed_${kind}:${source}`;
}

/**
 * Claim the right to seed one publisher's catalog from its sitemap.
 *
 * The marker lives in D1, not in module memory: concurrent isolates and
 * repeated requests must not each start a thousand-row crawl. Each source has
 * its own marker because one failed crawl must not leave the other publishers
 * permanently unfetched.
 */
export async function claimCatalogSeed(
  source: SourceId,
  windowMs = SEED_WINDOW,
): Promise<boolean> {
  const db = await getD1();
  if (!db || !(await ensureSchema(db))) return false;

  try {
    const row = await db
      .prepare('SELECT value FROM catalog_meta WHERE key = ?')
      .bind(seedKey(source, 'claimed_at'))
      .first<{ value?: string }>();
    const last = Number(row?.value ?? 0);
    if (Number.isFinite(last) && last > 0 && Date.now() - last < windowMs) return false;

    await db
      .prepare(
        'INSERT INTO catalog_meta (key, value) VALUES (?, ?)\n         ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      )
      .bind(seedKey(source, 'claimed_at'), String(Date.now()))
      .run();
    return true;
  } catch {
    return false;
  }
}

/**
 * True while a recent sitemap crawl for this publisher is still trusted.
 *
 * Older deployments stored `1` as a permanent marker. It no longer counts as a
 * timestamp, so those catalogs are re-crawled once and then carry a real date.
 */
export async function catalogSeedDone(source: SourceId): Promise<boolean> {
  const db = await getD1();
  if (!db || !(await ensureSchema(db))) return false;

  try {
    const row = await db
      .prepare('SELECT value FROM catalog_meta WHERE key = ?')
      .bind(seedKey(source, 'done'))
      .first<{ value?: string }>();
    const at = Number(row?.value ?? 0);
    // Anything below this bound cannot be a millisecond timestamp (1973).
    if (!Number.isFinite(at) || at < 100_000_000_000) return false;
    return Date.now() - at < SEED_TTL;
  } catch {
    return false;
  }
}

export async function markCatalogSeedDone(source: SourceId): Promise<boolean> {
  const db = await getD1();
  if (!db || !(await ensureSchema(db))) return false;

  try {
    await db
      .prepare(
        'INSERT INTO catalog_meta (key, value) VALUES (?, ?)\n         ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      )
      .bind(seedKey(source, 'done'), String(Date.now()))
      .run();
    return true;
  } catch {
    return false;
  }
}

/**
 * Claim a turn for the background body archive.
 *
 * The catalog holds every article URL, but prose is filled in bounded batches:
 * one invocation every ten minutes fetches a handful of pages and stores them.
 * The archive therefore completes over days without hammering a publisher or
 * the daily row budget, and follows the same "never delete" contract.
 */
export async function claimArchiveBatch(windowMs = 10 * 60 * 1000): Promise<boolean> {
  const db = await getD1();
  if (!db || !(await ensureSchema(db))) return false;

  try {
    const row = await db
      .prepare("SELECT value FROM catalog_meta WHERE key = 'archive_claimed_at'")
      .first<{ value?: string }>();
    const last = Number(row?.value ?? 0);
    if (Number.isFinite(last) && last > 0 && Date.now() - last < windowMs) return false;

    await db
      .prepare(
        "INSERT INTO catalog_meta (key, value) VALUES ('archive_claimed_at', ?)\n         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .bind(String(Date.now()))
      .run();
    return true;
  } catch {
    return false;
  }
}

export async function countCatalogSource(source: SourceId): Promise<number> {
  const db = await getD1();
  if (!db) return 0;
  try {
    if (!(await ensureSchema(db))) return 0;
    const row = await db
      .prepare(`SELECT COUNT(*) AS total FROM articles WHERE source = ? AND ${ARTICLE_ONLY}`)
      .bind(source)
      .first<{ total: number }>();
    return Number(row?.total ?? 0);
  } catch {
    return 0;
  }
}

/** Newly seen feed items. Existing enriched rows are kept, never deleted. */
export async function rememberFeedItems(items: FeedItem[]): Promise<boolean> {
  return upsert(items, 'upsert');
}

/** Prepared Arabic editions; they outrank the English feed for title and search. */
export async function rememberTranslatedItems(items: FeedItem[]): Promise<boolean> {
  return upsert(items, 'translated');
}

/**
 * Old sitemap rows: insert only, so a slug can never downgrade a real title.
 * `strict` lets the seeder tell "everything was already known" apart from "the
 * write failed", so a failed crawl is retried instead of being marked done.
 */
export async function insertCatalogItems(
  items: FeedItem[],
  options: { strict?: boolean; source?: SourceId } = {},
): Promise<number> {
  if (!items.length) return 0;
  const db = await getD1();
  if (!db || !(await ensureSchema(db))) {
    if (options.strict) throw new Error('catalog-unavailable');
    return 0;
  }

  try {
    // A full sitemap re-sync is mostly old IDs. Filtering here avoids thousands
    // of no-op writes on every run, which matters against D1's daily row budget.
    // The source filter keeps a weekly re-crawl from reading every other
    // publisher's rows just to discard them.
    const statement = options.source
      ? db.prepare('SELECT id FROM articles WHERE source = ?').bind(options.source)
      : db.prepare('SELECT id FROM articles');
    const result = await statement.all<{ id: string }>();
    const known = new Set((result.results ?? []).map((row) => row.id));
    const fresh = items.filter((item) => !known.has(item.id));
    if (!fresh.length) return 0;
    const saved = await upsert(fresh, 'insert');
    if (!saved && options.strict) throw new Error('catalog-insert-failed');
    return saved ? fresh.length : 0;
  } catch (error) {
    if (options.strict) throw error;
    return 0;
  }
}

/** Save the full article the first time it is opened or archived. */
export async function rememberArticle(article: Article): Promise<boolean> {
  const db = await getD1();
  if (!db) return false;

  try {
    if (!(await ensureSchema(db))) return false;
    const now = Date.now();
    const body = bodyText(article);
    await db
      .prepare(
        `INSERT INTO articles (id, source, url, title, author, published_at,
          excerpt, image, image_alt, section, kind, minutes, content, enriched,
          translated, search_text, body_text, archive_attempts, archived_at,
          first_seen, last_seen)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?, 0, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           title = CASE WHEN articles.translated = 1 THEN articles.title ELSE excluded.title END,
           author = CASE WHEN articles.translated = 1 AND articles.author IS NOT NULL
             THEN articles.author ELSE COALESCE(excluded.author, articles.author) END,
           published_at = COALESCE(excluded.published_at, articles.published_at),
           excerpt = CASE WHEN articles.translated = 1 THEN articles.excerpt
             ELSE COALESCE(excluded.excerpt, articles.excerpt) END,
           image = COALESCE(excluded.image, articles.image),
           image_alt = COALESCE(excluded.image_alt, articles.image_alt),
           section = COALESCE(excluded.section, articles.section),
           kind = excluded.kind,
           minutes = excluded.minutes,
           content = excluded.content,
           body_text = excluded.body_text,
           archived_at = COALESCE(excluded.archived_at, articles.archived_at),
           enriched = 1,
           translated = MAX(articles.translated, 0),
           search_text = CASE WHEN articles.translated = 1 THEN articles.search_text
             ELSE excluded.search_text END,
           last_seen = excluded.last_seen
         WHERE articles.content IS NOT excluded.content
            OR articles.body_text IS NULL`,
      )
      .bind(
        article.id,
        article.source,
        article.url,
        article.title,
        article.author ?? null,
        article.publishedAt ?? null,
        article.dek ?? null,
        article.heroImage ?? null,
        article.imageAlt ?? null,
        article.section ?? null,
        article.kind,
        article.minutes,
        JSON.stringify(article),
        metadataSearchText(
          article.title,
          article.dek,
          article.author,
          article.section,
          article.kind,
          article.url,
        ),
        body,
        now,
        now,
        now,
      )
      .run();
    return true;
  } catch {
    return false;
  }
}

/** A saved article body, used when the source is temporarily unreachable. */
export async function getStoredArticle(url: string): Promise<Article | null> {
  const db = await getD1();
  if (!db) return null;

  try {
    if (!(await ensureSchema(db))) return null;
    const row = await db
      .prepare('SELECT content FROM articles WHERE url = ?')
      .bind(url)
      .first<{ content?: unknown }>();
    if (!row || typeof row.content !== 'string') return null;
    const parsed = JSON.parse(row.content) as Partial<Article>;
    if (
      parsed &&
      parsed.url === url &&
      typeof parsed.html === 'string' &&
      parsed.html.length > 0 &&
      typeof parsed.title === 'string'
    ) {
      return parsed as Article;
    }
    return null;
  } catch {
    return null;
  }
}

async function query(sql: string, bindings: unknown[]): Promise<FeedItem[]> {
  const db = await getD1();
  if (!db) return [];
  try {
    if (!(await ensureSchema(db))) return [];
    const result = await db
      .prepare(sql)
      .bind(...bindings)
      .all<CatalogRow>();
    return (result.results ?? []).map(rowToItem);
  } catch {
    return [];
  }
}

function ftsMatch(terms: string[]): string {
  return terms
    .map((term) => term.replace(/[^\p{L}\p{N}]+/gu, ''))
    .filter(Boolean)
    .map((term) => `${term}*`)
    .join(' AND ');
}

async function searchFts(
  terms: string[],
  source: SourceId | null,
  limit: number,
  offset: number,
): Promise<FeedItem[]> {
  const match = ftsMatch(terms);
  if (!match) return [];

  const where = ['articles_fts MATCH ?', 'a.kind != ?'];
  const bindings: unknown[] = [match, 'video'];
  if (source) {
    where.push('a.source = ?');
    bindings.push(source);
  }
  bindings.push(Math.max(1, Math.min(limit, 200)));
  bindings.push(Math.max(0, Math.min(offset, 50_000)));

  return query(
    `SELECT ${COLUMNS_A}
     FROM articles_fts
     JOIN articles a ON a.rowid = articles_fts.rowid
     WHERE ${where.join(' AND ')}
     ORDER BY bm25(articles_fts), (a.published_at IS NULL) ASC, a.published_at DESC
     LIMIT ? OFFSET ?`,
    bindings,
  );
}

async function searchLike(
  terms: string[],
  source: SourceId | null,
  limit: number,
  offset: number,
): Promise<FeedItem[]> {
  const where: string[] = [ARTICLE_ONLY];
  const bindings: unknown[] = [];
  if (source) {
    where.push('source = ?');
    bindings.push(source);
  }
  for (const term of terms) {
    where.push(
      "(search_text LIKE ? ESCAPE '\\' OR body_text LIKE ? ESCAPE '\\')",
    );
    const pattern = `%${escapeLike(term)}%`;
    bindings.push(pattern, pattern);
  }
  bindings.push(Math.max(1, Math.min(limit, 200)));
  bindings.push(Math.max(0, Math.min(offset, 50_000)));

  return query(
    `SELECT ${COLUMNS} FROM articles
     WHERE ${where.join(' AND ')}
     ORDER BY (published_at IS NULL) ASC, published_at DESC, last_seen DESC, id ASC
     LIMIT ? OFFSET ?`,
    bindings,
  );
}

export async function searchCatalog(
  rawQuery: string,
  source: SourceId | null,
  limit = 80,
  offset = 0,
): Promise<FeedItem[]> {
  const terms = searchTerms(rawQuery);
  if (!terms.length) return [];

  const db = await getD1();
  if (!db || !(await ensureSchema(db))) return [];
  return ftsAvailable
    ? searchFts(terms, source, limit, offset)
    : searchLike(terms, source, limit, offset);
}

export async function recentCatalog(
  source: SourceId | null,
  limit = 120,
  offset = 0,
): Promise<FeedItem[]> {
  const where = source
    ? `WHERE source = ? AND ${ARTICLE_ONLY}`
    : `WHERE ${ARTICLE_ONLY}`;
  const bindings: unknown[] = source ? [source] : [];
  bindings.push(Math.max(1, Math.min(limit, 300)));
  bindings.push(Math.max(0, Math.min(offset, 50_000)));
  return query(
    `SELECT ${COLUMNS} FROM articles
     ${where}
     ORDER BY (published_at IS NULL) ASC, published_at DESC, last_seen DESC, id ASC
     LIMIT ? OFFSET ?`,
    bindings,
  );
}

export async function countCatalog(): Promise<number> {
  const db = await getD1();
  if (!db) return 0;
  try {
    if (!(await ensureSchema(db))) return 0;
    const row = await db
      .prepare(`SELECT COUNT(*) AS total FROM articles WHERE ${ARTICLE_ONLY}`)
      .first<{ total: number }>();
    return Number(row?.total ?? 0);
  } catch {
    return 0;
  }
}

export type ArchiveCandidate = { id: string; url: string };

export async function listArchiveCandidates(
  limit: number,
  url?: string,
): Promise<ArchiveCandidate[]> {
  const db = await getD1();
  if (!db) return [];
  if (!(await ensureSchema(db))) return [];

  const capped = Math.max(1, Math.min(limit, 20));
  const eligible = `body_text IS NULL AND archive_attempts < 3 AND kind != 'video'
    AND ${ARCHIVE_SCOPE_SQL}`;
  const sql = url
    ? `SELECT id, url FROM articles
       WHERE url = ? AND ${eligible}
       LIMIT 1`
    : `SELECT id, url FROM articles
       WHERE ${eligible}
       ORDER BY (published_at IS NULL) ASC, published_at DESC
       LIMIT ?`;
  try {
    const result = await db
      .prepare(sql)
      .bind(...(url ? [url] : [capped]))
      .all<ArchiveCandidate>();
    return result.results ?? [];
  } catch {
    return [];
  }
}

export async function countArchiveRemaining(): Promise<number> {
  const db = await getD1();
  if (!db) return 0;
  try {
    if (!(await ensureSchema(db))) return 0;
    const row = await db
      .prepare(
        `SELECT COUNT(*) AS total FROM articles
         WHERE body_text IS NULL AND archive_attempts < 3 AND kind != 'video'
           AND ${ARCHIVE_SCOPE_SQL}`,
      )
      .first<{ total: number }>();
    return Number(row?.total ?? 0);
  } catch {
    return 0;
  }
}

export async function markArchiveAttempt(id: string): Promise<void> {
  const db = await getD1();
  if (!db) return;
  try {
    if (!(await ensureSchema(db))) return;
    await db
      .prepare('UPDATE articles SET archive_attempts = archive_attempts + 1 WHERE id = ?')
      .bind(id)
      .run();
  } catch {
    /* a failed bookkeeping write can be retried by the next batch */
  }
}
