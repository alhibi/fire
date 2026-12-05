import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { editorialCounts, editorialEdition } from './editorial';
import { cleanText, wordsIn } from './html';
import { readCloudTranslation, writeCloudTranslation } from './translation-cloud';
import {
  escapeHtml,
  inlineCounts,
  looksBroken,
  parseFragment,
  sanitize,
  splitHtml,
  tidy,
  unwrapTranslated,
} from './markup';
import bundledArchive from './translation-archive.generated.json';
import { TRANSLATION_VERSION } from './translation-version';
import type { Article, SourceId } from './types';

export { TRANSLATION_VERSION };

/**
 * The translation engine.
 *
 * Essays arrive as HTML. We walk the prose block by block, translate each
 * block's inner markup, and put it back in place — so headings, links, quotes,
 * lists and captions survive the crossing into Arabic instead of collapsing
 * into a wall of plain text.
 *
 * Nothing is translated twice: every finished essay is written to disk under
 * `data/translations`, keyed by its URL and pinned to a digest of the source
 * text. A new translation only happens when the source itself changed. That is
 * what makes the archive "pre-translated" rather than translated on demand.
 */

export interface Translation {
  v: number;
  id: string;
  source: SourceId;
  url: string;
  title: string;
  dek?: string;
  html: string;
  words: number;
  minutes: number;
  translatedAt: number;
  /**
   * `bing` is the runtime machine engine; `editorial` marks an edition written
   * and reviewed for the permanent curated collection. The reader labels the
   * two differently and never calls an editorial edition "machine translation".
   */
  engine: 'bing' | 'editorial';
  /** Present and true only on a curated, hand-authored edition. */
  editorial?: boolean;
  /** Digest of the source article the translation was made from. */
  sourceDigest: string;
  /** How many prose blocks came back in Arabic. */
  blocks: number;
}

export class TranslateError extends Error {
  constructor(
    public code: 'session' | 'rate-limited' | 'rejected' | 'empty' | 'no-blocks',
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'TranslateError';
  }
}

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const CONCURRENCY = 5;
const SESSION_TTL = 45 * 60 * 1000;

/**
 * Cloudflare Workers cap subrequests per invocation (fifty on the free plan),
 * and the browser translator needs one request per paragraph. Long essays blew
 * through that budget and never reached D1. On Workers the article is therefore
 * translated through a handful of batched plain-text requests instead.
 */
const ON_WORKERS =
  typeof (globalThis as { WebSocketPair?: unknown }).WebSocketPair !== 'undefined' ||
  (typeof navigator !== 'undefined' && /Cloudflare-Workers/i.test(navigator.userAgent));

const BATCH_CHARS = 3200;
const BATCH_PIECES = 24;

export const TRANSLATION_DIR = path.join(process.cwd(), 'data', 'translations');

const globalForTranslation = globalThis as unknown as {
  __ffTranslations?: Map<string, Translation>;
  __ffTranslationPending?: Map<string, Promise<Translation>>;
};

const memory = (globalForTranslation.__ffTranslations ??= new Map<string, Translation>());
const pending = (globalForTranslation.__ffTranslationPending ??= new Map<
  string,
  Promise<Translation>
>());

type Session = { ig: string; key: string; token: string; at: number };

let session: Session | null = null;
let sessionTask: Promise<Session> | null = null;

async function newSession(): Promise<Session> {
  const response = await fetch('https://www.bing.com/translator', {
    cache: 'no-store',
    headers: {
      'user-agent': UA,
      accept: 'text/html,application/xhtml+xml',
      'accept-language': 'en-US,en;q=0.9',
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new TranslateError('session', `session ${response.status}`);

  const page = await response.text();
  const ig = /IG:"([^"]+)"/.exec(page)?.[1];
  const params = /params_AbusePreventionHelper\s*=\s*\[([^\]]+)\]/.exec(page)?.[1];
  if (!ig || !params) throw new TranslateError('session', 'session-token-missing');

  const [key, token] = params
    .split(',')
    .map((value) => value.trim().replace(/^"|"$/g, ''));
  if (!key || !token) throw new TranslateError('session', 'session-token-empty');

  return { ig, key, token, at: Date.now() };
}

