import type { ItemKind, SourceId } from './types';

export interface SourceConfig {
  id: SourceId;
  name: string;
  arabic: string;
  element: string;
  tagline: string;
  blurb: string;
  origin: string;
  feedUrl: string;
  sitemapUrl: string;
  /** The short editorial line shown on the gate. */
  prompt: string;
  /** Line shown in the reading room header. */
  room: string;
}

export const SOURCES: Record<SourceId, SourceConfig> = {
  psyche: {
    id: 'psyche',
    name: 'PSYCHE',
    arabic: 'عالم اللهب',
    element: 'اللهب',
    tagline: 'النفس، الشعور، والتجربة الإنسانية',
    blurb: 'علم النفس والسلوك والعلاقات، مكتوباً من داخل التجربة الإنسانية.',
    origin: 'https://psyche.co',
    feedUrl: 'https://psyche.co/feed.rss',
    sitemapUrl: 'https://assets.psyche.co/sitemaps/psyche/main.xml',
    prompt: 'ما يعتمل في الداخل',
    room: 'غرفة دافئة للقراءة',
  },
  aeon: {
    id: 'aeon',
    name: 'AEON',
    arabic: 'عالم الصقيع',
    element: 'الصقيع',
    tagline: 'الفلسفة، العلوم، والأسئلة الكبرى',
    blurb: 'مقالات طويلة في الفلسفة والعلوم والثقافة، تُقرأ على مهل.',
    origin: 'https://aeon.co',
    feedUrl: 'https://aeon.co/feed.rss',
    sitemapUrl: 'https://assets.aeon.co/sitemaps/aeon/main.xml',
    prompt: 'ما يتّسع أمام الفكر',
    room: 'غرفة باردة للقراءة',
  },
};

export const SOURCE_IDS: SourceId[] = ['psyche', 'aeon'];

export function asSourceId(value: string | undefined | null): SourceId | null {
  return value === 'psyche' || value === 'aeon' ? value : null;
}

export function sourceOfHost(host: string): SourceId | null {
  const h = host.toLowerCase().replace(/^www\./, '');
  if (h === 'psyche.co') return 'psyche';
  if (h === 'aeon.co') return 'aeon';
  return null;
}

export function isAllowedUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return false;
    return sourceOfHost(url.host) !== null;
  } catch {
    return false;
  }
}

export function itemId(source: SourceId, url: string): string {
  try {
    const path = new URL(url).pathname.replace(/^\/+|\/+$/g, '');
    return `${source}:${path}`;
  } catch {
    return `${source}:${url}`;
  }
}

export function readHref(source: SourceId, url: string): string {
  try {
    const path = new URL(url).pathname.replace(/^\/+|\/+$/g, '');
    return `/read/${source}/${path}`;
  } catch {
    return '/';
  }
}

const SMALL_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'from', 'in', 'into', 'is', 'are',
  'of', 'on', 'or', 'over', 'per', 'the', 'to', 'under', 'via', 'with', 'within', 'without',
]);

const ACRONYMS: Record<string, string> = {
  adhd: 'ADHD',
  ai: 'AI',
  aids: 'AIDS',
  api: 'API',
  ceo: 'CEO',
  covid: 'COVID',
  dna: 'DNA',
  eu: 'EU',
  gdp: 'GDP',
  hiv: 'HIV',
  lgbtq: 'LGBTQ',
  nato: 'NATO',
  ocd: 'OCD',
  ptsd: 'PTSD',
  rna: 'RNA',
  uk: 'UK',
  un: 'UN',
  us: 'US',
  usa: 'USA',
};

export function prettySlug(slug: string): string {
  let decoded = slug;
  try {
    decoded = decodeURIComponent(slug);
  } catch {
    /* keep the raw segment */
  }

  return decoded
    .split('-')
    .filter(Boolean)
    .map((word, index) => {
      const lower = word.toLowerCase();
      if (ACRONYMS[lower]) return ACRONYMS[lower];
      if (index > 0 && SMALL_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(' ');
}

/** The source's own section, read from the article path — never invented. */
export function sectionOf(url: string): string {
  try {
    const seg = new URL(url).pathname.split('/').filter(Boolean)[0] ?? '';
    return prettySlug(seg);
  } catch {
    return '';
  }
}

/** Sitemap entries are only articles for these first path segments. */
const ARTICLE_SECTIONS: Record<SourceId, Set<string>> = {
  psyche: new Set(['ideas', 'essays', 'guides', 'turning points', 'notes to self']),
  aeon: new Set(['essays', 'ideas', 'conversations']),
};

export function articleSections(source: SourceId): string[] {
  return Array.from(ARTICLE_SECTIONS[source]);
}

export function isArticleSection(source: SourceId, section: string | undefined): boolean {
  return Boolean(section && ARTICLE_SECTIONS[source].has(section.toLowerCase()));
}

export function kindOf(url: string): ItemKind {
  try {
    const seg = new URL(url).pathname.split('/').filter(Boolean)[0] ?? '';
    if (seg === 'videos') return 'video';
    if (seg === 'conversations') return 'conversation';
    if (seg === 'guides') return 'guide';
    if (seg === 'ideas') return 'idea';
    if (seg === 'essays' || seg === 'turning-points') return 'essay';
    return 'other';
  } catch {
    return 'other';
  }
}

/** Ask the image CDN for a generous width without touching the crop. */
export function upgradeImage(url: string | undefined, width = 1600): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    if (!u.searchParams.has('width')) return url;
    u.searchParams.set('width', String(width));
    u.searchParams.set('quality', '82');
    return u.toString();
  } catch {
    return url;
  }
}

/**
 * The image CDN takes a width, so hand the browser a real srcset instead of one
 * large file: phones download a quarter of the bytes of the desktop crop.
 */
export function imageSrcSet(
  url: string | undefined,
  widths: number[],
  quality = 78,
): string | undefined {
  if (!url) return undefined;
  try {
    const base = new URL(url);
    if (!base.searchParams.has('width')) return undefined;
    return widths
      .map((width) => {
        const next = new URL(base);
        next.searchParams.set('width', String(width));
        next.searchParams.set('quality', String(quality));
        return `${next.toString()} ${width}w`;
      })
      .join(', ');
  } catch {
    return undefined;
  }
}

export function imageAt(url: string | undefined, width: number): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    if (!u.searchParams.has('width')) return url;
    u.searchParams.set('width', String(width));
    u.searchParams.set('quality', '78');
    return u.toString();
  } catch {
    return url;
  }
}

export function plausibleTitle(url: string): string {
  try {
    const parts = new URL(url).pathname.split('/').filter(Boolean);
    const last = parts[parts.length - 1] ?? '';
    const words = prettySlug(last).replace(/\s+/g, ' ');
    return words || SOURCES.psyche.name;
  } catch {
    return '';
  }
}
