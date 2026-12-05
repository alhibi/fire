import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { extractArticle } from '../lib/extract';
import { getFeed } from '../lib/feeds';
import { SOURCE_IDS, isAllowedUrl } from '../lib/sources';
import { ensureTranslation, readTranslation, storedTranslation } from '../lib/translate';

/**
 * Build-time translation.
 *
 * Cloudflare's egress is rejected by the translation provider, so the runtime
 * cannot reliably translate an essay the first time a reader opens it. This
 * script does that work in the build environment instead: it walks both live
 * three feeds plus `data/pretranslate.txt`, and writes any missing edition to
 * `data/translations`. `prebuild` then embeds the archive in the Worker.
 *
 *   npm run pretranslate
 *   npm run pretranslate -- --build
 *
 * A failure here must not fail the site build: the old, complete archive is
 * still deployable. The budget keeps an unexpected feed from stalling a build.
 */

const QUEUE = path.join(process.cwd(), 'data', 'pretranslate.txt');
const build = process.argv.includes('--build');
const max = Number(process.env.FF_PRETRANSLATE_MAX ?? (build ? 4 : 24));
const budget = Number(process.env.FF_PRETRANSLATE_BUDGET_MS ?? (build ? 180_000 : 900_000));
const started = Date.now();

async function queuedUrls(): Promise<string[]> {
  try {
    const raw = await readFile(QUEUE, 'utf8');
    return raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'));
  } catch {
    return [];
  }
}

async function main() {
  if (process.env.FF_SKIP_PRETRANSLATE === '1') {
    console.log('[pretranslate] skipped by FF_SKIP_PRETRANSLATE');
    return;
  }

  const urls: string[] = [];
  const seen = new Set<string>();
  const add = (url: string) => {
    if (!seen.has(url) && isAllowedUrl(url)) {
      seen.add(url);
      urls.push(url);
    }
  };

  for (const source of SOURCE_IDS) {
    try {
      const feed = await getFeed(source, { force: true });
      for (const item of feed.items) {
        if (item.kind !== 'video') add(item.url);
      }
    } catch (error) {
      console.warn(
        `[pretranslate] ${source} feed unavailable: ${String((error as Error)?.message ?? error)}`,
      );
    }
  }

  for (const url of await queuedUrls()) add(url);

  console.log(`[pretranslate] ${urls.length} candidate articles`);
  let translated = 0;
  let ready = 0;
  let skipped = 0;

  for (const url of urls) {
    if (translated >= max) {
      console.log(`[pretranslate] stopped at the ${max}-article cap`);
      break;
    }
    if (Date.now() - started > budget) {
      console.log('[pretranslate] stopped at the build budget');
      break;
    }

    try {
      const stored = await storedTranslation(url);
      if (stored) {
        ready += 1;
        continue;
      }

      const extracted = await extractArticle(url);
      if (!extracted.ok || !extracted.article) {
        skipped += 1;
        console.log(`[pretranslate] skip ${url} (${extracted.reason ?? 'unavailable'})`);
        continue;
      }

      const existing = await readTranslation(extracted.article);
      if (existing) {
        ready += 1;
        continue;
      }

      console.log(`[pretranslate] translating ${url}`);
      await ensureTranslation(extracted.article);
      translated += 1;
    } catch (error) {
      console.warn(
        `[pretranslate] failed ${url}: ${String((error as Error)?.message ?? error)}`,
      );
    }
  }

  console.log(
    `[pretranslate] done: ${translated} translated, ${ready} already ready, ${skipped} skipped`,
  );
}

void main().catch((error) => {
  console.warn(`[pretranslate] stopped: ${String((error as Error)?.message ?? error)}`);
});
