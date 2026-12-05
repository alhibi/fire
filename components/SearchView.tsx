'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useScrollMemory } from '@/lib/scroll';
import { foldSearch } from '@/lib/search-text';
import { arabicDate } from '@/lib/format';
import { SOURCES, imageAt, imageSrcSet, readHref } from '@/lib/sources';
import type { FeedItem, SourceId } from '@/lib/types';
import { Icon } from './Icons';
import { ShelfHead } from './ShelfHead';

type Scope = 'all' | SourceId;

const SCOPES: Array<{ id: Scope; label: string }> = [
  { id: 'all', label: 'العوالم الثلاثة' },
  { id: 'psyche', label: 'Psyche' },
  { id: 'aeon', label: 'Aeon' },
  { id: 'noema', label: 'Noema' },
];

const normalise = foldSearch;

type Phase = 'idle' | 'scanning' | 'done' | 'error';

interface Scan {
  phase: Phase;
  scanned: number;
  total: number;
  failed: number;
  skipped: number;
  partial: boolean;
}

const IDLE: Scan = { phase: 'idle', scanned: 0, total: 0, failed: 0, skipped: 0, partial: false };

function metaHaystack(item: FeedItem): string {
  return normalise([item.title, item.excerpt, item.author, item.section].filter(Boolean).join(' '));
}

function scoreItem(item: FeedItem, terms: string[]): number | null {
  const title = normalise(item.title);
  const haystack = metaHaystack(item);
  let score = 0;

  for (const term of terms) {
    if (!haystack.includes(term)) return null;
    if (title.includes(term)) score += 12;
    if (normalise(item.author ?? '').includes(term)) score += 3;
    if (normalise(item.section ?? '').includes(term)) score += 2;
    score += 1;
  }
  return score;
}

function Snippet({ text, terms }: { text: string; terms: string[] }) {
  const parts = text.split(/(\s+)/);
  return (
    <p className="search-snippet" dir="ltr">
      {parts.map((part, index) => {
        if (!part.trim()) return part;
        const hit = terms.some((term) => normalise(part).includes(term));
        return hit ? <mark key={index}>{part}</mark> : <span key={index}>{part}</span>;
      })}
    </p>
  );
}

function Result({
  item,
  snippet,
  terms,
  fromArchive = false,
}: {
  item: FeedItem;
  snippet?: string;
  terms: string[];
  fromArchive?: boolean;
}) {
  return (
    <div className="shelf-item">
      {item.image ? (
        <img
          className="shelf-item__thumb"
          src={imageAt(item.image, 320)}
          srcSet={imageSrcSet(item.image, [160, 320])}
          sizes="(max-width: 720px) 74px, 104px"
          alt=""
          loading="lazy"
          decoding="async"
        />
      ) : (
        <div className="shelf-item__thumb shelf-item__thumb--empty">
          {SOURCES[item.source].name}
        </div>
      )}
      <div className="shelf-item__body">
        <div className="shelf-item__top">
          <span className={`shelf-chip shelf-chip--${item.source}`}>
            {SOURCES[item.source].name}
          </span>
          {item.section ? <span className="shelf-item__meta">{item.section}</span> : null}
          {fromArchive ? <span className="search-origin">من الأرشيف</span> : null}
          {snippet ? (
            <span className="search-origin" title="النتيجة من متن المقال">
              من المتن
            </span>
          ) : null}
        </div>
        <Link className="shelf-item__title" href={readHref(item.source, item.url)} dir="ltr">
          {item.title}
        </Link>
        {snippet ? (
          <Snippet text={snippet} terms={terms} />
        ) : item.excerpt ? (
          <p className="shelf-sub" dir="ltr" style={{ margin: 0 }}>
            {item.excerpt}
          </p>
        ) : null}
        <div className="shelf-item__meta">
          {item.author ? <span>{item.author}</span> : null}
          {item.author && item.publishedAt ? <span className="sep" aria-hidden="true" /> : null}
          {item.publishedAt ? <span>{arabicDate(item.publishedAt)}</span> : null}
        </div>
      </div>
      <div className="shelf-item__actions">
        <Link
          className="shelf-icon"
          href={readHref(item.source, item.url)}
          aria-label={`افتح ${item.title}`}
        >
          <Icon name="back" size={14} />
        </Link>
      </div>
    </div>
  );
}

