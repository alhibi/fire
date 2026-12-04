import { getD1 } from './cloud-d1';
import { cleanText } from './html';
import { escapeLike, foldSearch, searchTerms } from './search-text';
import { articleSections, plausibleTitle, sectionOf } from './sources';
import type { Article, FeedItem, ItemKind, SourceId } from './types';

/**
 * The durable article catalog.
 *
 * The two feeds only carry the newest twenty items; once an item falls out of
 * the feed, it used to disappear from search. This table is the site's memory:
 * every sitemap article, every feed item and every opened essay is upserted and
 * never deleted. Bodies are filled gradually by lib/catalog-archive.ts and are
 * indexed in FTS5 next to the metadata, so search reaches the archived prose.
 */

const COLUMNS = `id, source, url, title, author, published_at, excerpt, image,
  image_alt, section, kind, minutes, content, enriched, translated, first_seen, last_seen`;

const COLUMNS_A = COLUMNS.split(',')
  .map((column) => `a.${column.trim()}`)
  .join(', ');

function sqlList(values: string[]): string {
  return values.map((value) => `'${value.replace(/'/g, "''")}'`).join(', ');
}

const ARCHIVE_SCOPE_SQL = `((source = 'psyche' AND LOWER(section) IN (${sqlList(
  articleSections('psyche'),
)})) OR (source = 'aeon' AND LOWER(section) IN (${sqlList(articleSections('aeon'))})))`;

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
            last_seen = excluded.last_seen`;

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

/** Newly seen feed items. Existing enriched rows are kept, never deleted. */
export async function rememberFeedItems(items: FeedItem[]): Promise<boolean> {
  return upsert(items, 'upsert');
}

/** Prepared Arabic editions; they outrank the English feed for title and search. */
export async function rememberTranslatedItems(items: FeedItem[]): Promise<boolean> {
  return upsert(items, 'translated');
}

/** Old sitemap rows: insert only, so a slug can never downgrade a real title. */
export async function insertCatalogItems(items: FeedItem[]): Promise<number> {
  if (!items.length) return 0;
  const db = await getD1();
  if (!db || !(await ensureSchema(db))) return 0;

  try {
    // A full sitemap re-sync is mostly old IDs. Filtering here avoids thousands
    // of no-op writes on every run, which matters against D1's daily row budget.
    const result = await db.prepare('SELECT id FROM articles').all<{ id: string }>();
    const known = new Set((result.results ?? []).map((row) => row.id));
    const fresh = items.filter((item) => !known.has(item.id));
    if (!fresh.length) return 0;
    return (await upsert(fresh, 'insert')) ? fresh.length : 0;
  } catch {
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
           last_seen = excluded.last_seen`,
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
): Promise<FeedItem[]> {
  const match = ftsMatch(terms);
  if (!match) return [];

  const where = ['articles_fts MATCH ?'];
  const bindings: unknown[] = [match];
  if (source) {
    where.push('a.source = ?');
    bindings.push(source);
  }
  bindings.push(Math.max(1, Math.min(limit, 200)));

  return query(
    `SELECT ${COLUMNS_A}
     FROM articles_fts
     JOIN articles a ON a.rowid = articles_fts.rowid
     WHERE ${where.join(' AND ')}
     ORDER BY bm25(articles_fts), (a.published_at IS NULL) ASC, a.published_at DESC
     LIMIT ?`,
    bindings,
  );
}

async function searchLike(
  terms: string[],
  source: SourceId | null,
  limit: number,
): Promise<FeedItem[]> {
  const where: string[] = [];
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

  return query(
    `SELECT ${COLUMNS} FROM articles
     WHERE ${where.join(' AND ')}
     ORDER BY (published_at IS NULL) ASC, published_at DESC, last_seen DESC
     LIMIT ?`,
    bindings,
  );
}

export async function searchCatalog(
  rawQuery: string,
  source: SourceId | null,
  limit = 80,
): Promise<FeedItem[]> {
  const terms = searchTerms(rawQuery);
  if (!terms.length) return [];

  const db = await getD1();
  if (!db || !(await ensureSchema(db))) return [];
  return ftsAvailable
    ? searchFts(terms, source, limit)
    : searchLike(terms, source, limit);
}

export async function recentCatalog(
  source: SourceId | null,
  limit = 120,
): Promise<FeedItem[]> {
  const where = source ? 'WHERE source = ?' : '';
  const bindings: unknown[] = source ? [source] : [];
  bindings.push(Math.max(1, Math.min(limit, 300)));
  return query(
    `SELECT ${COLUMNS} FROM articles
     ${where}
     ORDER BY (published_at IS NULL) ASC, published_at DESC, last_seen DESC
     LIMIT ?`,
    bindings,
  );
}

export async function countCatalog(): Promise<number> {
  const db = await getD1();
  if (!db) return 0;
  try {
    if (!(await ensureSchema(db))) return 0;
    const row = await db
      .prepare('SELECT COUNT(*) AS total FROM articles')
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
