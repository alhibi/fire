import { readFile, readdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { cleanText, wordsIn } from '../lib/html';
import { parseFragment, sanitize } from '../lib/markup';
import {
  TRANSLATION_DIR,
  isTranslation,
  selectTranslationTargets,
  translateBlockMarkup,
} from '../lib/translate';

/**
 * Repairs an existing archive in place:
 *
 *  - quoted passages that older engine versions left in English are translated
 *    and re-sanitized;
 *  - word counts and reading minutes are recomputed with the current counter.
 *
 * It is idempotent: a repaired archive has no Latin-dominant blocks left, so a
 * second run only reports zero changes.
 *
 *   npm run repair:archive -- --dry
 *   npm run repair:archive
 */

const dry = process.argv.includes('--dry');
const ARABIC = /[\u0600-\u06FF]/;

function short(value: string, length = 70): string {
  const line = value.replace(/\s+/g, ' ').trim();
  return line.length > length ? `${line.slice(0, length)}…` : line;
}

async function main() {
  let names: string[];
  try {
    names = (await readdir(TRANSLATION_DIR)).filter((name) => name.endsWith('.json')).sort();
  } catch {
    console.error(`No archive at ${TRANSLATION_DIR}.`);
    process.exitCode = 1;
    return;
  }

  let records = 0;
  let blocks = 0;
  let failures = 0;

  for (const name of names) {
    const file = path.join(TRANSLATION_DIR, name);
    let record: unknown;
    try {
      record = JSON.parse(await readFile(file, 'utf8'));
    } catch {
      failures += 1;
      console.log(`skip ${name}: unreadable or invalid JSON`);
      continue;
    }
    if (!isTranslation(record)) {
      failures += 1;
      console.log(`skip ${name}: invalid translation record`);
      continue;
    }

    const root = parseFragment(record.html);
    if (!root) {
      failures += 1;
      console.log(`skip ${name}: HTML could not be parsed`);
      continue;
    }

    let changed = false;
    let translatedHere = 0;

    for (const node of selectTranslationTargets(root)) {
      const text = String(node.textContent ?? '').trim();
      if (!text) continue;
      const latin = (text.match(/[A-Za-z]/g) ?? []).length;
      const arabic = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
      if (latin < 40 || arabic >= 3) continue;

      const tag = String(node.tagName ?? '').toLowerCase();
      if (dry) {
        console.log(`[dry] ${name} <${tag}> ${short(text)}`);
        blocks += 1;
        changed = true;
        continue;
      }

      try {
        const translated = await translateBlockMarkup(String(node.innerHTML ?? ''));
        if (!ARABIC.test(translated)) {
          failures += 1;
          console.log(`skip ${name}: provider kept English in <${tag}>`);
          continue;
        }
        node.innerHTML = translated;
        translatedHere += 1;
        blocks += 1;
        changed = true;
        console.log(`fix ${name}: <${tag}> ${short(text, 50)}`);
      } catch (error) {
        failures += 1;
        console.log(`fail ${name}: <${tag}> ${String((error as Error)?.message ?? error)}`);
      }
    }

    // The translated blocks only reach disk through this assignment; without
    // it the record carries new word counts over the old English markup.
    if (changed && !dry) record.html = sanitize(String(root.innerHTML ?? ''));
    const words = wordsIn(cleanText(record.html));
    const minutes = Math.max(1, Math.round(words / 205));
    if (words !== record.words || minutes !== record.minutes) {
      record.words = words;
      record.minutes = minutes;
      changed = true;
    }

    if (changed) {
      records += 1;
      if (!dry) {
        const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
        await writeFile(temporary, JSON.stringify(record), 'utf8');
        await rename(temporary, file);
      }
    }
    if (translatedHere > 0) {
      console.log(`     ${name}: ${translatedHere} block(s) translated`);
    }
  }

  console.log(
    dry
      ? `Dry run: ${records} record(s) would change, ${blocks} block(s) would be translated.`
      : `Archive repair: ${records} record(s) updated, ${blocks} block(s) translated, ${failures} failure(s).`,
  );
  process.exitCode = failures > 0 && blocks === 0 ? 1 : 0;
}

void main();
