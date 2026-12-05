import { rememberFeedItems } from './catalog';
import { cleanText, decodeEntities } from './html';
import { SOURCES, itemId, kindOf, sectionOf } from './sources';
import type { FeedItem, FeedSnapshot, SourceId } from './types';

const TTL = 20 * 60 * 1000;
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

type CacheEntry = { at: number; snap: FeedSnapshot; persisted: boolean };

const globalForCache = globalThis as unknown as { __ffFeedCache?: Map<SourceId, CacheEntry> };
const cache = (globalForCache.__ffFeedCache ??= new Map<SourceId, CacheEntry>());

function tagAll(source: string, name: string): string[] {
  const re = new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'gi');
  const out: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) out.push(match[1] ?? '');
  return out;
}

function unwrapCdata(value: string): string {
  const trimmed = value.trim();
  const cdata = trimmed.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/);
  return cdata ? cdata[1] : trimmed;
}

function firstText(source: string, name: string): string {
  const values = tagAll(source, name);
  return values.length ? cleanText(unwrapCdata(values[0])) : '';
}

function attributeIn(source: string, tag: string, attribute: string): string | undefined {
  const re = new RegExp(`<${tag}\\b[^>]*\\b${attribute}\\s*=\\s*["']([^"']+)["']`, 'i');
  const value = re.exec(source)?.[1];
  return value ? decodeEntities(value) : undefined;
}

function imageIn(html: string): { src?: string; alt?: string } {
  const tag = html.match(/<img\b[^>]*>/i)?.[0];
  if (!tag) return {};
  const src =
    /\bsrc\s*=\s*"([^"]+)"/i.exec(tag)?.[1] ??
    /\bsrc\s*=\s*'([^']+)'/i.exec(tag)?.[1] ??
    /\bdata-src\s*=\s*"([^"]+)"/i.exec(tag)?.[1];
  const alt =
    /\balt\s*=\s*"([^"]*)"/i.exec(tag)?.[1] ?? /\balt\s*=\s*'([^']*)'/i.exec(tag)?.[1] ?? '';
  return {
    src: src ? decodeEntities(src) : undefined,
    alt: decodeEntities(alt),
  };
}

function excerptIn(description: string): string {
  const paragraphs = Array.from(description.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi))
    .map((m) => cleanText(m[1] ?? ''))
    .filter(Boolean);

  const usable = paragraphs.filter(
    (p) =>
      !/^[-–—]\s*by\b/i.test(p) &&
      !/^(read|watch|listen)\s+on\s+/i.test(p) &&
      !/^the post\b.+\.appeared first on\b/i.test(p),
  );
  const ranked = usable.filter((p) => p.length > 40);
  if (ranked.length) return ranked[0];
  if (usable.length) return usable.sort((a, b) => b.length - a.length)[0];
  return '';
}

function parseDate(value: string): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return undefined;
  return date.toISOString();
}

export function parseItems(source: SourceId, xml: string): FeedItem[] {
  const blocks = Array.from(xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)).map(
    (m) => m[1] ?? '',
  );
  const seen = new Set<string>();
  const items: FeedItem[] = [];

  for (const block of blocks) {
    const title = cleanText(unwrapCdata(firstText(block, 'title')));
    const link = firstText(block, 'link') || cleanText(unwrapCdata(tagAll(block, 'guid')[0] ?? ''));
    if (!title || !link || !/^https?:\/\//i.test(link)) continue;

    const description = unwrapCdata(tagAll(block, 'description')[0] ?? '');
    const content = unwrapCdata(tagAll(block, 'content:encoded')[0] ?? '');
    // Noema's `description` is only a WordPress footer; the standfirst lives at
    // the top of `content:encoded`. Other feeds keep their short description.
    const excerptSource = source === 'noema' && content ? content : description;
    const image = imageIn(excerptSource);
    const author = cleanText(unwrapCdata(tagAll(block, 'dc:creator')[0] ?? '')) || undefined;
    const publishedAt = parseDate(cleanText(unwrapCdata(tagAll(block, 'pubDate')[0] ?? '')));

    const thumbnail = attributeIn(block, 'media:thumbnail', 'url');
    const enclosure =
      /<enclosure\b[^>]*\burl\s*=\s*"([^"]+)"/i.exec(block)?.[1] ??
      /<media:content\b[^>]*\burl\s*=\s*"([^"]+)"/i.exec(block)?.[1] ??
      thumbnail;
    const categories = tagAll(block, 'category')
      .map((value) => cleanText(unwrapCdata(value)))
      .filter((value) => value && !/^uncategorized$/i.test(value));

    const id = itemId(source, link);
    if (seen.has(id)) continue;
    seen.add(id);

    items.push({
      id,
      source,
      title,
      url: link,
      author,
      publishedAt,
      excerpt: excerptIn(excerptSource) || undefined,
      image: image.src ?? (enclosure ? decodeEntities(enclosure) : undefined),
      imageAlt: image.alt || undefined,
      section:
        (source === 'noema' ? categories[0] : undefined) || sectionOf(link, source) || undefined,
      kind: kindOf(link, source),
    });
  }

  return items.sort((a, b) => {
    const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    return tb - ta;
  });
}

async function requestFeed(source: SourceId): Promise<FeedSnapshot> {
  const response = await fetch(SOURCES[source].feedUrl, {
    cache: 'no-store',
    headers: {
      'user-agent': UA,
      accept: 'application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8',
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`feed ${source} ${response.status}`);

  const xml = await response.text();
  const items = parseItems(source, xml);
  if (!items.length) throw new Error(`feed ${source} empty`);

  return { source, fetchedAt: Date.now(), items };
}

export async function getFeed(source: SourceId, options: { force?: boolean } = {}): Promise<FeedSnapshot> {
  const cached = cache.get(source);
  if (!options.force && cached && Date.now() - cached.at < TTL) return cached.snap;

  try {
    const snap = await requestFeed(source);
    const known = new Set(
      cached?.persisted ? cached.snap.items.map((item) => item.id) : [],
    );
    const fresh = snap.items.filter((item) => !known.has(item.id));
    // Keep the catalog after the feed rotates. Only genuinely new rows are
    // written; a failed write leaves the cache unpersisted so the next request
    // retries instead of losing an article silently.
    const saved = fresh.length
      ? await rememberFeedItems(fresh).catch(() => false)
      : Boolean(cached?.persisted);
    cache.set(source, { at: Date.now(), snap, persisted: saved });
    return snap;
  } catch (error) {
    if (cached) return { ...cached.snap, stale: true };
    throw error;
  }
}

export async function getLatest(source: SourceId): Promise<FeedItem | null> {
  try {
    const snap = await getFeed(source);
    return snap.items[0] ?? null;
  } catch {
    return null;
  }
}
