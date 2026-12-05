'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { arabicDate } from '@/lib/format';
import { readHref, worldMode } from '@/lib/sources';
import type { FeedItem, SourceId } from '@/lib/types';
import { useReveal } from '@/lib/useReveal';
import { Icon } from './Icons';

const PAGE = 48;
const BOOTSTRAP_DELAYS = [5000, 12000, 24000];

const COPY: Record<
  SourceId,
  { kicker: string; title: string; dek: string; placeholder: string; empty: string }
> = {
  psyche: {
    kicker: 'THE COMPLETE ARCHIVE',
    title: 'كل مقالات Psyche',
    dek: 'من أول مقال نُشر على psyche.co إلى أحدث عدد: الفهرس الكامل مرتّباً من الأحدث إلى الأقدم، مع بحث فوري في العناوين والملخصات والمتون.',
    placeholder: 'ابحث في كل مقالات Psyche…',
    empty: 'لا مقال في أرشيف Psyche يطابق هذه الكلمة.',
  },
  aeon: {
    kicker: 'COMPLETE INDEX',
    title: 'فهرس Aeon الكامل',
    dek: 'كل ما نشرته aeon.co من مقالات وأفكار ومحادثات، من الأحدث إلى الأقدم: فهرس واحد يضم العدد الجديد والأعداد القديمة.',
    placeholder: 'ابحث في كل مقالات Aeon…',
    empty: 'لا مقال في فهرس Aeon يطابق هذه الكلمة.',
  },
  noema: {
    kicker: 'ALL STRATA',
    title: 'كل طبقات Noema',
    dek: 'كل مقال في noemamag.com، من الطبقة الأولى إلى الأعمق، مرتّباً بحسب تاريخ النشر: لا عدد يغيب عن هذا الفهرس.',
    placeholder: 'ابحث في كل مقالات Noema…',
    empty: 'لا مقال في طبقات Noema يطابق هذه الكلمة.',
  },
};

function formatCount(value: number): string {
  return value.toLocaleString('en-US');
}

function ArchiveRow({ item, index }: { item: FeedItem; index: number }) {
  return (
    <Link className="arc__row" href={readHref(item.source, item.url)}>
      <span className="arc__num">{String(index).padStart(3, '0')}</span>
      <span className="arc__body">
        <span className="arc__name" dir="ltr" lang="en">
          {item.title}
        </span>
        <span className="arc__meta">
          {item.section ? <span dir="ltr">{item.section}</span> : null}
          {item.section && (item.publishedAt || item.author) ? (
            <span className="arc__dot" aria-hidden="true" />
          ) : null}
          {item.publishedAt ? <span>{arabicDate(item.publishedAt)}</span> : null}
          {item.publishedAt && item.author ? (
            <span className="arc__dot" aria-hidden="true" />
          ) : null}
          {item.author ? <span dir="ltr">{item.author}</span> : null}
        </span>
      </span>
      <span className="arc__go" aria-hidden="true">
        <Icon name="forward" size={13} />
      </span>
    </Link>
  );
}

