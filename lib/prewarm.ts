import { extractArticle } from './extract';
import { getFeed } from './feeds';
import { SOURCE_IDS } from './sources';
import { ensureTranslation, readTranslation, storedTranslation } from './translate';
import type { SourceId } from './types';

/**
 * The archive warmer.
 *
 * Every essay in all three feeds — not just today's — is translated once and kept
 * on disk. A pass walks newest first, skips anything already translated, and
 * re-checks the whole feed on a timer so a newly published essay joins the
 * Arabic archive without anyone asking for it.
 */

export interface WarmState {
  running: boolean;
  startedAt: number;
  finishedAt: number;
  total: number;
  translated: number;
  ready: number;
  skipped: number;
  failed: number;
  current: string;
  error: string;
}

const EMPTY: WarmState = {
  running: false,
  startedAt: 0,
  finishedAt: 0,
  total: 0,
  translated: 0,
  ready: 0,
  skipped: 0,
  failed: 0,
  current: '',
  error: '',
};

/* The instrumentation hook and the route handlers are built as separate
   modules, so the state has to live on the process, not in a module closure. */
const globalForWarm = globalThis as unknown as { __ffWarm?: WarmState };
const state: WarmState = (globalForWarm.__ffWarm ??= { ...EMPTY });

export function warmState(): WarmState {
  return { ...state };
}

export function startWarm(
  options: { perSource?: number; sources?: SourceId[] } = {},
): WarmState {
  if (state.running) return warmState();

  Object.assign(state, EMPTY, { running: true, startedAt: Date.now() });

  void run(options)
    .catch((error) => {
      state.error = String((error as Error)?.message ?? error);
    })
    .finally(() => {
      state.running = false;
      state.finishedAt = Date.now();
      state.current = '';
    });

  return warmState();
}

const WEEK = 7 * 24 * 60 * 60 * 1000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function run({
  perSource,
  sources = SOURCE_IDS,
}: {
  perSource?: number;
  sources?: SourceId[];
}): Promise<void> {
  const feeds = await Promise.all(
    sources.map(async (source) => {
      try {
        return { source, snapshot: await getFeed(source) };
      } catch {
        return null;
      }
    }),
  );

  const jobs: Array<{ url: string }> = [];
  for (const entry of feeds) {
    if (!entry) continue;
    let taken = 0;
    for (const item of entry.snapshot.items) {
      if (perSource !== undefined && taken >= perSource) break;
      taken += 1;
      if (item.kind === 'video') continue;
      jobs.push({ url: item.url });
    }
  }

  state.total = jobs.length;

  let cursor = 0;
  const worker = async () => {
    while (cursor < jobs.length) {
      const job = jobs[cursor];
      cursor += 1;
      state.current = job.url;

      try {
        const stored = await storedTranslation(job.url);
        if (stored && Date.now() - stored.translatedAt < WEEK) {
          state.ready += 1;
          continue;
        }

        const extracted = await extractArticle(job.url);
        if (!extracted.ok || !extracted.article) {
          state.skipped += 1;
          continue;
        }

        const existing = await readTranslation(extracted.article);
        if (existing) {
          state.ready += 1;
          continue;
        }

        await ensureTranslation(extracted.article);
        state.translated += 1;
      } catch (error) {
        state.failed += 1;
        state.error = String((error as Error)?.message ?? error);
      }

      // two essays at a time, with a breath between them
      await sleep(90);
    }
  };

  await Promise.all([worker(), worker()]);
}
