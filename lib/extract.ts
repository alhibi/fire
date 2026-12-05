import { parseHTML } from 'linkedom';
import { cleanText, wordsIn } from './html';
import {
  SOURCES,
  itemId,
  kindOf,
  plausibleTitle,
  sectionOf,
  sourceOfHost,
  upgradeImage,
} from './sources';
import type { Article, ArticleMeta, ExtractionResult, ItemKind, SourceId } from './types';

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const TTL = 45 * 60 * 1000;

type CacheEntry = { at: number; result: ExtractionResult };
const globalForCache = globalThis as unknown as { __ffArticleCache?: Map<string, CacheEntry> };
const cache = (globalForCache.__ffArticleCache ??= new Map<string, CacheEntry>());

const KILL_TAGS =
  'script,style,noscript,iframe,form,input,textarea,select,option,svg,audio,video,source,track,button,nav,aside,footer,header,template,link,meta,object,embed,canvas';

const BAD_CLASS =
  /(newsletter|subscribe|subscription|paywall|promo|advert|advertisement|sponsor|share|social|related|recirc|recommend|listen|player|cookie|consent|banner|signup|sign-up|donate|membership|support-us|more-from|read-next|also-read|inline-cta|audio)/i;

const PROMO =
  /(prefer aeon|syndicate this|republish|support aeon|subscribe to aeon|aeon newsletter|donate to aeon)/i;

const MAX_INLINE_IMAGE = 1600;

const ALLOWED_ATTRS: Record<string, string[]> = {
  a: ['href', 'target', 'rel'],
  img: ['src', 'alt', 'loading', 'decoding', 'referrerpolicy'],
  p: [],
  div: [],
  span: [],
  h2: [],
  h3: [],
  h4: [],
  ul: [],
  ol: [],
  li: [],
  em: [],
  i: [],
  strong: [],
  b: [],
  br: [],
  hr: [],
  sup: [],
  sub: [],
  figure: [],
  figcaption: [],
  blockquote: [],
  cite: [],
};

function typeOf(node: unknown): string[] {
  const value = (node as Record<string, unknown> | null)?.['@type'];
  if (Array.isArray(value)) return value.map(String);
  return value ? [String(value)] : [];
}

function jsonLdNodes(doc: any): any[] {
  const nodes: any[] = [];
  const scripts = Array.from(doc.querySelectorAll('script[type="application/ld+json"]')) as any[];
  for (const script of scripts) {
    const raw = String(script.textContent ?? '').trim();
    if (!raw) continue;
    try {
      const data = JSON.parse(raw);
      const queue: any[] = Array.isArray(data) ? [...data] : [data];
      while (queue.length) {
        const node = queue.shift();
        if (!node || typeof node !== 'object') continue;
        nodes.push(node);
        if (Array.isArray(node['@graph'])) queue.push(...node['@graph']);
        if (Array.isArray(node.mainEntity)) queue.push(...node.mainEntity);
      }
    } catch {
      /* ignore malformed blocks */
    }
  }
  return nodes;
}

function authorName(node: any): string | undefined {
  const author = node?.author;
  if (!author) return undefined;
  const list = Array.isArray(author) ? author : [author];
  const names = list
    .map((entry: any) => (typeof entry === 'string' ? entry : entry?.name))
    .filter((name: unknown): name is string => typeof name === 'string' && name.trim().length > 0)
    .map((name: string) => name.trim());
  return names.length ? Array.from(new Set(names)).join(' · ') : undefined;
}

function pickImage(value: any): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = pickImage(entry);
      if (found) return found;
    }
    return undefined;
  }
  if (typeof value === 'object' && typeof value.url === 'string') return value.url;
  return undefined;
}

function metaContent(doc: any, selectors: string[]): string | undefined {
  for (const selector of selectors) {
    const value = doc.querySelector(selector)?.getAttribute('content');
    if (value) return value;
  }
  return undefined;
}

function cleanTitle(raw?: string): string {
  if (!raw) return '';
  return cleanText(raw)
    .replace(/\s*[|·–—]\s*(Psyche|Aeon|Noema)\b.*$/i, '')
    .trim();
}

function unwrap(node: any) {
  const parent = node?.parentNode;
  if (!parent) return;
  while (node.firstChild) parent.insertBefore(node.firstChild, node);
  parent.removeChild(node);
}

