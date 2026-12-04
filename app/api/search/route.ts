import { extractArticle } from '@/lib/extract';
import { getFeed } from '@/lib/feeds';
import { cleanText } from '@/lib/html';
import { asSourceId } from '@/lib/sources';
import type { FeedItem, SourceId } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Full-text search over the material the two feeds actually carry.
 *
 * The metadata (title, standfirst, byline, section) is searched in the client
 * with zero latency. The article bodies are not in the feed, so this route
 * fetches and indexes them on demand, streams matches as they are found, and
 * keeps the extracted words warm so the second search is instant.
 */

const TEXT_TTL = 60 * 60 * 1000;
const CONCURRENCY = 6;
const BUDGET_MS = 26_000;
const MAX_HITS = 40;
const MAX_TEXT = 160_000;

type Word = { raw: string; norm: string };
type TextEntry = { at: number; words: Word[] };

type GlobalCache = {
  __ffTextCache?: Map<string, TextEntry>;
  __ffTextInflight?: Map<string, Promise<TextEntry | null>>;
};
const g = globalThis as unknown as GlobalCache;
const textCache = (g.__ffTextCache ??= new Map<string, TextEntry>());
const inflight = (g.__ffTextInflight ??= new Map<string, Promise<TextEntry | null>>());

/** Same fold the client uses, so highlights land on the right words. */
function fold(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"');
}

function wordsOf(text: string): Word[] {
  const words: Word[] = [];
  const re = /\S+/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) words.push({ raw: match[0], norm: fold(match[0]) });
  return words;
}

async function textFor(item: FeedItem): Promise<TextEntry | null> {
  const cached = textCache.get(item.url);
  if (cached && Date.now() - cached.at < TEXT_TTL) return cached;

  const pending = inflight.get(item.url);
  if (pending) return pending;

  const job = (async () => {
    try {
      const result = await extractArticle(item.url);
      if (!result.ok || !result.article) return null;
      const text = cleanText(result.article.html).slice(0, MAX_TEXT);
      if (!text) return null;
      const entry: TextEntry = { at: Date.now(), words: wordsOf(text) };
      textCache.set(item.url, entry);
      return entry;
    } catch {
      return null;
    } finally {
      inflight.delete(item.url);
    }
  })();

  inflight.set(item.url, job);
  return job;
}

type BodyMatch = { snippet: string; score: number; positions: number[] };

/**
 * Requires every term. When the terms sit close together the snippet is cut
 * around the tightest window that holds them all; that is what makes the
 * difference between a keyword list and a real passage.
 */
function matchBody(words: Word[], terms: string[]): BodyMatch | null {
  if (!words.length) return null;

  const occurrences = terms.map(() => [] as number[]);
  for (let i = 0; i < words.length; i += 1) {
    const word = words[i].norm;
    for (let t = 0; t < terms.length; t += 1) {
      if (word.includes(terms[t])) occurrences[t].push(i);
    }
  }
  if (occurrences.some((list) => list.length === 0)) return null;

  const positions = occurrences.reduce((n, list) => n + list.length, 0);

  let start: number;
  let end: number;
  let tight = false;

  if (terms.length === 1) {
    start = occurrences[0][0];
    end = start;
  } else {
    const flat: Array<{ at: number; term: number }> = [];
    occurrences.forEach((list, term) => list.forEach((at) => flat.push({ at, term })));
    flat.sort((a, b) => a.at - b.at);

    let best: { start: number; end: number } | null = null;
    const counts = new Map<number, number>();
    let left = 0;

    for (let right = 0; right < flat.length; right += 1) {
      const entry = flat[right];
      counts.set(entry.term, (counts.get(entry.term) ?? 0) + 1);

      while (counts.size === terms.length) {
        const span = flat[right].at - flat[left].at;
        if (!best || span < best.end - best.start) {
          best = { start: flat[left].at, end: flat[right].at };
        }
        const term = flat[left].term;
        const left1 = (counts.get(term) ?? 1) - 1;
        if (left1 === 0) counts.delete(term);
        else counts.set(term, left1);
        left += 1;
      }
    }

    if (best) {
      start = best.start;
      end = best.end;
      tight = true;
    } else {
      const rarest = occurrences.reduce((a, b) => (b.length < a.length ? b : a));
      start = rarest[0];
      end = start;
    }
  }

  const from = Math.max(0, start - 14);
  const to = Math.min(words.length, end + 26);
  const body = words
    .slice(from, to)
    .map((word) => word.raw)
    .join(' ');

  const snippet = `${from > 0 ? '… ' : ''}${body}${to < words.length ? ' …' : ''}`;
  const score =
    24 +
    Math.min(60, positions * 3) +
    (tight ? 24 : 0) +
    (start < 600 ? 8 : 0);

  return { snippet, score, positions: [start, end] };
}

