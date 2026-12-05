'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { mergeArticleMeta } from '@/lib/article-meta';
import { fetchArticle } from '@/lib/clientFeed';
import { arabicDate, minutesLabel } from '@/lib/format';
import {
  readOffline,
  readOfflineTranslation,
  saveOffline,
  saveOfflineTranslation,
} from '@/lib/offline';
import { SOURCES, imageSrcSet, readHref, worldMode } from '@/lib/sources';
import { library, useLibrary, type LibrarySeed } from '@/lib/store';
import type { Translation } from '@/lib/translate';
import type { Article, ArticleMeta, ExtractionResult, FeedItem, SourceId } from '@/lib/types';
import { Icon } from './Icons';

function seedOf(source: SourceId, meta: ArticleMeta, minutes?: number): LibrarySeed {
  return {
    id: meta.id,
    source,
    title: meta.title,
    url: meta.url,
    author: meta.author,
    publishedAt: meta.publishedAt,
    image: meta.heroImage,
    section: meta.section,
    minutes,
  };
}

export function Reader({
  source,
  meta,
  article,
  translation,
  reason,
  related,
}: {
  source: SourceId;
  meta: ArticleMeta;
  article: Article | null;
  translation: Translation | null;
  reason?: string;
  related: FeedItem[];
}) {
  const sourceConfig = SOURCES[source];
  const router = useRouter();
  const lib = useLibrary();
  const prefs = lib.prefs;
  const lang = prefs.lang;

  const [arabic, setArabic] = useState<Translation | null>(translation);
  const [trStatus, setTrStatus] = useState<'idle' | 'translating' | 'failed'>(
    translation ? 'idle' : 'translating',
  );
  const [data, setData] = useState<Article | null>(article);
  const [state, setState] = useState<'ready' | 'loading' | 'error' | 'empty'>(
    article
      ? 'ready'
      : reason === 'no-body' || reason === 'blocked' || reason === 'video'
        ? 'empty'
        : 'loading',
  );
  const [failure, setFailure] = useState<string>(reason ?? 'unavailable');
  const [fromDevice, setFromDevice] = useState(false);
  const [pct, setPct] = useState(0);
  const [barHidden, setBarHidden] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const articleRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const settingsButtonRef = useRef<HTMLButtonElement>(null);
  const lastYRef = useRef(0);
  const lastCommitRef = useRef(0);
  const lastSavedProgressRef = useRef(0);
  const rememberedRef = useRef(false);
  const restoredRef = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The header must describe the article the reader actually has. The server
  // may only know a slug title when extraction failed; /api/article later
  // supplies the real headline, byline and hero image.
  const shown = mergeArticleMeta(meta, data);

  const active = arabic && lang === 'ar' ? arabic : null;
  const activeWords = active?.words ?? data?.words ?? 0;
  const activeMinutes = active?.minutes ?? data?.minutes;
  const seed = seedOf(source, shown, activeMinutes ?? data?.minutes);
  const saved = Boolean(lib.entries[meta.id]?.savedAt);
  const queued = Boolean(lib.entries[meta.id]?.queuedAt);

  /* back should return to where the reader came from (search, shelf, a world),
     not always to the world, and fall back to the world on a cold open */
  const goBack = useCallback(() => {
    // Next keeps no depth marker in history.state, so the entry count is the
    // honest test: with anything behind us, Back belongs to the browser.
    if (window.history.length > 1) router.back();
    else router.push(`/${source}`);
  }, [router, source]);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);

  /* remember the visit */
  useEffect(() => {
    if (rememberedRef.current) return;
    rememberedRef.current = true;
    // leave the browser's own scroll restoration alone: returning to a world
    // has to land where the reader left it, not at the top of the feed
    library.remember(seedOf(source, meta));
  }, [meta, source]);

  /* A visit that began with a slug title is upgraded in place once the article
     arrives, so the library and history show the real headline and byline. */
  useEffect(() => {
    if (!data) return;
    library.remember(seedOf(source, mergeArticleMeta(meta, data), data.minutes));
  }, [data, meta, source]);

  /* keep the full text on the device for offline reading */
  useEffect(() => {
    if (data) void saveOffline(data);
  }, [data]);

  useEffect(() => {
    if (arabic) void saveOfflineTranslation(arabic);
  }, [arabic]);

  /* The tab title follows whichever edition is on screen; the server could
     only offer the slug before the article was extracted. */
  useEffect(() => {
    const name = active?.title || shown.title;
    if (name) document.title = `${name} · FIRE, FROST & EARTH`;
  }, [active, shown.title]);

  /* fetch the full text when the server could not */
  useEffect(() => {
    if (article) return;
    if (reason === 'no-body' || reason === 'blocked' || reason === 'video') {
      setFailure(reason);
      setState('empty');
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const response = await fetchArticle(meta.url);
        if (!response.ok) throw new Error('article-unavailable');
        const result = (await response.json()) as ExtractionResult;
        if (cancelled) return;
        if (result.ok && result.article) {
          setData(result.article);
          setState('ready');
          return;
        }
        setFailure(result.reason ?? 'no-body');
        setState(
          result.reason === 'no-body' || result.reason === 'blocked' || result.reason === 'video'
            ? 'empty'
            : 'error',
        );
      } catch {
        const offline = await readOffline(meta.id);
        if (cancelled) return;
        if (offline) {
          setData(offline);
          setFromDevice(true);
          setState('ready');
          // The Arabic edition is cached separately; without this the reader
          // would silently fall back to English when the network is gone.
          const edition = await readOfflineTranslation(meta.id);
          if (edition && !cancelled) {
            setArabic(edition);
            setTrStatus('idle');
          }
        } else {
          setFailure('unavailable');
          setState('error');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [article, meta.id, meta.url, reason]);

  /* The Arabic edition is prepared on the server. Poll until it lands, then
     swap it into place without a reload; the English text stays readable the
     whole time. */
  useEffect(() => {
    if (arabic || !data || state !== 'ready' || trStatus !== 'translating') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;

    const poll = async () => {
      attempts += 1;
      try {
        const response = await fetch('/api/translate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ url: meta.url }),
          cache: 'no-store',
        });
        if (cancelled) return;
        if (response.ok) {
          const payload = (await response.json()) as {
            ready?: boolean;
            translation?: Translation;
            reason?: string;
          };
          if (payload.ready && payload.translation) {
            setArabic(payload.translation);
            setTrStatus('idle');
            return;
          }
          if (payload.reason) {
            setTrStatus('failed');
            return;
          }
        }
      } catch {
        /* a dropped poll is not a failed translation */
      }
      if (cancelled) return;
      if (attempts >= 60) {
        setTrStatus('failed');
        return;
      }
      timer = setTimeout(poll, attempts < 10 ? 1500 : 3000);
    };

    timer = setTimeout(poll, 500);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [arabic, data, meta.url, state, trStatus]);

  /* restore the saved reading position */
  useEffect(() => {
    if (!lib.ready || restoredRef.current || !data) return;
    restoredRef.current = true;
    const entry = lib.entries[meta.id];
    const target = entry?.scroll ?? 0;
    if (target < 0.02) return;
    requestAnimationFrame(() => {
      const element = articleRef.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const absoluteTop = rect.top + window.scrollY;
      const end = absoluteTop + element.offsetHeight - window.innerHeight;
      if (end <= absoluteTop) return;
      const y = absoluteTop + (end - absoluteTop) * target;
      window.scrollTo({ top: Math.max(0, y - 48), behavior: 'auto' });
    });
  }, [data, lib.ready, lib.entries, meta.id]);

  /* progress, toolbar hiding and position saving */
  useEffect(() => {
    if (!data) return;
    let frame = 0;

    const measure = () => {
      frame = 0;
      const element = articleRef.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const absoluteTop = rect.top + window.scrollY;
      const start = absoluteTop - 140;
      const end = absoluteTop + element.offsetHeight - window.innerHeight * 0.92;
      const span = Math.max(1, end - start);
      const raw = (window.scrollY - start) / span;
      const progress = Math.min(1, Math.max(0, raw));
      const scrollRatio = Math.min(1, Math.max(0, (window.scrollY - absoluteTop) / Math.max(1, element.offsetHeight - window.innerHeight)));

      if (fillRef.current) fillRef.current.style.transform = `scaleX(${progress})`;
      const rounded = Math.round(progress * 100);
      setPct((current) => (current === rounded ? current : rounded));

      const now = Date.now();
      const moved = Math.abs(progress - lastSavedProgressRef.current) > 0.01;
      if ((now - lastCommitRef.current > 1400 && moved) || progress > 0.995) {
        lastCommitRef.current = now;
        lastSavedProgressRef.current = progress;
        library.setPosition(meta.id, progress, scrollRatio);
      }

      const y = window.scrollY;
      if (y > 220 && y > lastYRef.current + 4) setBarHidden(true);
      else if (y < lastYRef.current - 4 || y < 120) setBarHidden(false);
      lastYRef.current = y;
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [arabic, data, lang, meta.id]);

  /* quiet reveals for headings, figures and quotes */
  useEffect(() => {
    if (!data) return;
    const root = articleRef.current;
    if (!root) return;
    const targets = Array.from(
      root.querySelectorAll<HTMLElement>('.rdr-prose h2, .rdr-prose figure, .rdr-prose blockquote'),
    );
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof IntersectionObserver === 'undefined') {
      targets.forEach((target) => target.classList.add('is-in'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -12% 0px', threshold: 0.04 },
    );
    targets.forEach((target) => observer.observe(target));
    const fallback = window.setTimeout(() => {
      targets.forEach((target) => target.classList.add('is-in'));
    }, 2600);
    return () => {
      observer.disconnect();
      window.clearTimeout(fallback);
    };
  }, [arabic, data, lang]);

  /* the panel takes focus, and gives it back to its button on close */
  useEffect(() => {
    if (!panelOpen) return;
    const first = panelRef.current?.querySelector<HTMLInputElement>('input[type="range"]');
    first?.focus({ preventScroll: true });
    return () => {
      settingsButtonRef.current?.focus({ preventScroll: true });
    };
  }, [panelOpen]);

  /* on a phone the sheet owns the screen; the page behind it must not scroll */
  useEffect(() => {
    if (!panelOpen) return;
    if (!window.matchMedia('(max-width: 720px)').matches) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [panelOpen]);

  /* settings panel: escape + outside click */
  useEffect(() => {
    if (!panelOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPanelOpen(false);
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (settingsButtonRef.current?.contains(target)) return;
      setPanelOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [panelOpen]);

  const toggleSave = () => {
    const nowSaved = library.toggleSaved(seed);
    showToast(nowSaved ? 'حُفظ المقال في المحفوظات' : 'أُزيل المقال من المحفوظات');
    navigator.vibrate?.(8);
  };

  const toggleQueue = () => {
    const nowQueued = library.toggleQueued(seed);
    showToast(nowQueued ? 'أُضيف إلى قائمة القراءة' : 'أُزيل من قائمة القراءة');
    navigator.vibrate?.(8);
  };

  /* switching editions keeps the reader at the same place in the essay */
  const switchLang = (next: 'ar' | 'en') => {
    if (next === lang) return;
    const element = articleRef.current;
    let ratio = 0;
    if (element) {
      const rect = element.getBoundingClientRect();
      const top = rect.top + window.scrollY;
      const span = Math.max(1, element.offsetHeight - window.innerHeight);
      ratio = Math.min(1, Math.max(0, (window.scrollY - top) / span));
    }
    library.setPrefs({ lang: next });
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const nextElement = articleRef.current;
        if (!nextElement) return;
        const rect = nextElement.getBoundingClientRect();
        const top = rect.top + window.scrollY;
        const span = Math.max(0, nextElement.offsetHeight - window.innerHeight);
        window.scrollTo({ top: top + span * ratio, behavior: 'auto' });
      });
    });
  };

  const vars: CSSProperties = {
    ['--read-size' as string]: `${prefs.size}px`,
    ['--read-measure' as string]: `${prefs.measure}px`,
    ['--read-leading' as string]: String(prefs.leading),
  };

  return (
    <div
      className={`rdr rdr--${worldMode(source)}`}
      data-theme={prefs.theme}
      style={vars}
    >
      <div className="rdr-progress" aria-hidden="true">
        <div className="rdr-progress__fill" ref={fillRef} />
      </div>

      <div className="rdr-bar" data-hidden={barHidden ? '1' : undefined}>
        <button
          type="button"
          className="rdr-bar__back"
          onClick={goBack}
          aria-label={`رجوع — ${sourceConfig.arabic}`}
        >
          <Icon name="back" size={15} />
          <span>رجوع</span>
        </button>
        <span className="rdr-bar__source">{sourceConfig.name}</span>
        <span className="rdr-bar__pct" aria-hidden="true">
          {pct}%
        </span>

        <div className="rdr-lang" role="group" aria-label="لغة القراءة">
          <button
            type="button"
            data-on={lang === 'ar' ? '1' : undefined}
            aria-pressed={lang === 'ar'}
            onClick={() => switchLang('ar')}
          >
            عربي
          </button>
          <button
            type="button"
            data-on={lang === 'en' ? '1' : undefined}
            aria-pressed={lang === 'en'}
            lang="en"
            onClick={() => switchLang('en')}
          >
            EN
          </button>
        </div>

        <div className="rdr-bar__actions">
          <button
            type="button"
            className="rdr-tool"
            data-on={saved ? '1' : undefined}
            aria-pressed={saved}
            aria-label={saved ? 'إزالة من المحفوظات' : 'حفظ المقال'}
            onClick={toggleSave}
          >
            <Icon name="bookmark" size={14} />
            <span className="rdr-tool__label">{saved ? 'محفوظ' : 'حفظ'}</span>
          </button>
          <button
            type="button"
            className="rdr-tool"
            data-on={queued ? '1' : undefined}
            aria-pressed={queued}
            aria-label={queued ? 'إزالة من قائمة القراءة' : 'أضف إلى قائمة القراءة'}
            onClick={toggleQueue}
          >
            <Icon name="plus" size={14} />
            <span className="rdr-tool__label">لاحقاً</span>
          </button>
          <button
            type="button"
            className="rdr-tool"
            ref={settingsButtonRef}
            data-on={panelOpen ? '1' : undefined}
            aria-expanded={panelOpen}
            aria-label="إعدادات القراءة"
            onClick={() => setPanelOpen((open) => !open)}
          >
            <Icon name="sliders" size={14} />
            <span className="rdr-tool__label">القراءة</span>
          </button>
        </div>
      </div>

      {source === 'psyche' ? (
        <header className="rdr-head rdr-head--psy">
          {shown.heroImage ? (
            <div className="rdr-head__media">
              <img
                src={shown.heroImage}
                srcSet={imageSrcSet(shown.heroImage, [720, 1080, 1440, 1800])}
                sizes="100vw"
                alt={shown.imageAlt ?? ''}
                loading="eager"
                fetchPriority="high"
                decoding="async"
              />
            </div>
          ) : null}
          <div className="rdr-head__inner">
            <div className="rdr-kicker">
              <span>{shown.section ?? 'Psyche'}</span>
              <span className="dot" aria-hidden="true" />
              <span>PSYCHE</span>
              {data ? (
                <>
                  <span className="dot" aria-hidden="true" />
                  <span>{minutesLabel(data.minutes)}</span>
                </>
              ) : null}
            </div>
            {active ? (
              <>
                <h1 className="rdr-title rdr-title--ar" dir="rtl" lang="ar">
                  {active.title}
                </h1>
                {active.dek ? (
                  <p className="rdr-dek rdr-dek--ar" dir="rtl" lang="ar">
                    {active.dek}
                  </p>
                ) : null}
                <p className="rdr-orig" dir="ltr" lang="en">
                  {shown.title}
                </p>
              </>
            ) : (
              <>
                <h1 className="rdr-title" dir="ltr" lang="en">
                  {shown.title}
                </h1>
                {shown.dek ? (
                  <p className="rdr-dek" dir="ltr" lang="en">
                    {shown.dek}
                  </p>
                ) : null}
              </>
            )}
            <div className="rdr-meta">
              {shown.author ? <strong>{shown.author}</strong> : null}
              {shown.author && shown.publishedAt ? <span className="sep" aria-hidden="true" /> : null}
              {shown.publishedAt ? <span>{arabicDate(shown.publishedAt)}</span> : null}
              <span className="sep" aria-hidden="true" />
              <span>
                {active ? 'النسخة العربية · ترجمة آلية' : `النص الكامل من ${sourceConfig.domain}`}
              </span>
              {fromDevice ? (
                <>
                  <span className="sep" aria-hidden="true" />
                  <span>نسخة محفوظة على جهازك</span>
                </>
              ) : null}
            </div>
          </div>
        </header>
      ) : source === 'noema' ? (
        <header className="rdr-head rdr-head--noe">
          <div className="rdr-head__inner rdr-head__inner--noe">
            <div className="rdr-kicker">
              <span>{shown.section ?? 'Noema'}</span>
              <span className="dot" aria-hidden="true" />
              <span>NOEMA</span>
              {data ? (
                <>
                  <span className="dot" aria-hidden="true" />
                  <span>{minutesLabel(data.minutes)}</span>
                </>
              ) : null}
            </div>
            {active ? (
              <>
                <h1 className="rdr-title rdr-title--ar" dir="rtl" lang="ar">
                  {active.title}
                </h1>
                {active.dek ? (
                  <p className="rdr-dek rdr-dek--ar" dir="rtl" lang="ar">
                    {active.dek}
                  </p>
                ) : null}
                <p className="rdr-orig" dir="ltr" lang="en">
                  {shown.title}
                </p>
              </>
            ) : (
              <>
                <h1 className="rdr-title" dir="ltr" lang="en">
                  {shown.title}
                </h1>
                {shown.dek ? (
                  <p className="rdr-dek" dir="ltr" lang="en">
                    {shown.dek}
                  </p>
                ) : null}
              </>
            )}
            <div className="rdr-meta">
              {shown.author ? <strong>{shown.author}</strong> : null}
              {shown.author && shown.publishedAt ? <span className="sep" aria-hidden="true" /> : null}
              {shown.publishedAt ? <span>{arabicDate(shown.publishedAt)}</span> : null}
              <span className="sep" aria-hidden="true" />
              <span>
                {active ? 'النسخة العربية · ترجمة آلية' : `النص الكامل من ${sourceConfig.domain}`}
              </span>
              {fromDevice ? (
                <>
                  <span className="sep" aria-hidden="true" />
                  <span>نسخة محفوظة على جهازك</span>
                </>
              ) : null}
            </div>
            {shown.heroImage ? (
              <figure className="rdr-figure-inset rdr-figure-inset--noe">
                <img
                  src={shown.heroImage}
                  srcSet={imageSrcSet(shown.heroImage, [720, 1080, 1440, 1800])}
                  sizes="100vw"
                  alt={shown.imageAlt ?? ''}
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                />
                <figcaption>
                  <span dir="ltr">{shown.imageAlt ?? shown.title}</span>
                  <span>{shown.section ?? 'Noema'}</span>
                </figcaption>
              </figure>
            ) : null}
          </div>
        </header>
      ) : (
        <header className="rdr-head rdr-head--aeo">
          <div className="rdr-head__inner rdr-head__inner--aeo">
            <div className="rdr-kicker">
              <span>{shown.section ?? 'Aeon'}</span>
              <span className="dot" aria-hidden="true" />
              <span>AEON</span>
              {data ? (
                <>
                  <span className="dot" aria-hidden="true" />
                  <span>{minutesLabel(data.minutes)}</span>
                </>
              ) : null}
            </div>
            {active ? (
              <>
                <h1 className="rdr-title rdr-title--ar" dir="rtl" lang="ar">
                  {active.title}
                </h1>
                {active.dek ? (
                  <p className="rdr-dek rdr-dek--ar" dir="rtl" lang="ar">
                    {active.dek}
                  </p>
                ) : null}
                <p className="rdr-orig" dir="ltr" lang="en">
                  {shown.title}
                </p>
              </>
            ) : (
              <>
                <h1 className="rdr-title" dir="ltr" lang="en">
                  {shown.title}
                </h1>
                {shown.dek ? (
                  <p className="rdr-dek" dir="ltr" lang="en">
                    {shown.dek}
                  </p>
                ) : null}
              </>
            )}
            <div className="rdr-meta">
              {shown.author ? <strong>{shown.author}</strong> : null}
              {shown.author && shown.publishedAt ? <span className="sep" aria-hidden="true" /> : null}
              {shown.publishedAt ? <span>{arabicDate(shown.publishedAt)}</span> : null}
              <span className="sep" aria-hidden="true" />
              <span>
                {active ? 'النسخة العربية · ترجمة آلية' : `النص الكامل من ${sourceConfig.domain}`}
              </span>
            </div>
            {shown.heroImage ? (
              <figure className="rdr-figure-inset">
                <img
                src={shown.heroImage}
                srcSet={imageSrcSet(shown.heroImage, [720, 1080, 1440, 1800])}
                sizes="100vw"
                alt={shown.imageAlt ?? ''}
                loading="eager"
                fetchPriority="high"
                decoding="async"
              />
                <figcaption>
                  <span dir="ltr">{shown.imageAlt ?? shown.title}</span>
                  <span>{shown.section ?? 'Aeon'}</span>
                </figcaption>
              </figure>
            ) : null}
          </div>
        </header>
      )}

      <main className="rdr-main">
        {state === 'ready' && data ? (
          <div className="rdr-article" ref={articleRef}>
            {lang === 'ar' && !arabic ? (
              <div
                className="rdr-trwait"
                role="status"
                aria-live="polite"
                data-failed={trStatus === 'failed' ? '1' : undefined}
              >
                <span className="rdr-trwait__mark" aria-hidden="true" />
                <div className="rdr-trwait__body">
                  <span className="rdr-trwait__title">
                    {trStatus === 'failed' ? 'تعذّرت الترجمة الآن' : 'نُعِدّ النسخة العربية'}
                  </span>
                  <span className="rdr-trwait__text">
                    {trStatus === 'failed'
                      ? 'قد يكون المحرّك مشغولاً. النص الإنجليزي كامل أمامك، ويمكنك إعادة المحاولة.'
                      : 'تظهر مكان النص الإنجليزي تلقائياً حين تجهز، ويمكنك متابعة القراءة الآن.'}
                  </span>
                </div>
                {trStatus === 'failed' ? (
                  <button
                    type="button"
                    className="rdr-trwait__retry"
                    onClick={() => setTrStatus('translating')}
                  >
                    أعد المحاولة
                  </button>
                ) : (
                  <span className="rdr-trwait__dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                )}
              </div>
            ) : null}

            {active ? (
              <article
                className="rdr-prose rdr-prose--ar"
                dir="rtl"
                lang="ar"
                dangerouslySetInnerHTML={{ __html: active.html }}
              />
            ) : (
              <article
                className="rdr-prose"
                dir="ltr"
                lang="en"
                dangerouslySetInnerHTML={{ __html: data.html }}
              />
            )}

            <section className="rdr-end">
              <div className="rdr-end__seal">
                <span className="rdr-seal" aria-hidden="true">
                  <Icon name="check" size={18} />
                </span>
                <div className="rdr-end__label">
                  <span className="rdr-end__title">
                    {active ? 'بلغتَ ختام الترجمة' : 'تمت القراءة'}
                  </span>
                  <span className="rdr-end__sub">
                    {activeWords} كلمة · {minutesLabel(activeMinutes)} · {sourceConfig.name}
                  </span>
                </div>
              </div>

              <div className="rdr-sourcecard">
                <div className="rdr-sourcecard__meta">
                  <span className="rdr-sourcecard__title">المصدر الأصلي</span>
                  <div className="rdr-sourcecard__line">
                    {shown.author ? <span>{shown.author}</span> : null}
                    {shown.author && shown.publishedAt ? (
                      <span className="sep" aria-hidden="true" />
                    ) : null}
                    {shown.publishedAt ? <span>{arabicDate(shown.publishedAt)}</span> : null}
                    <span className="sep" aria-hidden="true" />
                    <span>{sourceConfig.domain}</span>
                  </div>
                  {active ? (
                    <span className="rdr-sourcecard__note">
                      تُرجم النص آلياً من الإنجليزية. النسخة الأصلية هي المرجع.
                    </span>
                  ) : null}
                </div>
                <a
                  className="rdr-original"
                  href={meta.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  اقرأ على {sourceConfig.name}
                  <Icon name="external" size={13} />
                </a>
              </div>

              <div className="rdr-end__actions">
                <button
                  type="button"
                  className="rdr-end__btn"
                  data-on={saved ? '1' : undefined}
                  onClick={toggleSave}
                  aria-pressed={saved}
                >
                  <Icon name="bookmark" size={14} />
                  {saved ? 'في المحفوظات' : 'احفظ المقال'}
                </button>
                <button
                  type="button"
                  className="rdr-end__btn"
                  data-on={queued ? '1' : undefined}
                  onClick={toggleQueue}
                  aria-pressed={queued}
                >
                  <Icon name="plus" size={14} />
                  {queued ? 'في قائمة القراءة' : 'اقرأه لاحقاً'}
                </button>
                <Link className="rdr-end__btn" href="/library">
                  <Icon name="book" size={14} />
                  المكتبة
                </Link>
              </div>

              {related.length ? (
                <div className="rdr-related">
                  <div className="rdr-related__head">
                    <span className="rdr-related__title">المزيد من {sourceConfig.name}</span>
                    <span className="rdr-related__line" aria-hidden="true" />
                  </div>
                  {related.map((item) => (
                    <Link
                      className="rdr-related__item"
                      key={item.id}
                      href={readHref(source, item.url)}
                    >
                      <div>
                        <div className="rdr-related__name" dir="ltr">
                          {item.title}
                        </div>
                        <div className="rdr-related__meta">
                          {item.author ? <span>{item.author}</span> : null}
                          {item.author && item.publishedAt ? (
                            <span className="sep" aria-hidden="true" />
                          ) : null}
                          {item.publishedAt ? <span>{arabicDate(item.publishedAt)}</span> : null}
                          {item.section ? (
                            <>
                              <span className="sep" aria-hidden="true" />
                              <span>{item.section}</span>
                            </>
                          ) : null}
                        </div>
                      </div>
                      <span className="rdr-related__go" aria-hidden="true">
                        اقرأ
                      </span>
                    </Link>
                  ))}
                </div>
              ) : null}
            </section>
          </div>
        ) : state === 'loading' ? (
          <div className="rdr-article">
            <div className="rdr-skeleton" aria-hidden="true">
              <div className="rdr-skeleton__title" />
              <div className="rdr-skeleton__line" />
              <div className="rdr-skeleton__line" />
              <div className="rdr-skeleton__line" />
              <div className="rdr-skeleton__bar" />
              <div className="rdr-skeleton__line" />
              <div className="rdr-skeleton__line" />
              <div className="rdr-skeleton__line" />
            </div>
            <p className="visually-hidden">يُجلب النص الكامل من المصدر…</p>
          </div>
        ) : (
          <div className="rdr-state">
            <span className="rdr-state__mark" aria-hidden="true">
              <span />
            </span>
            <h2 className="rdr-state__title">
              {state !== 'empty'
                ? 'تعذّر جلب المقال'
                : failure === 'video'
                  ? 'هذه مادة فيديو، لا مقال'
                  : 'النص الكامل غير متاح لهذه المادة'}
            </h2>
            <p className="rdr-state__text">
              {state !== 'empty'
                ? 'لم يستجب المصدر في هذه اللحظة. يمكنك المحاولة مرة أخرى أو فتح المقال الأصلي مباشرة.'
                : failure === 'video'
                  ? 'المصدر ينشر هذه المادة في صورة فيلم. لا نحوّل وصف الفيديو إلى مقال كامل — شاهده في مكانه الأصلي.'
                  : failure === 'blocked'
                    ? 'هذه المادة محجوبة خلف وصول مقيّد على الموقع الأصلي، ولا نتجاوز ذلك.'
                    : 'لا يوجد في الصفحة نص تحريري يمكن استخراجه. لا نعرض مقتطف الخلاصة وكأنه مقال كامل.'}
            </p>
            <div className="rdr-state__actions">
              <a className="rdr-original" href={meta.url} target="_blank" rel="noopener noreferrer">
                {failure === 'video' ? 'شاهد على ' : 'افتح المقال على '}
                {sourceConfig.name}
                <Icon name="external" size={13} />
              </a>
              <Link className="rdr-end__btn" href={`/${source}`}>
                العودة إلى {sourceConfig.arabic}
              </Link>
            </div>
          </div>
        )}
      </main>

      {panelOpen ? (
        <div className="rdr-panel" ref={panelRef} role="dialog" aria-label="إعدادات القراءة">
          <div className="rdr-panel__head">
            <span className="rdr-panel__title">إعدادات القراءة</span>
            <button type="button" className="rdr-panel__reset" onClick={() => library.resetPrefs()}>
              استعادة الأصل
            </button>
          </div>

          <div className="rdr-panel__row">
            <label className="rdr-panel__label" htmlFor="rdr-size">
              حجم النص
              <span className="rdr-panel__value">{prefs.size}px</span>
            </label>
            <input
              id="rdr-size"
              className="rdr-range"
              type="range"
              min={16}
              max={28}
              step={1}
              value={prefs.size}
              onChange={(event) => library.setPrefs({ size: Number(event.target.value) })}
            />
          </div>

          <div className="rdr-panel__row">
            <label className="rdr-panel__label" htmlFor="rdr-measure">
              عرض عمود القراءة
              <span className="rdr-panel__value">{prefs.measure}px</span>
            </label>
            <input
              id="rdr-measure"
              className="rdr-range"
              type="range"
              min={520}
              max={900}
              step={10}
              value={prefs.measure}
              onChange={(event) => library.setPrefs({ measure: Number(event.target.value) })}
            />
          </div>

          <div className="rdr-panel__row">
            <label className="rdr-panel__label" htmlFor="rdr-leading">
              تباعد الأسطر
              <span className="rdr-panel__value">{prefs.leading.toFixed(2)}</span>
            </label>
            <input
              id="rdr-leading"
              className="rdr-range"
              type="range"
              min={1.4}
              max={2.2}
              step={0.05}
              value={prefs.leading}
              onChange={(event) => library.setPrefs({ leading: Number(event.target.value) })}
            />
          </div>

          <div className="rdr-panel__row">
            <span className="rdr-panel__label">المظهر</span>
            <div className="rdr-panel__themes">
              <button
                type="button"
                className="rdr-theme"
                data-on={prefs.theme === 'paper' ? '1' : undefined}
                onClick={() => library.setPrefs({ theme: 'paper' })}
              >
                <span className="rdr-theme__swatch rdr-theme__swatch--paper" aria-hidden="true" />
                ورقي
              </button>
              <button
                type="button"
                className="rdr-theme"
                data-on={prefs.theme === 'night' ? '1' : undefined}
                onClick={() => library.setPrefs({ theme: 'night' })}
              >
                <span className="rdr-theme__swatch rdr-theme__swatch--night" aria-hidden="true" />
                ليلي
              </button>
            </div>
          </div>

          <p className="rdr-panel__hint">
            تُحفظ الإعدادات وموضع القراءة على جهازك، ويُستعادان عند العودة إلى المقال.
          </p>
        </div>
      ) : null}

      <div className="rdr-toast" data-show={toast ? '1' : undefined} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}