async function getSession(refresh = false): Promise<Session> {
  if (!refresh && session && Date.now() - session.at < SESSION_TTL) return session;
  if (!sessionTask) {
    sessionTask = newSession()
      .then((next) => {
        session = next;
        return next;
      })
      .finally(() => {
        sessionTask = null;
      });
  }
  return sessionTask;
}

/* A small gate in front of the provider: the endpoint is generous but not
   infinite, and five in flight keeps an essay's blocks moving without
   hammering it. */
let active = 0;
const waiting: Array<() => void> = [];

async function withSlot<T>(task: () => Promise<T>): Promise<T> {
  if (active >= CONCURRENCY) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }
  active += 1;
  try {
    return await task();
  } finally {
    active -= 1;
    waiting.shift()?.();
  }
}

async function requestTranslate(
  current: Session,
  text: string,
  mode: 'html' | 'plain',
): Promise<string> {
  const response = await fetch(
    `https://www.bing.com/ttranslatev3?isVertical=1&&IG=${encodeURIComponent(current.ig)}&IID=translator.5028.1`,
    {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'user-agent': UA,
        'content-type': 'application/x-www-form-urlencoded',
        origin: 'https://www.bing.com',
        referer: 'https://www.bing.com/translator',
      },
      body: new URLSearchParams({
        fromLang: 'en',
        to: 'ar',
        text,
        token: current.token,
        key: current.key,
        textType: mode,
      }),
      signal: AbortSignal.timeout(25_000),
    },
  );

  if (response.status === 429) throw new TranslateError('rate-limited', 'translate 429');
  if (!response.ok) throw new TranslateError('rejected', `translate ${response.status}`);

  const raw = await response.text();
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new TranslateError('rejected', 'translate-not-json');
  }

  const translated = (payload as Array<{ translations?: Array<{ text?: unknown }> }> | null)?.[0]
    ?.translations?.[0]?.text;
  if (typeof translated !== 'string' || !translated.trim()) {
    throw new TranslateError('empty', 'translate-empty');
  }
  return translated;
}

/**
 * Plain-text fallback used when Bing is unreachable from the deployment.
 *
 * Bing's translator rejects (or answers with a non-JSON challenge) some Worker
 * egress ranges even though the same request succeeds from Node and workerd.
 * Google's public gtx endpoint accepts plain text without a key and is served
 * from a different origin, so an essay still gets its Arabic edition instead
 * of failing for good. Inline markup is lost on this path; callers that need
 * links preserved fall back to per-text-node translation.
 */
async function requestGoogle(text: string): Promise<string> {
  const response = await fetch(
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=ar&dt=t',
    {
      method: 'POST',
      cache: 'no-store',
      headers: {
        'user-agent': UA,
        'content-type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ q: text }),
      signal: AbortSignal.timeout(25_000),
    },
  );

  if (response.status === 429) throw new TranslateError('rate-limited', 'google 429');
  if (!response.ok) throw new TranslateError('rejected', `google ${response.status}`);

  const payload = (await response.json().catch(() => null)) as unknown;
  const segments = Array.isArray(payload) ? (payload[0] as unknown) : null;
  if (!Array.isArray(segments)) throw new TranslateError('rejected', 'google-not-json');

  const translated = segments
    .map((segment) => (Array.isArray(segment) && typeof segment[0] === 'string' ? segment[0] : ''))
    .join('');
  if (!translated.trim()) throw new TranslateError('empty', 'google-empty');
  return translated;
}

async function requestWithRetry(text: string, mode: 'html' | 'plain'): Promise<string> {
  // Bing rejects Worker egress and can never fit inside the subrequest budget;
  // the plain Google endpoint is the provider that works from a Worker.
  if (ON_WORKERS) return requestGoogle(text);

  let lastError: unknown = new TranslateError('rejected');
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const current = await getSession(attempt > 0);
      return await withSlot(() => requestTranslate(current, text, mode));
    } catch (error) {
      lastError = error;
      // A rate limit is not a stale token; trying again right away only digs
      // the hole deeper.
      if (error instanceof TranslateError && error.code === 'rate-limited') break;
    }
  }

  try {
    return await requestGoogle(mode === 'plain' ? text : cleanText(text));
  } catch (error) {
    if (error instanceof TranslateError) throw error;
    throw lastError;
  }
}

