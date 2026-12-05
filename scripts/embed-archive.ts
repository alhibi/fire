import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { TRANSLATION_VERSION } from '../lib/translation-version';

/**
 * Workers have no persistent disk, so the prepared Arabic archive is embedded
 * in the server bundle. `npm run build` regenerates this file from
 * `data/translations`; the adapter then ships it inside the Worker.
 *
 * Missing or stale records are simply skipped: the file-system store remains
 * the source of truth in Node, and the audit script still validates it.
 */

const DIR = path.join(process.cwd(), 'data', 'translations');
const OUT = path.join(process.cwd(), 'lib', 'translation-archive.generated.json');

type StoredRecord = {
  v: number;
  url: string;
  html: string;
  title: string;
  words: number;
  minutes: number;
  source: 'psyche' | 'aeon' | 'noema';
  sourceDigest: string;
};

function usable(value: unknown): value is StoredRecord {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<StoredRecord>;
  return (
    record.v === TRANSLATION_VERSION &&
    typeof record.url === 'string' &&
    typeof record.html === 'string' &&
    record.html.length > 0 &&
    typeof record.title === 'string' &&
    record.title.length > 0 &&
    typeof record.words === 'number' &&
    record.words > 0 &&
    typeof record.minutes === 'number' &&
    record.minutes > 0 &&
    (record.source === 'psyche' || record.source === 'aeon' || record.source === 'noema') &&
    typeof record.sourceDigest === 'string'
  );
}

async function main() {
  let names: string[] = [];
  try {
    names = (await readdir(DIR)).filter((name) => name.endsWith('.json')).sort();
  } catch {
    console.warn(`[embed-archive] no archive at ${DIR}; embedding an empty archive`);
  }

  const records: Record<string, unknown> = {};
  let skipped = 0;

  for (const name of names) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await readFile(path.join(DIR, name), 'utf8'));
    } catch {
      skipped += 1;
      continue;
    }
    if (!usable(parsed)) {
      skipped += 1;
      continue;
    }

    const key = createHash('sha1').update(parsed.url).digest('hex').slice(0, 24);
    if (records[key]) {
      throw new Error(`duplicate archive key for ${parsed.url}`);
    }
    records[key] = parsed;
  }

  const payload = { generatedAt: Date.now(), records };
  await writeFile(OUT, `${JSON.stringify(payload)}\n`, 'utf8');
  console.log(
    `[embed-archive] ${Object.keys(records).length} translations embedded (${skipped} skipped)`,
  );
}

void main();
