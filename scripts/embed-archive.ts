import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { mergeArchive, readPayload, usableRecord } from './lib/archive-merge';

/**
 * Workers have no persistent disk, so the prepared Arabic archive is embedded
 * in the server bundle. `npm run build` regenerates this file from
 * `data/translations`; the adapter then ships it inside the Worker.
 *
 * The committed file is a baseline, not scratch output. Build machines usually
 * have no `data/translations` (it is ignored by Git), and overwriting the
 * archive with an empty object would remove every prepared edition from the
 * deployed Worker. Records on disk are merged into the committed archive;
 * nothing is dropped. The file is only written when the merge actually changes
 * it, so an ordinary build leaves the working tree clean.
 */

const DIR = path.join(process.cwd(), 'data', 'translations');
const OUT = path.join(process.cwd(), 'lib', 'translation-archive.generated.json');

function keyOf(url: string): string {
  return createHash('sha1').update(url).digest('hex').slice(0, 24);
}

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return null;
  }
}

async function diskArchive(): Promise<{
  records: Record<string, unknown>;
  files: number;
  skipped: number;
}> {
  let names: string[] = [];
  try {
    names = (await readdir(DIR)).filter((name) => name.endsWith('.json')).sort();
  } catch {
    console.warn(`[embed-archive] no archive at ${DIR}; keeping the embedded editions`);
  }

  const records: Record<string, unknown> = {};
  let skipped = 0;

  for (const name of names) {
    const parsed = await readJson(path.join(DIR, name));
    if (!usableRecord(parsed)) {
      skipped += 1;
      continue;
    }
    const key = keyOf(parsed.url);
    if (records[key]) {
      throw new Error(`duplicate archive key for ${parsed.url}`);
    }
    records[key] = parsed;
  }

  return { records, files: names.length, skipped };
}

async function main() {
  const embedded = readPayload(await readJson(OUT));
  const disk = await diskArchive();
  const merged = mergeArchive({ records: embedded.records }, { records: disk.records });

  if (!merged.changed) {
    console.log(
      `[embed-archive] ${Object.keys(merged.records).length} translations already embedded; unchanged`,
    );
    return;
  }

  if (!Object.keys(merged.records).length) {
    throw new Error('refusing to write an empty translation archive');
  }

  const payload = { generatedAt: Date.now(), records: merged.records };
  await writeFile(OUT, `${JSON.stringify(payload)}\n`, 'utf8');
  console.log(
    `[embed-archive] ${Object.keys(merged.records).length} translations embedded ` +
      `(${merged.added} new, ${merged.updated} refreshed, ${disk.skipped} skipped)`,
  );
}

main().catch((error) => {
  console.error(`[embed-archive] ${String((error as Error)?.message ?? error)}`);
  process.exitCode = 1;
});