async function translateChunk(text: string): Promise<string> {
  const raw = await requestWithRetry(`<p>${text}</p>`, 'html');
  if (!looksBroken(raw)) return raw;

  // The words are trapped inside the broken tag; ask again without markup.
  const plain = await requestWithRetry(cleanText(text), 'plain');
  return escapeHtml(plain);
}

/**
 * The last line of defence for markup: translate every text node on its own
 * and leave the tags untouched, so a link or an italic phrase can never be
 * translated out of existence. It reads less smoothly than a whole block, so
 * it only runs when the provider actually dropped something.
 */
function textNodesIn(root: any): any[] {
  const texts: any[] = [];
  const visit = (node: any) => {
    for (const child of Array.from(node.childNodes ?? []) as any[]) {
      if (child.nodeType === 3) {
        if (String(child.textContent ?? '').trim()) texts.push(child);
      } else if (child.nodeType === 1) {
        visit(child);
      }
    }
  };
  visit(root);
  return texts;
}

async function translateTextNodes(inner: string): Promise<string> {
  const root = parseFragment(inner);
  if (!root) return inner;

  for (const node of textNodesIn(root)) {
    const raw = String(node.textContent ?? '');
    const leading = /^\s*/.exec(raw)?.[0] ?? '';
    const trailing = /\s*$/.exec(raw)?.[0] ?? '';
    const translated = await translateLine(raw.trim());
    node.textContent = `${leading}${translated}${trailing}`;
  }

  return String(root.innerHTML ?? '');
}

type TextPiece = { node: any; text: string; leading: string; trailing: string };

/** Every translatable text node, with the whitespace that must be preserved. */
function piecesIn(root: any): TextPiece[] {
  const pieces: TextPiece[] = [];
  for (const node of textNodesIn(root)) {
    const raw = String(node.textContent ?? '');
    const text = raw.trim();
    // Numbers and punctuation carry no words to translate.
    if (text.length < 2 || !/[A-Za-z]/.test(text)) continue;
    pieces.push({
      node,
      text,
      leading: /^\s*/.exec(raw)?.[0] ?? '',
      trailing: /\s*$/.exec(raw)?.[0] ?? '',
    });
  }
  return pieces;
}

/**
 * Providers occasionally normalise punctuation: fullwidth `＠`, Arabic-Indic
 * digits, or zero-width marks between characters. A marker that comes back in
 * a different shape used to make the whole batch look untranslatable, leaving
 * a block of English inside the Arabic edition. The marker is therefore
 * recognised generously and mapped back to the node it belongs to.
 */
function normalizeMarkers(raw: string): string {
  return raw
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[＠﹫]/g, '@')
    .replace(/＿/g, '_')
    .replace(/[０-９]/g, (digit) => String(digit.charCodeAt(0) - 0xff10))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

/**
 * One marker, allowing the provider to insert spaces (or narrow no-break
 * spaces) between any of its characters.
 */
const MARKER = /@(?:\s*@)*\s*F\s*F\s*(\d+)\s*_\s*(\d+)\s*@(?:\s*@)*/gi;

/** Split one provider response back into the pieces of a single batch. */
export function partsFromMarked(raw: string, group: number, count: number): string[] | null {
  const normalized = normalizeMarkers(raw);
  const marks: Array<{ index: number; start: number; end: number }> = [];

  for (const match of normalized.matchAll(MARKER)) {
    if (Number(match[1]) !== group) continue;
    const start = match.index ?? 0;
    marks.push({ index: Number(match[2]), start, end: start + match[0].length });
  }

  if (marks.length < count) return null;
  marks.sort((a, b) => a.start - b.start);

  const parts = new Array<string | undefined>(count);
  for (let position = 0; position < marks.length; position += 1) {
    const mark = marks[position];
    if (mark.index >= count) continue;
    const next = marks[position + 1];
    parts[mark.index] = normalized
      .slice(mark.end, next ? next.start : normalized.length)
      .trim();
  }

  return parts.every((part) => typeof part === 'string') ? (parts as string[]) : null;
}

