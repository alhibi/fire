import { cleanText, decodeEntities } from './html';
import {
  isArticleSection,
  itemId,
  kindOf,
  plausibleTitle,
  sectionOf,
} from './sources';
import type { FeedItem, SourceId } from './types';

/**
 * Sitemap reading, kept free of network and database code so it can be tested
 * directly.
 *
 * Publishers change sitemap shape without notice. The important distinction is
 * `<urlset>` (a list of pages) versus `<sitemapindex>` (a list of other
 * sitemap files). Treating an index as a urlset yields zero articles, and the
 * archive silently stops growing — so both are understood here, and the
 * caller decides how deep to crawl.
 */

/** Child sitemap locations, in document order. */
export function childSitemaps(xml: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const match of xml.matchAll(/<sitemap(?:\s[^>]*)?>([\s\S]*?)<\/sitemap>/gi)) {
    const loc = cleanText(
      decodeEntities(/<loc>([\s\S]*?)<\/loc>/i.exec(match[1] ?? '')?.[1] ?? ''),
    );
    if (!loc || seen.has(loc)) continue;
    if (!/^https?:\/\//i.test(loc)) continue;
    seen.add(loc);
    out.push(loc);
  }
  return out;
}

export function isSitemapIndex(xml: string): boolean {
  return /<sitemapindex[\s>]/i.test(xml) || childSitemaps(xml).length > 0;
}

/**
 * Every article URL in one sitemap document.
 *
 * Sitemaps carry no title, byline or standfirst, so the slug is used as a
 * placeholder until the article is opened (feed and article records always
 * outrank it in the catalog). Non-article pages — section fronts, topic hubs,
 * videos — are excluded here rather than polluting the archive.
 */
export function sitemapArticleItems(source: SourceId, xml: string): FeedItem[] {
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
    // Noema publishes articles at the site root; the others use a section prefix.
    if (source !== 'noema' && parts.length < 2) continue;

    const kind = kindOf(parsed.toString(), source);
    const section = sectionOf(parsed.toString(), source);
    if (kind === 'video') continue;
    if (source !== 'noema' && !isArticleSection(source, section)) continue;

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