function sanitize(container: any, doc: any, base: string): void {
  container.querySelectorAll(KILL_TAGS).forEach((node: any) => node.remove());
  container.querySelectorAll('[class]').forEach((node: any) => {
    if (BAD_CLASS.test(String(node.getAttribute('class') ?? ''))) node.remove();
  });

  // Listening bars leave a text remnant behind after their button is removed.
  Array.from(container.children as any[]).forEach((child: any) => {
    const text = String(child.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (/^(listen to this|listen|play)\b/i.test(text) && text.length < 140) child.remove();
  });

  // Noema opens its essay with a collapsible author-credits panel. It is
  // metadata for the page, not prose, and reads as a stray fragment here.
  container.querySelectorAll('div').forEach((node: any) => {
    const label = String(node.querySelector('.title, .toggle')?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (/^credits$/i.test(label)) node.remove();
  });

  container.querySelectorAll('picture').forEach((picture: any) => {
    const img = picture.querySelector('img');
    if (img) picture.replaceWith(img);
    else picture.remove();
  });

  container.querySelectorAll('span').forEach((span: any) => unwrap(span));

  container.querySelectorAll('h1').forEach((heading: any) => {
    const replacement = doc.createElement('h2');
    replacement.innerHTML = heading.innerHTML;
    heading.replaceWith(replacement);
  });

  container.querySelectorAll('img').forEach((img: any) => {
    let src = img.getAttribute('src') ?? img.getAttribute('data-src') ?? '';
    if (!src) {
      const srcset = img.getAttribute('srcset') ?? '';
      src = srcset.split(',')[0]?.trim().split(/\s+/)[0] ?? '';
    }
    if (!src) {
      img.remove();
      return;
    }
    let resolved: URL;
    try {
      resolved = new URL(src, base);
    } catch {
      img.remove();
      return;
    }
    if (!/^https?:$/.test(resolved.protocol)) {
      img.remove();
      return;
    }
    if (resolved.searchParams.has('width')) {
      const width = Number(resolved.searchParams.get('width'));
      if (!Number.isFinite(width) || width > MAX_INLINE_IMAGE) {
        resolved.searchParams.set('width', String(MAX_INLINE_IMAGE));
      }
    }
    const alt = img.getAttribute('alt') ?? '';
    Array.from(img.attributes as any).forEach((attr: any) => img.removeAttribute(attr.name));
    img.setAttribute('src', resolved.toString());
    img.setAttribute('alt', alt);
    img.setAttribute('loading', 'lazy');
    img.setAttribute('decoding', 'async');
    img.setAttribute('referrerpolicy', 'no-referrer');

    const parent = img.parentElement;
    if (parent && parent.tagName.toLowerCase() === 'figure') return;
    const figure = doc.createElement('figure');
    img.replaceWith(figure);
    figure.appendChild(img);

    if (parent) {
      const parentTag = parent.tagName.toLowerCase();
      const parentText = String(parent.textContent ?? '').trim();
      if (parentTag === 'p' && parentText.length === 0) {
        parent.replaceWith(figure);
      }
    }
  });

  container.querySelectorAll('figure').forEach((figure: any) => {
    if (!figure.querySelector('img') && !String(figure.textContent ?? '').trim()) figure.remove();
  });

  container.querySelectorAll('a').forEach((anchor: any) => {
    const href = anchor.getAttribute('href');
    if (!href) {
      unwrap(anchor);
      return;
    }
    let resolved: URL;
    try {
      resolved = new URL(href, base);
    } catch {
      unwrap(anchor);
      return;
    }
    if (!/^https?:$/.test(resolved.protocol)) {
      unwrap(anchor);
      return;
    }
    Array.from(anchor.attributes as any).forEach((attr: any) => anchor.removeAttribute(attr.name));
    anchor.setAttribute('href', resolved.toString());
    anchor.setAttribute('target', '_blank');
    anchor.setAttribute('rel', 'noopener noreferrer');
  });

  container.querySelectorAll('*').forEach((element: any) => {
    const tag = element.tagName.toLowerCase();
    const allowed = ALLOWED_ATTRS[tag];
    if (!allowed) {
      unwrap(element);
      return;
    }
    Array.from(element.attributes as any).forEach((attr: any) => {
      if (!allowed.includes(String(attr.name).toLowerCase())) element.removeAttribute(attr.name);
    });
  });

  container.querySelectorAll('p, div, figure, figcaption, li').forEach((element: any) => {
    if (!String(element.textContent ?? '').trim() && !element.querySelector('img')) element.remove();
  });

  // Publisher promo blocks ("Prefer Aeon on Google", "Syndicate this essay") live
  // inside the content container but are not part of the article.
  Array.from(container.children as any[]).forEach((child: any) => {
    if (String(child.tagName ?? '').toLowerCase() !== 'div') return;
    if (child.querySelector('p')) return;
    const text = String(child.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (text.length < 240 && PROMO.test(text)) child.remove();
  });
}

function baseMeta(source: SourceId, url: string): ArticleMeta {
  return {
    id: itemId(source, url),
    source,
    url,
    title: plausibleTitle(url),
    section: sectionOf(url, source) || undefined,
    kind: 'essay' as ItemKind,
  };
}

export async function extractArticle(rawUrl: string): Promise<ExtractionResult> {
  const parsed = new URL(rawUrl);
  const source = sourceOfHost(parsed.host);
  if (!source || parsed.protocol !== 'https:') {
    throw new Error('source-not-allowed');
  }

  const key = parsed.toString();
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < TTL) return cached.result;

  const fallback = baseMeta(source, key);

  let html: string;
  try {
    const response = await fetch(key, {
      cache: 'no-store',
      headers: {
        'user-agent': UA,
        accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'accept-language': 'en-GB,en;q=0.9',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      const failed: ExtractionResult = { ok: false, reason: 'unavailable', meta: fallback };
      cache.set(key, { at: Date.now(), result: failed });
      return failed;
    }
    html = await response.text();
  } catch {
    return { ok: false, reason: 'unavailable', meta: fallback };
  }

  const { document } = parseHTML(html) as unknown as { document: any };
  const nodes = jsonLdNodes(document);
  const articleNode = nodes.find((node) => typeOf(node).some((type) => /article|blogposting/i.test(type)));

  const ogTitle = metaContent(document, ['meta[property="og:title"]']);
  const ogDescription = metaContent(document, [
    'meta[property="og:description"]',
    'meta[name="description"]',
  ]);
  const ogImage = metaContent(document, ['meta[property="og:image"]']);
  const ogImageAlt = metaContent(document, ['meta[property="og:image:alt"]']);
  const published =
    (articleNode?.datePublished as string | undefined) ??
    metaContent(document, ['meta[property="article:published_time"]']) ??
    document.querySelector('time[datetime]')?.getAttribute('datetime') ??
    undefined;

  const heading = document.querySelector('h1');
  const byline =
    document.querySelector('a[href^="/authors/"]')?.textContent ??
    document.querySelector('a[href^="/author/"]')?.textContent ??
    document.querySelector('a[href^="/users/"]')?.textContent ??
    '';

  const meta: ArticleMeta = {
    ...fallback,
    title: cleanTitle(articleNode?.headline ?? ogTitle ?? heading?.textContent) || fallback.title,
    author: authorName(articleNode) ?? cleanText(byline) ?? undefined,
    publishedAt: published ? new Date(published).toISOString() : undefined,
    dek: cleanText(articleNode?.description ?? ogDescription ?? '') || undefined,
    heroImage: upgradeImage(pickImage(articleNode?.image) ?? ogImage, 1800),
    imageAlt: ogImageAlt ?? undefined,
    section:
      cleanText(articleNode?.articleSection ?? '').replace(/^uncategorized$/i, '') ||
      fallback.section,
    kind: kindOf(key, source),
  };

  // A video page only carries a short blurb; presenting it as a finished
  // article would misrepresent the source.
  if (meta.kind === 'video') {
    const video: ExtractionResult = { ok: false, reason: 'video', meta };
    cache.set(key, { at: Date.now(), result: video });
    return video;
  }

  const container =
    document.querySelector('.article-content') ??
    document.querySelector('[class*="article-content"]') ??
    document.querySelector('#article-content') ??
    // Noema's WordPress theme keeps the essay under `.entry-content`.
    document.querySelector('.entry-content') ??
    document.querySelector('article .post-inner');

  if (!container) {
    const noBody: ExtractionResult = { ok: false, reason: 'no-body', meta };
    cache.set(key, { at: Date.now(), result: noBody });
    return noBody;
  }

  if (articleNode?.isAccessibleForFree === false) {
    const blocked: ExtractionResult = { ok: false, reason: 'blocked', meta };
    cache.set(key, { at: Date.now(), result: blocked });
    return blocked;
  }

  sanitize(container, document, key);

  const text = String(container.textContent ?? '');
  const words = wordsIn(text);
  if (words < 80) {
    const thin: ExtractionResult = { ok: false, reason: 'no-body', meta };
    cache.set(key, { at: Date.now(), result: thin });
    return thin;
  }

  const article: Article = {
    ...meta,
    html: String(container.innerHTML ?? ''),
    words,
    minutes: Math.max(1, Math.round(words / 235)),
    fetchedAt: Date.now(),
  };

  const result: ExtractionResult = { ok: true, meta, article };
  cache.set(key, { at: Date.now(), result });
  return result;
}

export function sourceOrigin(source: SourceId): string {
  return SOURCES[source].origin;
}