async function requestGoogleBatch(
  input: string,
  group: number,
  count: number,
): Promise<string[] | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const raw = await requestGoogle(input);
      const parts = partsFromMarked(raw, group, count);
      if (parts) return parts;
    } catch {
      /* one retry, then this batch stays in the source language */
    }
  }
  return null;
}

/**
 * Translate prose in a few large requests.
 *
 * Unique markers bracket each text node, so the provider sees one request per
 * few thousand characters while the tags, links and emphasis around every
 * node stay exactly where they were.
 */
async function translatePiecesBatched(pieces: TextPiece[]): Promise<number> {
  let translated = 0;
  let group = 0;
  let cursor = 0;

  while (cursor < pieces.length) {
    const batch: TextPiece[] = [];
    let size = 0;
    while (cursor < pieces.length && batch.length < BATCH_PIECES) {
      const next = pieces[cursor];
      if (batch.length && size + next.text.length > BATCH_CHARS) break;
      batch.push(next);
      size += next.text.length + 16;
      cursor += 1;
    }

    const markers = batch.map((_, index) => `@@FF${group}_${index}@@`);
    const input = batch.map((piece, index) => `${markers[index]}${piece.text}`).join('\n');
    const parts = await requestGoogleBatch(input, group, batch.length);
    group += 1;
    if (!parts) continue;

    batch.forEach((piece, index) => {
      const value = parts[index];
      if (!value || !/[\u0600-\u06FF]/.test(value)) return;
      piece.node.textContent = `${piece.leading}${value}${piece.trailing}`;
      translated += 1;
    });
  }

  // A batch can be refused or come back without recognisable markers. Those
  // paragraphs would otherwise sit in English inside the Arabic essay, so a
  // small bounded number is retried one by one. The cap matters: Workers have
  // a subrequest budget, and a whole essay must stay within it.
  const leftover = pieces.filter(
    (piece) => !/[\u0600-\u06FF]/.test(String(piece.node.textContent ?? '')),
  );
  let retries = 0;
  for (const piece of leftover) {
    if (retries >= 8) break;
    retries += 1;
    try {
      const single = await requestGoogle(piece.text);
      if (!/[\u0600-\u06FF]/.test(single)) continue;
      piece.node.textContent = `${piece.leading}${single.trim()}${piece.trailing}`;
      translated += 1;
    } catch {
      /* leave this paragraph as it is rather than fail the edition */
    }
  }

  return translated;
}

/** `blocks` that may carry prose of their own, including bare quotes. */
export const BLOCK_SELECTOR = 'p, h2, h3, h4, li, figcaption, blockquote, div';

/**
 * Deepest prose blocks only: a <p> inside a <li> is the text worth
 * translating, and translating both would duplicate the sentence. A
 * <blockquote> with direct text (no nested <p>) is a block in its own right —
 * that is where quoted passages and poems live, and skipping it leaves whole
 * paragraphs in English.
 */
export function selectTranslationTargets(root: any): any[] {
  const nodes = Array.from(root.querySelectorAll(BLOCK_SELECTOR)) as any[];
  return nodes.filter((node) => !node.querySelector(BLOCK_SELECTOR));
}

export async function translateBlockMarkup(inner: string): Promise<string> {
  const chunks = splitHtml(inner);
  const out: string[] = [];
  for (const chunk of chunks) {
    const translated = await translateChunk(chunk);
    out.push(unwrapTranslated(translated));
  }
  const joined = tidy(out.join(' '));

  // Links carry evidence and further reading; losing one changes the essay.
  // Emphasis is cheaper to lose than the whole block's fluency, so only a
  // missing anchor triggers the structural fallback.
  const source = inlineCounts(inner);
  const translated = inlineCounts(joined);
  const sourceText = cleanText(inner);
  const outputText = cleanText(joined);
  const latin = (sourceText.match(/[A-Za-z]/g) ?? []).length;
  // Occasionally the provider mirrors a quoted passage untouched. A block of
  // real English that came back with no Arabic at all is not a translation.
  const untouched = latin >= 40 && !/[\u0600-\u06FF]/.test(outputText);

  if (untouched || (source.anchors > 0 && translated.anchors < source.anchors)) {
    return tidy(await translateTextNodes(inner));
  }

  return joined;
}

