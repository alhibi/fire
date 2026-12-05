import { cleanText, decodeEntities } from './html';
import { getFeed } from './feeds';
import {
  insertCatalogItems,
  countCatalog,
  rememberFeedItems,
  rememberTranslatedItems,
} from './catalog';
import {
  SOURCES,
  SOURCE_IDS,
  itemId,
  isArticleSection,
  kindOf,
  plausibleTitle,
  sectionOf,
} from './sources';
import type { FeedItem, SourceId } from './types';
import archive from './translation-archive.generated.json';

/**
 * One-time (and idempotent) catalog discovery.
 *
 * The feeds expose only the newest twenty items. The publishers' sitemaps list
 * their whole article archive, so we use those URLs to remember the older
 * pieces. Sitemap entries have no title, author or standfirst; the slug is a
 * usable title until a reader opens the article and the real metadata is
 * stored. Feed and archive records always win over these placeholders.
 */

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

function sitemapItems(source: SourceId, xml: string): FeedItem[] {
  const items: FeedItem[] = [];
  const seen = new Set<string>();

  for (const match of xml.matchAll(/<url>([\s\S]*?)<\/url>/gi)) {
    const block = match[1] ?? '';
    const loc = cleanText(decodeEntities(/<loc>([^<]+)<\/loc>/i.exec(block)?.[1] ?? ''));
    if (!loc) continue;

    let parsed: URL;
    try {
      parsed = new URL(loc);
    } catch {
      continue;
    }
    if (!/^https?:$/.test(parsed.protocol)) continue;
    const parts = parsed.pathname.split('/').filter(Boolean);
    // Noema publishes articles at the root; the others use a section prefix.
    if (source !== 'noema' && parts.length < 2) continue;

    const kind = kindOf(parsed.toString(), source);
    const section = sectionOf(parsed.toString(), source);
    if (kind === 'video' || (source !== 'noema' && !isArticleSection(source, section))) continue;

    const id = itemId(source, parsed.toString());
    if (seen.has(id)) continue;
    seen.add(id);

    const lastmod = cleanText(/<lastmod>([^<]+)<\/lastmod>/i.exec(block)?.[1] ?? '');
    const image = cleanText(
      decodeEntities(/<image:loc>([^<]+)<\/image:loc>/i.exec(block)?.[1] ?? ''),
    );
    const published = lastmod ? new Date(lastmod) : null;

    items.push({
      id,
      source,
      title: plausibleTitle(parsed.toString()),
      url: parsed.toString(),
      publishedAt:
        published && !Number.isNaN(published.getTime()) ? published.toISOString() : undefined,
      image: image || undefined,
      section: section || undefined,
      kind,
    });
  }

  return items;
}

async function fetchSitemaps(source: SourceId): Promise<FeedItem[]> {
  const urls = SOURCES[source].sitemapUrls ?? [SOURCES[source].sitemapUrl];
  const pages = await Promise.allSettled(
    urls.map(async (sitemapUrl) => {
      const response = await fetch(sitemapUrl, {
        cache: 'no-store',
        headers: {
          'user-agent': UA,
          accept: 'application/xml, text/xml;q=0.9, */*;q=0.8',
        },
        signal: AbortSignal.timeout(45_000),
      });
      if (!response.ok) throw new Error(`sitemap ${source} ${response.status}`);
      return sitemapItems(source, await response.text());
    }),
  );

  const items = pages.flatMap((page) => (page.status === 'fulfilled' ? page.value : []));
  if (!items.length) throw new Error(`sitemap ${source} empty`);
  return items;
}

function archiveItems(): FeedItem[] {
  return Object.values(archive.records).map((record) => ({
    id: record.id,
    source: record.source as SourceId,
    title: record.title,
    url: record.url,
    section: sectionOf(record.url, record.source as SourceId) || undefined,
    kind: kindOf(record.url, record.source as SourceId),
  }));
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
  const items = await fetchSitemaps(source);
  const inserted = await insertCatalogItems(items, { strict: true });
  return { source, sitemap: items.length, inserted };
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
