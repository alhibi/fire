import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { cleanText, wordsIn } from '../lib/html';
import { parseFragment } from '../lib/markup';
import { TRANSLATION_DIR, TRANSLATION_VERSION, isTranslation } from '../lib/translate';
import type { SourceId } from '../lib/types';

/**
 * Integrity audit for the prepared Arabic archive.
 *
 * The reader renders stored HTML with dangerouslySetInnerHTML, so a corrupt or
 * tampered file is a real risk. This checks every record against the same
 * validator the engine uses, then inspects the rendered markup: no executable
 * elements, no unsafe URLs, no empty blocks, and Arabic where Arabic belongs.
 *
 *   npm run audit:archive
 */

const errors: string[] = [];
const warnings: string[] = [];
const seenUrls = new Map<string, string>();
const per: Record<SourceId, { files: number; words: number }> = {
  psyche: { files: 0, words: 0 },
  aeon: { files: 0, words: 0 },
  noema: { files: 0, words: 0 },
};

const ARABIC = /[\u0600-\u06FF]/;
const ARABIC_LETTER = /[\u0600-\u06FF]/g;
const LATIN_LETTER = /[A-Za-z]/g;
const BLOCK = 'p,h2,h3,h4,li,figcaption,blockquote,div';

function short(value: string, length = 70): string {
  const line = value.replace(/\s+/g, ' ').trim();
  return line.length > length ? `${line.slice(0, length)}…` : line;
}

async function main() {
  let entries: string[];
  try {
    entries = await readdir(TRANSLATION_DIR);
  } catch {
    console.error(`No archive at ${TRANSLATION_DIR}. Run the warmer first.`);
    process.exitCode = 1;
    return;
  }

  const files = entries.filter((name) => name.endsWith('.json')).sort();
  let totalWords = 0;
  let totalBytes = 0;

  for (const name of files) {
    const file = path.join(TRANSLATION_DIR, name);
    let raw: string;
    try {
      raw = await readFile(file, 'utf8');
    } catch {
      errors.push(`${name}: unreadable`);
      continue;
    }
    totalBytes += Buffer.byteLength(raw);

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      errors.push(`${name}: invalid JSON`);
      continue;
    }
    if (!isTranslation(parsed)) {
      errors.push(`${name}: invalid or stale translation record`);
      continue;
    }

    const record = parsed;
    const expectedName = `${createHash('sha1').update(record.url).digest('hex').slice(0, 24)}.json`;
    if (name !== expectedName) errors.push(`${name}: file name does not match its URL`);
    if (seenUrls.has(record.url)) {
      errors.push(`${name}: duplicate URL (also ${seenUrls.get(record.url)})`);
    }
    seenUrls.set(record.url, name);

    if (record.url.includes('?') || record.url.includes('#')) {
      warnings.push(`${name}: URL carries a query or fragment`);
    }
    if (!ARABIC.test(record.title)) errors.push(`${name}: title has no Arabic`);
    if (record.dek && !ARABIC.test(record.dek)) warnings.push(`${name}: dek has no Arabic`);

    if (/<(script|style|iframe|object|embed|form)\b/i.test(record.html)) {
      errors.push(`${name}: executable element in stored HTML`);
    }
    if (/\son[a-z]+\s*=/i.test(record.html)) {
      errors.push(`${name}: inline event handler in stored HTML`);
    }
    if (/javascript:/i.test(record.html)) {
      errors.push(`${name}: javascript: URL in stored HTML`);
    }

    const root = parseFragment(record.html);
    if (!root) {
      errors.push(`${name}: HTML could not be parsed`);
      continue;
    }

    for (const anchor of Array.from(root.querySelectorAll('a')) as any[]) {
      const href = String(anchor.getAttribute('href') ?? '');
      if (!/^(https?:|mailto:)/i.test(href)) {
        errors.push(`${name}: unsafe anchor (${short(href, 40)})`);
      }
    }
    for (const image of Array.from(root.querySelectorAll('img')) as any[]) {
      const src = String(image.getAttribute('src') ?? '');
      if (!/^https?:/i.test(src)) errors.push(`${name}: unsafe image (${short(src, 40)})`);
    }

    let arabicLetters = 0;
    let latinLetters = 0;
    const blocks = Array.from(root.querySelectorAll(BLOCK)) as any[];
    for (const block of blocks) {
      const text = String(block.textContent ?? '').trim();
      if (!text && !block.querySelector('img')) {
        errors.push(`${name}: empty <${String(block.tagName ?? '').toLowerCase()}>`);
        continue;
      }
      const arabic = (text.match(ARABIC_LETTER) ?? []).length;
      const latin = (text.match(LATIN_LETTER) ?? []).length;
      arabicLetters += arabic;
      latinLetters += latin;
      if (latin >= 40 && arabic < 3) {
        warnings.push(`${name}: Latin-dominant block — ${short(text)}`);
      }
    }
    if (!blocks.length) errors.push(`${name}: no prose blocks`);
    if (!arabicLetters) errors.push(`${name}: no Arabic letters in the body`);

    const actualWords = wordsIn(cleanText(record.html));
    if (actualWords !== record.words) {
      warnings.push(`${name}: word count ${record.words} vs ${actualWords} actual`);
    }
    const expectedMinutes = Math.max(1, Math.round(record.words / 205));
    if (expectedMinutes !== record.minutes) {
      warnings.push(`${name}: minutes ${record.minutes} vs ${expectedMinutes} expected`);
    }

    totalWords += record.words;
    per[record.source].files += 1;
    per[record.source].words += record.words;
  }

  console.log('FIRE, FROST & EARTH · Arabic archive audit');
  console.log(
    `format v${TRANSLATION_VERSION} · ${files.length} files · ${totalWords.toLocaleString('en-US')} words · ${(totalBytes / 1024 / 1024).toFixed(2)} MB`,
  );
  console.log(
    `psyche: ${per.psyche.files} files / ${per.psyche.words.toLocaleString('en-US')} words`,
  );
  console.log(`aeon:   ${per.aeon.files} files / ${per.aeon.words.toLocaleString('en-US')} words`);
  console.log(`noema:  ${per.noema.files} files / ${per.noema.words.toLocaleString('en-US')} words`);

  const showAll = process.argv.includes('--all');
  const shown = showAll ? warnings.length : 12;
  for (const warning of warnings.slice(0, shown)) console.log(`  warn  ${warning}`);
  if (warnings.length > shown) console.log(`  … ${warnings.length - shown} more warnings`);
  for (const error of errors) console.log(`  ERROR ${error}`);

  console.log(
    errors.length
      ? `FAILED · ${errors.length} errors, ${warnings.length} warnings`
      : `OK · 0 errors, ${warnings.length} warnings`,
  );
  process.exitCode = errors.length ? 1 : 0;
}

void main();
