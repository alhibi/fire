import archive from './editorial-archive.generated.json';
import manifest from '../data/editorial/manifest.json';
import { EDITORIAL_BADGE, EDITORIAL_REVIEWED_AT } from './editorial-constants';
import type { Translation } from './translate';
import type { ArticleMeta, SourceId } from './types';
import { itemId, plausibleTitle, sectionOf } from './sources';

export { EDITORIAL_BADGE, EDITORIAL_REVIEWED_AT };

/**
 * The curated editorial collection.
 *
 * These editions were written directly from the English source for this app,
 * not produced by the machine translator. They are committed to the repository,
 * embedded in the Worker bundle and resolved by URL before any other edition,
 * so the collection survives feed rotation, provider outages and redeploys.
 */

type EditorialArchive = {
  generatedAt?: number;
  records?: Record<string, unknown>;
};

type EditorialEntry = {
  key: string;
  source: SourceId;
  url: string;
  title: string;
  dek: string;
  author: string;
  publishedAt: string;
  words: number;
  sourceDigest: string;
};

const ARCHIVE = archive as unknown as EditorialArchive;
const ENTRIES = (manifest as unknown as { editions: EditorialEntry[] }).editions;
const ENTRY_BY_URL = new Map(ENTRIES.map((entry) => [entry.url, entry]));

/**
 * The English metadata the collection was translated from.
 *
 * It is kept separately from the edition on purpose: the edition carries the
 * Arabic title and body, while a reading page whose source has vanished still
 * needs the real headline, byline and date for its header.
 */
export function editorialMeta(url: string): EditorialEntry | null {
  return ENTRY_BY_URL.get(url) ?? null;
}

/** A reading-page header for a curated essay whose source cannot be fetched. */
export function editorialArticleMeta(url: string, source: SourceId): ArticleMeta | null {
  const entry = editorialMeta(url);
  if (!entry) return null;
  return {
    id: itemId(source, url),
    source,
    url,
    title: entry.title.trim() || plausibleTitle(url),
    dek: entry.dek.trim() || undefined,
    author: entry.author.trim() || undefined,
    publishedAt: entry.publishedAt || undefined,
    section: sectionOf(url, source) || undefined,
    kind: 'essay',
  };
}
export function isEditorialEdition(value: unknown): value is Translation {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<Translation>;
  return (
    record.engine === 'editorial' &&
    record.editorial === true &&
    typeof record.url === 'string' &&
    record.url.length > 0 &&
    (record.source === 'psyche' || record.source === 'aeon' || record.source === 'noema') &&
    typeof record.id === 'string' &&
    record.id.length > 0 &&
    typeof record.title === 'string' &&
    record.title.trim().length > 0 &&
    (record.dek === undefined || typeof record.dek === 'string') &&
    typeof record.html === 'string' &&
    record.html.trim().length > 0 &&
    typeof record.words === 'number' &&
    record.words > 0 &&
    typeof record.minutes === 'number' &&
    record.minutes > 0 &&
    typeof record.blocks === 'number' &&
    record.blocks > 0
  );
}

/** The editorial edition of a URL, if this collection contains one. */
export function editorialEdition(url: string): Translation | null {
  const records = ARCHIVE.records ?? {};
  for (const value of Object.values(records)) {
    if (isEditorialEdition(value) && value.url === url) return value;
  }
  return null;
}

/** A stable list for pages and tests; order follows the archive. */
export function editorialEditions(): Translation[] {
  return Object.values(ARCHIVE.records ?? {}).filter(isEditorialEdition);
}

export function editorialCounts(): { total: number } & Record<SourceId, number> {
  const counts = { total: 0, psyche: 0, aeon: 0, noema: 0 };
  for (const edition of editorialEditions()) {
    counts.total += 1;
    counts[edition.source] += 1;
  }
  return counts;
}