function escapeLine(value: string): string {
  return value.replace(/\n/g, ' ');
}

async function searchResponse(rawQuery: string, scope: string, signal: AbortSignal) {
  const raw = rawQuery.trim();

  const terms = Array.from(
    new Set(
      fold(raw)
        .split(/\s+/)
        .map((term) => term.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''))
        .filter((term) => term.length > 1),
    ),
  ).slice(0, 6);

  if (!raw || !terms.length) {
    return Response.json({ error: 'empty-query' }, { status: 400 });
  }

  const wanted: SourceId[] =
    scope === 'psyche' || scope === 'aeon' ? [scope] : (['psyche', 'aeon'] as SourceId[]);
  const sources = wanted.map((id) => asSourceId(id)).filter((id): id is SourceId => Boolean(id));

  const encoder = new TextEncoder();
  const started = Date.now();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const send = (payload: unknown) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
        } catch {
          open = false;
        }
      };

      let pool: FeedItem[] = [];
      const feeds = await Promise.allSettled(sources.map((id) => getFeed(id)));
      for (const feed of feeds) {
        if (feed.status === 'fulfilled') pool.push(...feed.value.items);
      }
      pool.sort(
        (a, b) => (Date.parse(b.publishedAt ?? '') || 0) - (Date.parse(a.publishedAt ?? '') || 0),
      );
      pool = pool.slice(0, 40);

      send({ type: 'start', total: pool.length, terms });

      if (!pool.length) {
        send({ type: 'done', scanned: 0, total: 0, failed: 0, partial: false });
        open = false;
        try {
          controller.close();
        } catch {
          /* already gone */
        }
        return;
      }

      const queue = [...pool];
      let scanned = 0;
      let failed = 0;
      let skipped = 0;
      let hits = 0;

      const worker = async () => {
        while (queue.length && hits < MAX_HITS) {
          if (signal.aborted || Date.now() - started > BUDGET_MS) return;
          const item = queue.shift();
          if (!item) return;

          // A video page carries a blurb, not an article; there is no prose
          // to search and it must not be reported as a failed fetch.
          if (item.kind === 'video') {
            scanned += 1;
            skipped += 1;
            if (scanned % 2 === 0) send({ type: 'progress', scanned, total: pool.length, failed });
            continue;
          }

          const entry = await textFor(item);
          scanned += 1;

          if (!entry) {
            failed += 1;
          } else {
            const match = matchBody(entry.words, terms);
            if (match) {
              hits += 1;
              send({
                type: 'hit',
                id: item.id,
                snippet: escapeLine(match.snippet),
                score: match.score,
              });
            }
          }

          if (scanned % 2 === 0 || !queue.length) {
            send({ type: 'progress', scanned, total: pool.length, failed });
          }
        }
      };

      await Promise.all(
        Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()),
      );

      const stopped = Date.now() - started > BUDGET_MS || signal.aborted;
      send({
        type: 'done',
        scanned,
        total: pool.length,
        failed,
        skipped,
        partial: stopped && scanned < pool.length,
      });

      open = false;
      try {
        controller.close();
      } catch {
        /* client went away */
      }
    },
  });

  return new Response(stream, {
    headers: {
      'content-type': 'application/x-ndjson; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    },
  });
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  return searchResponse(params.get('q') ?? '', params.get('scope') ?? 'all', request.signal);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as
    | { q?: unknown; scope?: unknown }
    | null;
  return searchResponse(
    typeof body?.q === 'string' ? body.q : '',
    typeof body?.scope === 'string' ? body.scope : 'all',
    request.signal,
  );
}
