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
    if (parts.length < 2) continue;

    const kind = kindOf(parsed.toString());
    const section = sectionOf(parsed.toString());
    if (kind === 'video' || !isArticleSection(source, section)) continue;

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

async function fetchSitemap(source: SourceId): Promise<FeedItem[]> {
  const response = await fetch(SOURCES[source].sitemapUrl, {
    cache: 'no-store',
    headers: {
      'user-agent': UA,
      accept: 'application/xml, text/xml;q=0.9, */*;q=0.8',
    },
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) throw new Error(`sitemap ${source} ${response.status}`);
  return sitemapItems(source, await response.text());
}

function archiveItems(): FeedItem[] {
  return Object.values(archive.records).map((record) => ({
    id: record.id,
    source: record.source as SourceId,
    title: record.title,
    url: record.url,
    section: sectionOf(record.url) || undefined,
    kind: kindOf(record.url),
  }));
}

export interface CatalogSyncResult {
  sitemap: number;
  inserted: number;
  feed: number;
  archive: number;
  catalog: number;
}

export async function syncCatalogFromSources(): Promise<CatalogSyncResult> {
  const sitemaps = await Promise.allSettled(SOURCE_IDS.map((source) => fetchSitemap(source)));
  const sitemapItemsAll = sitemaps.flatMap((result) =>
    result.status === 'fulfilled' ? result.value : [],
  );

  const feeds = await Promise.allSettled(SOURCE_IDS.map((source) => getFeed(source)));
  const feedItemsAll = feeds.flatMap((result) =>
    result.status === 'fulfilled' ? result.value.items : [],
  );

  const archiveItemsAll = archiveItems();

  const inserted = await insertCatalogItems(sitemapItemsAll);
  await rememberFeedItems(feedItemsAll);
  await rememberTranslatedItems(archiveItemsAll);

  return {
    sitemap: sitemapItemsAll.length,
    inserted,
    feed: feedItemsAll.length,
    archive: archiveItemsAll.length,
    catalog: await countCatalog(),
  };
}
