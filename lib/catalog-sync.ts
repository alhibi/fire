import { getFeed } from './feeds';
import {
  insertCatalogItems,
  countCatalog,
  rememberFeedItems,
  rememberTranslatedItems,
} from './catalog';
import { childSitemaps, sitemapArticleItems } from './sitemap';
import { SOURCES, SOURCE_IDS, kindOf, sectionOf } from './sources';
import type { FeedItem, SourceId } from './types';
import archive from './translation-archive.generated.json';

/**
 * Idempotent catalog discovery.
 *
 * The feeds expose only the newest twenty items. The publishers' sitemaps list
 * their whole article archive, so we use those URLs to remember the older
 * pieces. Sitemap entries have no title, author or standfirst; the slug is a
 * usable title until a reader opens the article and the real metadata is
 * stored. Feed and archive records always win over these placeholders.
 */

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/** A sitemap index may point at dozens of files; one crawl stops at this many. */
const MAX_CHILD_SITEMAPS = 36;
const SITEMAP_CONCURRENCY = 4;

async function fetchSitemap(url: string): Promise<string> {
  const response = await fetch(url, {
    cache: 'no-store',
    headers: {
      'user-agent': UA,
      accept: 'application/xml, text/xml;q=0.9, */*;q=0.8',
    },
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`sitemap ${response.status}`);
  return response.text();
}

async function mapLimit<T, R>(
  values: T[],
  limit: number,
  task: (value: T) => Promise<R>,
): Promise<R[]> {
  const out = new Array<R>(values.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (cursor < values.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await task(values[index]);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * A sitemap read also reports whether it was entire: a partially fetched
 * archive must be stored, but it must not be marked complete, or the missing
 * third would only be retried a week later.
 */
type SitemapPage = { items: FeedItem[]; complete: boolean };

/**
 * Articles under one sitemap URL, following one level of index.
 *
 * Depth is capped at one on purpose: publishers nest an index over url-sets,
 * and following arbitrary depth would turn a single page view into a crawl.
 */
async function articlesUnder(
  source: SourceId,
  url: string,
  depth: number,
): Promise<SitemapPage> {
  const xml = await fetchSitemap(url);
  const direct = sitemapArticleItems(source, xml);
  if (depth > 0) return { items: direct, complete: true };

  const children = childSitemaps(xml).slice(0, MAX_CHILD_SITEMAPS);
  if (!children.length) return { items: direct, complete: true };

  const settled = await mapLimit(children, SITEMAP_CONCURRENCY, async (child) => {
    try {
      return { items: sitemapArticleItems(source, await fetchSitemap(child)), complete: true };
    } catch {
      // One broken child must not hide the rest of the publisher's archive.
      return { items: [] as FeedItem[], complete: false };
    }
  });

  return {
    items: [...direct, ...settled.flatMap((page) => page.items)],
    complete: settled.every((page) => page.complete),
  };
}

async function fetchSitemaps(source: SourceId): Promise<SitemapPage> {
  const urls = SOURCES[source].sitemapUrls ?? [SOURCES[source].sitemapUrl];
  const pages = await Promise.allSettled(
    urls.map((sitemapUrl) => articlesUnder(source, sitemapUrl, 0)),
  );

  const seen = new Set<string>();
  const items: FeedItem[] = [];
  let complete = true;

  for (const page of pages) {
    if (page.status !== 'fulfilled') {
      complete = false;
      continue;
    }
    if (!page.value.complete) complete = false;
    for (const item of page.value.items) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
  }

  if (!items.length) throw new Error(`sitemap ${source} empty`);
  return { items, complete };
}

function archiveItems(): FeedItem[] {
  const items: FeedItem[] = [];
  for (const record of Object.values(archive.records)) {
    const source = record.source as SourceId;
    if (source !== 'psyche' && source !== 'aeon' && source !== 'noema') continue;
    const url = String(record.url);
    items.push({
      id: record.id,
      source,
      title: record.title,
      url,
      section: sectionOf(url, source) || undefined,
      kind: kindOf(url, source),
    });
  }
  return items;
}

export interface CatalogSyncResult {
  sitemap: number;
  inserted: number;
  feed: number;
  archive: number;
  catalog: number;
}

export interface CatalogSourceSyncResult {
  source: SourceId;
  sitemap: number;
  inserted: number;
  /** False when a sitemap file (or one of its children) could not be read. */
  complete: boolean;
}

/**
 * Discover one publisher's whole archive.
 *
 * Each source is stored and marked on its own: if one sitemap is unreachable —
 * or the daily row budget runs out halfway through — the other publishers are
 * unaffected and this one is retried on a later request instead of being
 * skipped forever by a single global marker.
 */
export async function syncCatalogSource(source: SourceId): Promise<CatalogSourceSyncResult> {
  const page = await fetchSitemaps(source);
  // Sitemap rows are insert-only: a slug title may never overwrite a title
  // that came from a feed item or from a real article page.
  const inserted = await insertCatalogItems(page.items, { strict: true, source });
  return { source, sitemap: page.items.length, inserted, complete: page.complete };
}

export async function syncCatalogFromSources(): Promise<CatalogSyncResult> {
  const synced = await Promise.allSettled(SOURCE_IDS.map((source) => syncCatalogSource(source)));
  const sitemap = synced.reduce(
    (total, result) => total + (result.status === 'fulfilled' ? result.value.sitemap : 0),
    0,
  );
  const inserted = synced.reduce(
    (total, result) => total + (result.status === 'fulfilled' ? result.value.inserted : 0),
    0,
  );

  const feeds = await Promise.allSettled(SOURCE_IDS.map((source) => getFeed(source)));
  const feedItemsAll = feeds.flatMap((result) =>
    result.status === 'fulfilled' ? result.value.items : [],
  );

  const archiveItemsAll = archiveItems();

  await rememberFeedItems(feedItemsAll);
  await rememberTranslatedItems(archiveItemsAll);

  return {
    sitemap,
    inserted,
    feed: feedItemsAll.length,
    archive: archiveItemsAll.length,
    catalog: await countCatalog(),
  };
}