async function translateLine(value: string): Promise<string> {
  const plain = await requestWithRetry(value, 'plain');
  return tidy(plain.replace(/<[^>]*>/g, ' '));
}

async function mapLimit<T>(
  items: T[],
  limit: number,
  task: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      await task(items[index], index);
    }
  });
  await Promise.all(workers);
}

function digestOf(article: Article): string {
  return createHash('sha1').update(`${article.url}\n${article.html}`).digest('hex');
}

function keyOf(url: string): string {
  return createHash('sha1').update(url).digest('hex').slice(0, 24);
}

function fileOf(url: string): string {
  return path.join(TRANSLATION_DIR, `${keyOf(url)}.json`);
}

const ARCHIVE = bundledArchive as unknown as {
  generatedAt?: number;
  records?: Record<string, unknown>;
};

/** The archive that shipped with this build — the only store on Workers. */
function embeddedTranslation(url: string): Translation | null {
  const candidate = ARCHIVE.records?.[keyOf(url)];
  return isTranslation(candidate, url) ? candidate : null;
}

/** A stored record is untrusted input too: it may be old, partial or corrupt. */
export function isTranslation(value: unknown, expectedUrl?: string): value is Translation {
  if (!value || typeof value !== 'object') return false;
  const record = value as Partial<Translation>;
  return (
    record.v === TRANSLATION_VERSION &&
    typeof record.url === 'string' &&
    (expectedUrl === undefined || record.url === expectedUrl) &&
    (record.source === 'psyche' || record.source === 'aeon' || record.source === 'noema') &&
    typeof record.id === 'string' &&
    typeof record.title === 'string' &&
    record.title.trim().length > 0 &&
    (record.dek === undefined || typeof record.dek === 'string') &&
    typeof record.html === 'string' &&
    record.html.trim().length > 0 &&
    typeof record.words === 'number' &&
    Number.isFinite(record.words) &&
    record.words > 0 &&
    typeof record.minutes === 'number' &&
    Number.isFinite(record.minutes) &&
    record.minutes > 0 &&
    typeof record.translatedAt === 'number' &&
    Number.isFinite(record.translatedAt) &&
    (record.engine === 'bing' || record.engine === 'editorial') &&
    (record.editorial === undefined || typeof record.editorial === 'boolean') &&
    typeof record.sourceDigest === 'string' &&
    /^[0-9a-f]{40}$/.test(record.sourceDigest) &&
    typeof record.blocks === 'number' &&
    Number.isFinite(record.blocks) &&
    record.blocks > 0
  );
}

async function readStored(url: string): Promise<Translation | null> {
  try {
    const raw = await readFile(fileOf(url), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (isTranslation(parsed, url)) return parsed;
  } catch {
    /* no writable disk on Workers, or no record yet */
  }

  const cloud = await readCloudTranslation(keyOf(url), url);
  if (cloud) return cloud;

  const embedded = embeddedTranslation(url);
  if (embedded) {
    // Build-time editions are embedded in the Worker; seed them into D1 on
    // first read so every isolate sees the same durable copy.
    try {
      await writeCloudTranslation(keyOf(url), embedded);
    } catch {
      /* the embedded copy is still enough to serve this request */
    }
  }
  return embedded;
}

async function writeStored(translation: Translation): Promise<void> {
  try {
    await mkdir(TRANSLATION_DIR, { recursive: true });
    const file = fileOf(translation.url);
    const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temporary, JSON.stringify(translation), 'utf8');
    await rename(temporary, file);
    return;
  } catch (error) {
    // Workers have no disk; D1 is the durable store there.
    if (await writeCloudTranslation(keyOf(translation.url), translation)) return;
    throw error;
  }
}

/** A stored translation for this URL, validated against the current text. */
export async function readTranslation(article: Article): Promise<Translation | null> {
  // The curated collection outranks every generated edition. It is written
  // for this URL and kept with the app, so it remains readable even when the
  // publisher changes the page or the machine provider is unavailable.
  const editorial = await editorialEdition(article.url);
  if (editorial) return editorial;

  const memo = memory.get(article.url);
  if (memo && memo.sourceDigest === digestOf(article)) return memo;

  const stored = await readStored(article.url);
  if (!stored || stored.sourceDigest !== digestOf(article)) return null;
  memory.set(article.url, stored);
  return stored;
}