export function WorldArchive({
  source,
  initial,
  total,
  enabled = false,
}: {
  source: SourceId;
  initial: FeedItem[];
  total: number;
  /** D1 is bound: the durable archive exists and can be queried. */
  enabled?: boolean;
}) {
  const copy = COPY[source];
  const [list, setList] = useState<FeedItem[]>(initial);
  const [count, setCount] = useState(Math.max(total, initial.length));
  const [offset, setOffset] = useState(initial.length);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<FeedItem[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [bootstrapAttempt, setBootstrapAttempt] = useState(0);
  const seen = useRef(new Set(initial.map((item) => item.id)));
  useReveal(list.length + (hits?.length ?? 0));

  const appendPage = useCallback((page: FeedItem[]): number => {
    const fresh = page.filter((item) => {
      if (seen.current.has(item.id)) return false;
      seen.current.add(item.id);
      return true;
    });
    if (fresh.length) setList((prev) => [...prev, ...fresh]);
    return fresh.length;
  }, []);

  /* On a brand-new database the sitemap crawl is still running when the first
     reader arrives. The archive section used to stay invisible until a manual
     reload; it now fills itself as soon as the catalog has rows. */
  useEffect(() => {
    if (!enabled || count > 0 || list.length) return;
    if (bootstrapAttempt >= BOOTSTRAP_DELAYS.length) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/catalog?scope=${source}&limit=${PAGE}&offset=0`, {
          cache: 'no-store',
        });
        if (!response.ok) throw new Error('catalog-unavailable');
        const payload = (await response.json()) as { items?: FeedItem[]; total?: number | null };
        if (cancelled) return;
        const page = Array.isArray(payload.items) ? payload.items : [];
        if (typeof payload.total === 'number') setCount(Math.max(payload.total, page.length));
        if (page.length) {
          appendPage(page);
          setOffset(page.length);
          return;
        }
      } catch {
        /* a later attempt retries */
      }
      if (!cancelled) setBootstrapAttempt((value) => value + 1);
    }, BOOTSTRAP_DELAYS[bootstrapAttempt]);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [appendPage, bootstrapAttempt, count, enabled, list.length, source]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setHits(null);
      setSearching(false);
      setSearchError(false);
      return;
    }

    const controller = new AbortController();
    setSearching(true);
    setSearchError(false);

    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/catalog?scope=${source}&q=${encodeURIComponent(q)}&limit=80`,
          { signal: controller.signal, cache: 'no-store' },
        );
        if (!response.ok) throw new Error('search-unavailable');
        const payload = (await response.json()) as { items?: FeedItem[] };
        if (!controller.signal.aborted) {
          setHits(Array.isArray(payload.items) ? payload.items : []);
        }
      } catch {
        if (!controller.signal.aborted) {
          setSearchError(true);
          setHits([]);
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 280);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, source]);

  const loadMore = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const response = await fetch(
        `/api/catalog?scope=${source}&limit=${PAGE}&offset=${offset}`,
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error('catalog-unavailable');
      const payload = (await response.json()) as { items?: FeedItem[]; total?: number | null };
      const page = Array.isArray(payload.items) ? payload.items : [];
      appendPage(page);
      setOffset((prev) => prev + page.length);
      if (typeof payload.total === 'number') setCount(payload.total);
      if (!page.length) setCount((prev) => Math.max(prev, offset));
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }, [appendPage, busy, offset, source]);

  if (!enabled) return null;

  const mode = worldMode(source);
  const showingSearch = query.trim().length >= 2;
  const rows = showingSearch ? (hits ?? []) : list;
  const remaining = Math.max(0, count - list.length);
  const exhaustedBootstrap = count === 0 && bootstrapAttempt >= BOOTSTRAP_DELAYS.length;
  const status = showingSearch
    ? searching
      ? 'يبحث في الفهرس…'
      : `${rows.length} نتيجة`
    : count
      ? `عرض ${formatCount(list.length)} من ${formatCount(count)}`
      : 'يُبنى الفهرس الآن…';

  return (
    <section
      className={`arc arc--${mode}`}
      id="archive"
      aria-labelledby={`archive-title-${source}`}
      data-reveal
    >
      <div className="container">
        <div className="arc__head">
          <div className="arc__head-main">
            <span className="arc__kicker">{copy.kicker}</span>
            <h2 className="arc__title" id={`archive-title-${source}`}>
              {copy.title}
            </h2>
            <p className="arc__dek">{copy.dek}</p>
          </div>
          <div className="arc__stat">
            <span className="arc__stat-num">{count ? formatCount(count) : '—'}</span>
            <span className="arc__stat-label">مادة في الفهرس الكامل</span>
          </div>
        </div>

        <div className="arc__tools">
          <label className="arc__search">
            <Icon name="search" size={16} />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={copy.placeholder}
              aria-label={copy.placeholder}
              autoComplete="off"
              enterKeyHint="search"
            />
            {query ? (
              <button type="button" onClick={() => setQuery('')}>
                مسح
              </button>
            ) : null}
          </label>
          <span className="arc__hint" role="status" aria-live="polite">
            {status}
          </span>
        </div>

        {showingSearch && searchError ? (
          <p className="arc__empty">
            تعذّر البحث في الفهرس الآن. أعد المحاولة بعد لحظة، أو تصفّح الفهرس كاملاً.
          </p>
        ) : rows.length ? (
          <div className="arc__list">
            {rows.map((item, position) => (
              <ArchiveRow key={item.id} item={item} index={position + 1} />
            ))}
          </div>
        ) : (
          <p className="arc__empty">
            {showingSearch
              ? copy.empty
              : exhaustedBootstrap
                ? 'لم يكتمل بناء الفهرس في هذه اللحظة. أعد المحاولة بعد قليل.'
                : 'يُبنى الفهرس الآن… يعود تلقائياً حين تجهز أول دفعة.'}
          </p>
        )}

        {!showingSearch && !count && exhaustedBootstrap ? (
          <div className="arc__more">
            <button
              type="button"
              onClick={() => {
                setBootstrapAttempt(0);
                setBusy(true);
                window.setTimeout(() => setBusy(false), 700);
              }}
              disabled={busy}
            >
              إعادة محاولة بناء الفهرس
            </button>
          </div>
        ) : null}

        {!showingSearch && remaining > 0 ? (
          <div className="arc__more">
            <button type="button" onClick={loadMore} disabled={busy}>
              {busy ? 'يُحمّل المزيد…' : `تحميل المزيد · ${formatCount(remaining)} متبقٍ`}
            </button>
          </div>
        ) : null}

        {error ? (
          <p className="arc__empty arc__error" role="alert">
            تعذّر تحميل بقية الفهرس.{' '}
            <button type="button" className="arc__retry" onClick={loadMore}>
              إعادة المحاولة
            </button>
          </p>
        ) : null}

        {!showingSearch && !remaining && count > 0 ? (
          <p className="arc__end">نهاية الفهرس — {formatCount(count)} مادة.</p>
        ) : null}
      </div>
    </section>
  );
}
