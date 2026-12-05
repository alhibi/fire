import { TRANSLATION_VERSION } from '../../lib/translation-version';

/**
 * Merging rules for the prepared Arabic archive.
 *
 * `lib/translation-archive.generated.json` is committed: it is the only
 * translation archive that exists on Cloudflare Workers, where there is no
 * writable disk. A build on a fresh checkout has no `data/translations`, so a
 * naive regeneration would replace forty prepared editions with an empty
 * object and quietly ship a Worker with no archive at all.
 *
 * The merge therefore treats the committed file as a durable baseline: records
 * found on disk are added or refreshed, and records that only exist in the
 * committed archive are kept. Nothing is ever dropped because a build machine
 * happened to be empty.
 */

export interface ArchivePayload {
  generatedAt?: number;
  records: Record<string, unknown>;
}

export type MergeResult = {
  records: Record<string, unknown>;
  added: number;
  updated: number;
  /** True when the merge would change the file's contents. */
  changed: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export type StoredEdition = {
  v: number;
  url: string;
  title: string;
  html: string;
  words: number;
  minutes: number;
  source: 'psyche' | 'aeon' | 'noema';
  sourceDigest: string;
  [key: string]: unknown;
};

/** Minimal shape a stored edition must have to be worth shipping. */
export function usableRecord(value: unknown): value is StoredEdition {
  if (!isRecord(value)) return false;
  return (
    value.v === TRANSLATION_VERSION &&
    typeof value.url === 'string' &&
    value.url.length > 0 &&
    typeof value.title === 'string' &&
    value.title.length > 0 &&
    typeof value.html === 'string' &&
    value.html.length > 0 &&
    typeof value.words === 'number' &&
    value.words > 0 &&
    typeof value.minutes === 'number' &&
    value.minutes > 0 &&
    (value.source === 'psyche' || value.source === 'aeon' || value.source === 'noema') &&
    typeof value.sourceDigest === 'string'
  );
}

/** Read a payload without trusting it: a hand-edited or partial file is inert. */
export function readPayload(value: unknown): ArchivePayload {
  if (!isRecord(value) || !isRecord(value.records)) return { records: {} };
  const records: Record<string, unknown> = {};
  for (const [key, record] of Object.entries(value.records)) {
    if (usableRecord(record)) records[key] = record;
  }
  return {
    generatedAt:
      typeof value.generatedAt === 'number' && Number.isFinite(value.generatedAt)
        ? value.generatedAt
        : undefined,
    records,
  };
}

/** Add or refresh, never remove. A record with the same key wins from `incoming`. */
export function mergeArchive(existing: unknown, incoming: unknown): MergeResult {
  const base = readPayload(existing).records;
  const fresh = readPayload(incoming).records;

  const records: Record<string, unknown> = { ...base };
  let added = 0;
  let updated = 0;

  for (const [key, record] of Object.entries(fresh)) {
    if (!(key in records)) {
      added += 1;
    } else if (JSON.stringify(records[key]) !== JSON.stringify(record)) {
      updated += 1;
    }
    records[key] = record;
  }

  return { records, added, updated, changed: added > 0 || updated > 0 };
}
