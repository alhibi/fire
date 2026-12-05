import type { ItemKind, SourceId } from './types';

export interface SourceConfig {
  id: SourceId;
  name: string;
  arabic: string;
  element: string;
  tagline: string;
  blurb: string;
  origin: string;
  /** Host shown to the reader, without the protocol. */
  domain: string;
  feedUrl: string;
  sitemapUrl: string;
  /** Sources whose archive is split across several sitemap files. */
  sitemapUrls?: string[];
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
    domain: 'psyche.co',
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
    domain: 'aeon.co',
    feedUrl: 'https://aeon.co/feed.rss',
    sitemapUrl: 'https://assets.aeon.co/sitemaps/aeon/main.xml',
    prompt: 'ما يتّسع أمام الفكر',
    room: 'غرفة باردة للقراءة',
  },
  noema: {
    id: 'noema',
    name: 'NOEMA',
    arabic: 'عالم التراب',
    element: 'التراب',
    tagline: 'التكنولوجيا، الفلسفة، ومستقبل الأرض',
    blurb: 'مقالات طويلة تقرأ التحولات الكبرى من التقنية إلى المناخ والفكر، من موقعٍ يجعل الأرض مركز السؤال.',
    origin: 'https://www.noemamag.com',
    domain: 'noemamag.com',
    feedUrl: 'https://www.noemamag.com/?feed=noemarss',
    sitemapUrl: 'https://www.noemamag.com/wpm-article-sitemap.xml',
    sitemapUrls: [
      'https://www.noemamag.com/wpm-article-sitemap.xml',
      'https://www.noemamag.com/wpm-article-sitemap2.xml',
      'https://www.noemamag.com/wpm-article-sitemap3.xml',
    ],
    prompt: 'ما تنبت به الأرض من فكر',
    room: 'غرفة ترابية للقراءة',
  },
};

export const SOURCE_IDS: SourceId[] = ['psyche', 'aeon', 'noema'];

export function asSourceId(value: string | undefined | null): SourceId | null {
  return SOURCE_IDS.includes(value as SourceId) ? (value as SourceId) : null;
}

export function sourceOfHost(host: string): SourceId | null {
  const h = host.toLowerCase().replace(/^www\./, '');
  if (h === 'psyche.co') return 'psyche';
  if (h === 'aeon.co') return 'aeon';
  if (h === 'noemamag.com') return 'noema';
  return null;
}

/** The visual system each source inherits. */
export type WorldMode = 'psy' | 'aeo' | 'noe';

export function worldMode(source: SourceId): WorldMode {
  if (source === 'psyche') return 'psy';
  if (source === 'aeon') return 'aeo';
  return 'noe';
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
export function sectionOf(url: string, source?: SourceId): string {
  // Noema publishes every essay at the site root. The slug is the title, not a
  // section, so inventing one here would mislabel the whole archive.
  if (source === 'noema') return '';
  try {
    const seg = new URL(url).pathname.split('/').filter(Boolean)[0] ?? '';
    return prettySlug(seg);
  } catch {
    return '';
  }
}

/** Sitemap entries are only articles for these first path segments. */
const ARTICLE_SECTIONS: Record<SourceId, Set<string>> = {
  // Psyche also publishes essays as "Life Stories" and profiles as
  // "Portraits"; leaving them out made "the complete archive" skip a whole
  // section of the magazine.
  psyche: new Set([
    'ideas',
    'essays',
    'guides',
    'turning points',
    'notes to self',
    'life stories',
    'portraits',
  ]),
  aeon: new Set(['essays', 'ideas', 'conversations']),
  // Noema's article sitemaps contain only articles and its URLs have no
  // section segment, so the sitemap itself is the eligibility boundary.
  noema: new Set(),
};

export function articleSections(source: SourceId): string[] {
  return Array.from(ARTICLE_SECTIONS[source]);
}

export function isArticleSection(source: SourceId, section: string | undefined): boolean {
  if (source === 'noema') return true;
  return Boolean(section && ARTICLE_SECTIONS[source].has(section.toLowerCase()));
}

export function kindOf(url: string, source?: SourceId): ItemKind {
  try {
    const seg = new URL(url).pathname.split('/').filter(Boolean)[0] ?? '';
    if (seg === 'videos' || seg === 'video') return 'video';
    if (source === 'noema') return 'essay';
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
    if (u.searchParams.has('width')) {
      u.searchParams.set('width', String(width));
      u.searchParams.set('quality', '82');
      return u.toString();
    }
    // Noema's imgix CDN uses `w`, not `width`.
    if (u.searchParams.has('w')) {
      u.searchParams.set('w', String(width));
      u.searchParams.set('q', '82');
      u.searchParams.set('auto', 'format');
      return u.toString();
    }
    return url;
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
    const widthKey = base.searchParams.has('width')
      ? 'width'
      : base.searchParams.has('w')
        ? 'w'
        : null;
    if (!widthKey) return undefined;
    return widths
      .map((width) => {
        const next = new URL(base);
        next.searchParams.set(widthKey, String(width));
        if (widthKey === 'width') next.searchParams.set('quality', String(quality));
        else {
          next.searchParams.set('q', String(quality));
          next.searchParams.set('auto', 'format');
        }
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
    if (u.searchParams.has('width')) {
      u.searchParams.set('width', String(width));
      u.searchParams.set('quality', '78');
      return u.toString();
    }
    if (u.searchParams.has('w')) {
      u.searchParams.set('w', String(width));
      u.searchParams.set('q', '78');
      u.searchParams.set('auto', 'format');
      return u.toString();
    }
    return url;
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