export function SearchView({
  items,
  initialQuery = '',
  initialScope = 'all',
}: {
  items: FeedItem[];
  initialQuery?: string;
  initialScope?: Scope;
}) {
  // the query lives in the URL so a result opened and closed comes back to the
  // same search, and the page can be shared or bookmarked as it stands
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [scope, setScope] = useState<Scope>(initialScope);
  const [snippets, setSnippets] = useState<Record<string, string>>({});
  const [archive, setArchive] = useState<FeedItem[]>([]);
  const [scan, setScan] = useState<Scan>(IDLE);
  const abortRef = useRef<AbortController | null>(null);
  useScrollMemory('/search', items.length > 0);

  const terms = useMemo(
    () => normalise(query).split(' ').filter((term) => term.length > 0),
    [query],
  );

  /* the query belongs in the URL: reopening a result returns to the same
     search, and the state survives a reload or a share */
  useEffect(() => {
    const url = new URL(window.location.href);
    const trimmed = query.trim();
    if (trimmed) url.searchParams.set('q', trimmed);
    else url.searchParams.delete('q');
    if (scope !== 'all') url.searchParams.set('scope', scope);
    else url.searchParams.delete('scope');

    const next = `${url.pathname}${url.search}`;
    if (next === `${window.location.pathname}${window.location.search}`) return;

    const timer = window.setTimeout(
      () => router.replace(next, { scroll: false }),
      480,
    );
    return () => window.clearTimeout(timer);
  }, [query, scope, router]);
  const termKey = terms.join(' ');

  /* The sitemap catalog lives in D1, not in the twenty-item feed received by
     the page. Ask it for older matches as the query changes. */
  useEffect(() => {
    if (!termKey) {
      setArchive([]);
      return;
    }
    setArchive([]);
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/catalog', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ q: query, scope, limit: 120 }),
        });
        if (!response.ok) return;
        const payload = (await response.json()) as { items?: FeedItem[] };
        if (!controller.signal.aborted) setArchive(Array.isArray(payload.items) ? payload.items : []);
      } catch {
        /* the feed results remain usable if the catalog is unavailable */
      }
    }, 260);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, scope, termKey]);

  const pool = useMemo(
    () => items.filter((item) => (scope === 'all' ? true : item.source === scope)),
    [items, scope],
  );

  const metaResults = useMemo(() => {
    if (!terms.length) return pool.slice(0, 24);
    return pool
      .map((item) => ({ item, score: scoreItem(item, terms) }))
      .filter((entry): entry is { item: FeedItem; score: number } => entry.score !== null)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return (
          (Date.parse(b.item.publishedAt ?? '') || 0) - (Date.parse(a.item.publishedAt ?? '') || 0)
        );
      })
      .map((entry) => entry.item);
  }, [pool, terms]);

  const catalogResults = useMemo(() => {
    if (!terms.length) return [];
    return archive
      .map((item) => ({ item, score: scoreItem(item, terms) }))
      .filter((entry): entry is { item: FeedItem; score: number } => entry.score !== null)
      .sort((a, b) => {
        if (b.score !== a.score) return b.score - a.score;
        return (
          (Date.parse(b.item.publishedAt ?? '') || 0) -
          (Date.parse(a.item.publishedAt ?? '') || 0)
        );
      })
      .map((entry) => entry.item);
  }, [archive, terms]);

  const results = useMemo(() => {
    const seen = new Set<string>();
    const out: FeedItem[] = [];
    for (const item of [...metaResults, ...catalogResults]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }, [catalogResults, metaResults]);

  const archiveIds = useMemo(() => new Set(catalogResults.map((item) => item.id)), [catalogResults]);
  const metaIds = useMemo(() => new Set(results.map((item) => item.id)), [results]);
  const byId = useMemo(
    () => new Map([...items, ...archive].map((item) => [item.id, item])),
    [archive, items],
  );

  const bodyResults = useMemo(
    () =>
      Object.keys(snippets)
        .filter((id) => !metaIds.has(id) && byId.has(id))
        .map((id) => byId.get(id)!)
        .sort(
          (a, b) =>
            (Date.parse(b.publishedAt ?? '') || 0) - (Date.parse(a.publishedAt ?? '') || 0),
        ),
    [snippets, metaIds, byId],
  );

  /* ask the server to read the bodies, streaming matches as they land */
  useEffect(() => {
    abortRef.current?.abort();
    if (!termKey) {
      setSnippets({});
      setScan(IDLE);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;

    const timer = window.setTimeout(async () => {
      setSnippets({});
      setScan({ phase: 'scanning', scanned: 0, total: 0, failed: 0, skipped: 0, partial: false });

      try {
        const response = await fetch('/api/search', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            accept: 'application/x-ndjson',
            'content-type': 'application/json',
          },
          body: JSON.stringify({ q: query, scope }),
        });
        if (!response.ok || !response.body) throw new Error('search-unavailable');

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        const seen = new Set<string>();

        const consume = (line: string) => {
          if (!line) return;
          let event: {
            type: string;
            total?: number;
            scanned?: number;
            failed?: number;
            skipped?: number;
            partial?: boolean;
            id?: string;
            snippet?: string;
          };
          try {
            event = JSON.parse(line);
          } catch {
            return;
          }

          if (event.type === 'start') {
            setScan((prev) => ({ ...prev, total: event.total ?? 0 }));
          } else if (event.type === 'hit' && event.id && event.snippet) {
            if (seen.has(event.id)) return;
            seen.add(event.id);
            setSnippets((prev) => ({ ...prev, [event.id as string]: event.snippet as string }));
          } else if (event.type === 'progress') {
            setScan((prev) => ({
              ...prev,
              scanned: event.scanned ?? prev.scanned,
              failed: event.failed ?? prev.failed,
            }));
          } else if (event.type === 'done') {
                          setScan((prev) => ({
              ...prev,
              phase: 'done',
              scanned: event.scanned ?? prev.scanned,
              total: event.total ?? prev.total,
              failed: event.failed ?? prev.failed,
              skipped: event.skipped ?? prev.skipped,
              partial: Boolean(event.partial),
            }));
          }
        };

        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let index = buffer.indexOf('\n');
          while (index >= 0) {
            consume(buffer.slice(0, index).trim());
            buffer = buffer.slice(index + 1);
            index = buffer.indexOf('\n');
          }
        }
        consume(buffer.trim());
        setScan((prev) => (prev.phase === 'done' ? prev : { ...prev, phase: 'done' }));
      } catch {
        if (controller.signal.aborted) return;
        setScan({ phase: 'error', scanned: 0, total: 0, failed: 0, skipped: 0, partial: false });
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [termKey, query, scope]);

  const total = results.length + bodyResults.length;
  const scopeLabel = scope === 'all' ? 'العوالم الثلاثة' : SOURCES[scope].name;

  const status = (() => {
    if (!terms.length || scan.phase === 'idle') return null;
    if (scan.phase === 'scanning') {
      return scan.total
        ? `نفحص متن المقالات… ${scan.scanned} من ${scan.total}`
        : 'نفحص متن المقالات…';
    }
    if (scan.phase === 'error') {
      return 'تعذّر فحص المتن الآن؛ تُعرض نتائج العناوين والملخصات فقط.';
    }
    if (scan.total === 0) return 'لا نصوص إضافية لفحصها.';
    const prose = Math.max(0, scan.scanned - scan.skipped);
    const allowed = Math.max(0, scan.total - scan.skipped);
    const base = scan.partial
      ? `فُحص متن ${prose} من ${allowed} مقالاً — أوقفنا الفحص عند حدّ الزمن.`
      : `فُحص متن ${prose} مقالاً بالكامل.`;
    const skipped = scan.skipped ? ` و${scan.skipped} مادة فيديو بلا متن.` : '';
    return `${base}${skipped}${scan.failed ? ` تعذّر الوصول إلى ${scan.failed}.` : ''}`;
  })();

  return (
    <div className="shelf">
      <div className="shelf__aura" aria-hidden="true" />
      <div className="shelf__page">
        <ShelfHead />

        <main className="shelf-main">
          <div className="shelf-intro">
            <span className="shelf-kicker">SEARCH THE THREE WORLDS</span>
            <h1 className="shelf-title">ابحث في Psyche و Aeon و Noema</h1>
            <p className="shelf-sub">
              البحث يبدأ في العناوين والملخصات وأسماء الكتّاب والتصنيفات، ويشمل أرشيف
              المقالات القديمة للعوالم الثلاثة، ثم يفتح متن كل مقال ليجد الجملة نفسها — لا نتائج
              من مواقع أخرى.
            </p>
          </div>

          <div className="search-field">
            <Icon name="search" size={18} />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="كلمة في العنوان أو داخل النص…"
              aria-label="ابحث في مقالات العوالم الثلاثة"
              autoComplete="off"
            />
            {query ? (
              <button type="button" className="search-clear" onClick={() => setQuery('')}>
                مسح
              </button>
            ) : null}
          </div>

          <div className="search-filters" role="group" aria-label="نطاق البحث">
            {SCOPES.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="search-filter"
                data-active={scope === entry.id ? '1' : undefined}
                onClick={() => setScope(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </div>

          <div className="search-summary">
            <span>
              {terms.length
                ? `${total} نتيجة في ${scopeLabel}${scan.phase === 'scanning' ? ' حتى الآن' : ''}`
                : `أحدث ${total} مادة في ${scopeLabel}`}
            </span>
            <span className="search-marks">FIRE, FROST &amp; EARTH ARCHIVE</span>
          </div>

          {status ? (
            <div className="search-status" data-phase={scan.phase} role="status" aria-live="polite">
              <span className="search-status__pip" aria-hidden="true" />
              <span>{status}</span>
            </div>
          ) : null}

          {total ? (
            <div className="shelf-list" data-searching={terms.length ? '1' : undefined}>
              {results.map((item) => (
                <Result
                  key={item.id}
                  item={item}
                  snippet={snippets[item.id]}
                  terms={terms}
                  fromArchive={archiveIds.has(item.id)}
                />
              ))}

              {bodyResults.length ? (
                <div className="search-divide">
                  <span className="search-divide__label">من داخل النصوص</span>
                  <span className="search-divide__count">{bodyResults.length}</span>
                  <span className="search-divide__line" aria-hidden="true" />
                </div>
              ) : null}

              {bodyResults.map((item) => (
                <Result key={item.id} item={item} snippet={snippets[item.id]} terms={terms} />
              ))}
            </div>
          ) : scan.phase === 'scanning' ? (
            <div className="search-waiting">
              <span className="search-status__pip" aria-hidden="true" />
              <p>لا نتيجة في العناوين بعد. نواصل البحث داخل النصوص…</p>
            </div>
          ) : (
            <div className="shelf-empty">
              <span className="shelf-empty__mark" aria-hidden="true">
                <Icon name="search" size={20} />
              </span>
              <h2 className="shelf-empty__title">لا توجد نتائج مطابقة</h2>
              <p className="shelf-empty__text">
                جرّب كلمة أقصر، أو ابحث باسم الكاتب، أو وسّع النطاق إلى العوالم الثلاثة. البحث يجري في
                العناوين والملخصات ومتن المقالات.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