/** Cheap existence check for the warmer: no extraction, no digest work. */
export async function storedTranslation(url: string): Promise<Translation | null> {
  const editorial = await editorialEdition(url);
  if (editorial) return editorial;

  const memo = memory.get(url);
  if (memo) return memo;
  const stored = await readStored(url);
  if (stored) memory.set(url, stored);
  return stored;
}

export function translationInFlight(url: string): boolean {
  return pending.has(url);
}

export async function translateArticle(article: Article): Promise<Translation> {
  const digest = digestOf(article);
  const root = parseFragment(article.html);
  if (!root) throw new TranslateError('empty', 'article-root-missing');

  const targets = selectTranslationTargets(root);

  if (!targets.length) throw new TranslateError('no-blocks', 'article-has-no-blocks');

  const [title, dek] = await Promise.all([
    translateLine(article.title),
    article.dek ? translateLine(article.dek) : Promise.resolve(undefined),
  ]);

  let filled = 0;
  if (ON_WORKERS) {
    filled = await translatePiecesBatched(piecesIn(root));
  } else {
    await mapLimit(targets, 4, async (node) => {
      const inner = String(node.innerHTML ?? '');
      if (!wordsIn(cleanText(inner))) return;
      node.innerHTML = await translateBlockMarkup(inner);
      filled += 1;
    });
  }

  const html = sanitize(String(root.innerHTML ?? ''));
  const text = cleanText(html);
  const words = wordsIn(text);
  if (!words || (ON_WORKERS && filled === 0)) {
    throw new TranslateError('empty', 'translation-empty');
  }

  const translation: Translation = {
    v: TRANSLATION_VERSION,
    id: article.id,
    source: article.source,
    url: article.url,
    title: tidy(title) || article.title,
    dek: dek ? tidy(dek) : undefined,
    html,
    words,
    minutes: Math.max(1, Math.round(words / 205)),
    translatedAt: Date.now(),
    engine: 'bing',
    sourceDigest: digest,
    blocks: filled,
  };

  // Persistence is an optimisation, not a condition for serving: a Worker
  // isolate has no disk, and a full disk should not throw away a finished
  // translation. The record still lives in this process's memory.
  try {
    await writeStored(translation);
  } catch (error) {
    console.warn(
      '[fire-and-frost] translation not persisted:',
      String((error as Error)?.message ?? error),
    );
  }
  memory.set(article.url, translation);
  return translation;
}

/** Translate once, no matter how many readers ask at the same moment. */
export async function ensureTranslation(article: Article): Promise<Translation> {
  const existing = await readTranslation(article);
  if (existing) return existing;

  const inFlight = pending.get(article.url);
  if (inFlight) return inFlight;

  const task = translateArticle(article).finally(() => {
    pending.delete(article.url);
  });
  pending.set(article.url, task);
  return task;
}

/**
 * Translate a short label for the archive warmer. Kept separate from
 * translateArticle because a feed item may not have a full text yet.
 */
export async function translateLabel(value: string): Promise<string> {
  return tidy(await translateLine(value));
}

/** What the health route reports about the prepared archive. */
export async function translationStats(): Promise<{
  files: number;
  bytes: number;
  embedded: number;
  editorial: number;
}> {
  const embedded = Object.keys(ARCHIVE.records ?? {}).length;
  const curated = (await editorialCounts()).total;
  try {
    const entries = await readdir(TRANSLATION_DIR, { withFileTypes: true });
    const files = entries.filter((entry) => entry.isFile() && entry.name.endsWith('.json'));
    let bytes = 0;
    for (const file of files) {
      try {
        bytes += (await stat(path.join(TRANSLATION_DIR, file.name))).size;
      } catch {
        /* a file can vanish between readdir and stat */
      }
    }
    return { files: files.length, bytes, embedded, editorial: curated };
  } catch {
    return { files: 0, bytes: 0, embedded, editorial: curated };
  }
}
