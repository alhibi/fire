import { readFile, readdir, stat, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { cleanText, wordsIn } from '../lib/html';
import { sanitize } from '../lib/markup';
import { itemId } from '../lib/sources';
import { TRANSLATION_VERSION } from '../lib/translation-version';
import { EDITORIAL_REVIEWED_AT } from '../lib/editorial-constants';
import type { SourceId } from '../lib/types';

/**
 * Assemble the hand-translated editorial collection.
 *
 * `data/editorial/parts` holds the translator's HTML and metadata, one pair per
 * article. This script sanitises the markup, recomputes Arabic word counts and
 * reading times, writes a permanent edition per article under
 * `data/editorial/editions`, and builds the archive that ships inside the
 * Worker. It is idempotent: running it twice produces the same bytes.
 */

type ManifestEdition = {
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

type PartMeta = {
  key: string;
  source: string;
  url: string;
  title: string;
  dek: string;
  sourceDigest: string;
};

const ROOT = process.cwd();
const MANIFEST = path.join(ROOT, 'data', 'editorial', 'manifest.json');
const PARTS = path.join(ROOT, 'data', 'editorial', 'parts');
const EDITIONS = path.join(ROOT, 'data', 'editorial', 'editions');
const OUT = path.join(ROOT, 'lib', 'editorial-archive.generated.json');
const OUT_GZIP = path.join(ROOT, 'lib', 'editorial-archive.generated.ts');

function blocksIn(html: string): number {
  return (html.match(/<(?:p|h2|h3|h4|li|blockquote|figcaption)\b/gi) ?? []).length;
}

async function partDirs(): Promise<string[]> {
  try {
    return (await readdir(PARTS, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
  } catch {
    return [];
  }
}

async function findPart(key: string): Promise<{ html: string; meta: PartMeta } | null> {
  for (const dir of await partDirs()) {
    const htmlPath = path.join(PARTS, dir, `${key}.html`);
    const metaPath = path.join(PARTS, dir, `${key}.json`);
    try {
      const [html, raw] = await Promise.all([
        readFile(htmlPath, 'utf8'),
        readFile(metaPath, 'utf8'),
      ]);
      const meta = JSON.parse(raw) as PartMeta;
      return { html, meta };
    } catch {
      /* this part does not own that key */
    }
  }
  return null;
}

async function main() {
  const manifest = JSON.parse(await readFile(MANIFEST, 'utf8')) as {
    editions: ManifestEdition[];
  };
  await mkdir(EDITIONS, { recursive: true });

  const records: Record<string, unknown> = {};
  const seen = new Set<string>();
  const missing: string[] = [];

  for (const entry of manifest.editions) {
    if (seen.has(entry.key)) throw new Error(`duplicate editorial key ${entry.key}`);
    seen.add(entry.key);

    const part = await findPart(entry.key);
    if (!part) {
      missing.push(`${entry.source} ${entry.url}`);
      continue;
    }

    if (part.meta.key !== entry.key) throw new Error(`${entry.key}: metadata key mismatch`);
    if (part.meta.url !== entry.url) throw new Error(`${entry.key}: URL mismatch`);
    if (part.meta.source !== entry.source) throw new Error(`${entry.key}: source mismatch`);
    if (part.meta.sourceDigest !== entry.sourceDigest) {
      throw new Error(`${entry.key}: source digest mismatch`);
    }

    const html = sanitize(part.html);
    const text = cleanText(html);
    const words = wordsIn(text);
    if (words < 60) throw new Error(`${entry.key}: Arabic edition looks empty (${words} words)`);

    const translation = {
      v: TRANSLATION_VERSION,
      id: itemId(entry.source, entry.url),
      source: entry.source,
      url: entry.url,
      title: part.meta.title.trim(),
      dek: part.meta.dek.trim() || undefined,
      html,
      words,
      minutes: Math.max(1, Math.round(words / 205)),
      translatedAt: EDITORIAL_REVIEWED_AT,
      engine: 'editorial' as const,
      editorial: true as const,
      sourceDigest: entry.sourceDigest,
      blocks: blocksIn(html),
    };

    await writeFile(
      path.join(EDITIONS, `${entry.key}.json`),
      `${JSON.stringify(translation, null, 2)}\n`,
      'utf8',
    );
    records[entry.key] = translation;
  }

  if (missing.length) {
    throw new Error(`missing editorial parts:\n${missing.join('\n')}`);
  }

  const json = `${JSON.stringify({ generatedAt: EDITORIAL_REVIEWED_AT, records })}\n`;
  await writeFile(OUT, json, 'utf8');

  // The archive is roughly 2 MiB of Arabic HTML. Bundling the JSON directly
  // makes every copy escape the non-ASCII text and pushed the Worker past the
  // hosting limit; a gzip/base64 string is ASCII, stays small in the bundle
  // and is expanded once per isolate when the first edition is requested.
  const gzip = gzipSync(Buffer.from(json, 'utf8'));
  await writeFile(
    OUT_GZIP,
    '// Generated by scripts/build-editorial.ts. Do not edit.\n' +
      `export const EDITORIAL_ARCHIVE_GZIP_BASE64 =\n  '${gzip.toString('base64')}';\n`,
    'utf8',
  );

  const bySource = manifest.editions.reduce<Record<string, number>>((counts, entry) => {
    counts[entry.source] = (counts[entry.source] ?? 0) + 1;
    return counts;
  }, {});
  console.log(
    `[editorial] ${Object.keys(records).length} editions embedded ` +
      `(${Object.entries(bySource)
        .map(([source, count]) => `${source} ${count}`)
        .join(', ')})`,
  );

  // A quick integrity check on the committed output.
  const size = (await stat(OUT)).size;
  const packed = (await stat(OUT_GZIP)).size;
  console.log(
    `[editorial] archive ${(size / 1024).toFixed(0)} KiB, packed ${(packed / 1024).toFixed(0)} KiB`,
  );
}

main().catch((error) => {
  console.error(`[editorial] ${String((error as Error)?.message ?? error)}`);
  process.exitCode = 1;
});
