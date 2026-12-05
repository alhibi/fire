'use client';

import Link from 'next/link';
import { arabicDate } from '@/lib/format';
import { SOURCES, imageAt, imageSrcSet, readHref } from '@/lib/sources';
import type { FeedItem, FeedSnapshot } from '@/lib/types';
import { useReveal } from '@/lib/useReveal';
import { useScrollMemory } from '@/lib/scroll';
import { useWorldFeed } from '@/lib/useWorldFeed';
import { Icon } from './Icons';
import { MetaLine } from './MetaLine';
import { WorldNav } from './Nav';
import { WorldArchive } from './WorldArchive';

function Lede({ item }: { item: FeedItem }) {
  return (
    <section className="psy-lede" data-reveal>
      <Link className="psy-lede__grid" href={readHref('psyche', item.url)}>
        <figure className="psy-lede__figure">
          {item.image ? (
            <img
              src={imageAt(item.image, 1600)}
              srcSet={imageSrcSet(item.image, [640, 960, 1280, 1600])}
              sizes="(max-width: 960px) 100vw, 54vw"
              alt={item.imageAlt ?? ''}
              loading="eager"
              fetchPriority="high"
              decoding="async"
            />
          ) : (
            <div style={{ height: '100%', background: 'linear-gradient(160deg,#3a1a0f,#1a0e09)' }} />
          )}
        </figure>

        <div className="psy-lede__copy">
          <div className="psy-lede__eyebrow">
            <span>{item.section ?? 'Psyche'}</span>
            <span>مقال افتتاحي</span>
          </div>
          <h2 className="psy-lede__title" dir="ltr">
            {item.title}
          </h2>
          {item.excerpt ? (
            <p className="psy-lede__dek" dir="ltr">
              {item.excerpt}
            </p>
          ) : null}
          <MetaLine item={item} className="psy-lede__meta" />
          <span className="psy-cta">
            اقرأ المقال
            <span className="bar" aria-hidden="true" />
          </span>
        </div>
      </Link>
    </section>
  );
}

function Feature({ item }: { item: FeedItem }) {
  return (
    <Link className="psy-feature" href={readHref('psyche', item.url)} data-reveal>
      <div className="psy-feature__media">
        {item.image ? (
          <img
            src={imageAt(item.image, 1200)}
            srcSet={imageSrcSet(item.image, [480, 720, 960, 1200])}
            sizes="(max-width: 960px) 100vw, 45vw"
            alt={item.imageAlt ?? ''}
            loading="lazy"
            decoding="async"
          />
        ) : null}
      </div>
      <span className="psy-feature__eyebrow">{item.section ?? 'Psyche'}</span>
      <h3 className="psy-feature__title" dir="ltr">
        {item.title}
      </h3>
      {item.excerpt ? (
        <p className="psy-feature__dek" dir="ltr">
          {item.excerpt}
        </p>
      ) : null}
      <MetaLine item={item} className="psy-row__meta" />
      <span className="psy-cta">
        اقرأ المقال
        <span className="bar" aria-hidden="true" />
      </span>
    </Link>
  );
}

function StackItem({ item, index }: { item: FeedItem; index: number }) {
  return (
    <Link className="psy-stack__item" href={readHref('psyche', item.url)}>
      <span className="psy-stack__index">{String(index).padStart(2, '0')}</span>
      <div>
        <h3 className="psy-stack__title" dir="ltr">
          {item.title}
        </h3>
        <div className="psy-stack__meta">
          {item.author ? <span>{item.author}</span> : null}
          {item.author && item.publishedAt ? <span className="sep" aria-hidden="true" /> : null}
          {item.publishedAt ? <span>{arabicDate(item.publishedAt)}</span> : null}
        </div>
      </div>
    </Link>
  );
}

function Row({ item, index }: { item: FeedItem; index: number }) {
  return (
    <Link className="psy-row" href={readHref('psyche', item.url)}>
      <span className="psy-row__index">{String(index).padStart(2, '0')}</span>
      <div className="psy-row__body">
        <span className="psy-row__eyebrow">{item.section ?? 'Psyche'}</span>
        <h3 className="psy-row__title" dir="ltr">
          {item.title}
        </h3>
        {item.excerpt ? (
          <p className="psy-row__excerpt" dir="ltr">
            {item.excerpt}
          </p>
        ) : null}
        <MetaLine item={item} className="psy-row__meta" />
      </div>
      {item.image ? (
        <img
          className="psy-row__thumb"
          src={imageAt(item.image, 480)}
          srcSet={imageSrcSet(item.image, [160, 240, 480])}
          sizes="(max-width: 960px) 96px, 118px"
          alt=""
          loading="lazy"
          decoding="async"
        />
      ) : null}
    </Link>
  );
}

function Plate({ item }: { item: FeedItem }) {
  return (
    <section className="psy-section" data-reveal>
      <Link className="psy-plate" href={readHref('psyche', item.url)}>
        {item.image ? (
          <img
            src={imageAt(item.image, 1600)}
            srcSet={imageSrcSet(item.image, [800, 1200, 1600])}
            sizes="100vw"
            alt={item.imageAlt ?? ''}
            loading="lazy"
            decoding="async"
          />
        ) : null}
        <div className="psy-plate__body">
          <span className="psy-plate__eyebrow">{item.section ?? 'Psyche'}</span>
          <h2 className="psy-plate__title" dir="ltr">
            {item.title}
          </h2>
          <div className="psy-plate__meta">
            {item.author ? <span>{item.author}</span> : null}
            {item.author && item.publishedAt ? <span className="sep" aria-hidden="true" /> : null}
            {item.publishedAt ? <span>{arabicDate(item.publishedAt)}</span> : null}
            <span className="sep" aria-hidden="true" />
            <span>من psyche.co</span>
          </div>
        </div>
      </Link>
    </section>
  );
}

function PsyState({
  error,
  busy,
  onRetry,
}: {
  error: boolean;
  busy: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="psy-state container">
      <div className="psy-state__mark" aria-hidden="true">
        <span />
      </div>
      <h1 className="psy-state__title">
        {error ? 'تعذّر الوصول إلى Psyche' : 'نُشعل عالم اللهب…'}
      </h1>
      <p className="psy-state__text">
        {error
          ? 'لم تستجب خلاصة psyche.co في هذه اللحظة. يمكنك إعادة المحاولة، أو متابعة القراءة من مكتبتك المحفوظة.'
          : 'يُجلب أحدث ما نُشر على psyche.co. قد تستغرق اللحظة الأولى قرابة ثانية.'}
      </p>
      <div className="psy-state__actions">
        <button type="button" className="psy-btn" onClick={onRetry} disabled={busy}>
          <Icon name="refresh" size={13} />
          {busy ? 'يُحاول…' : 'إعادة المحاولة'}
        </button>
        <a className="psy-btn" href="https://psyche.co" target="_blank" rel="noreferrer">
          فتح psyche.co
        </a>
        <Link className="psy-btn" href="/library">
          المكتبة
        </Link>
      </div>
    </div>
  );
}

export function PsycheWorld({
  initial,
  archive,
  archiveTotal,
  archiveEnabled,
}: {
  initial: FeedSnapshot | null;
  archive: FeedItem[];
  archiveTotal: number;
  archiveEnabled: boolean;
}) {
  const { snapshot, busy, error, refresh } = useWorldFeed('psyche', initial);
  const items = snapshot?.items ?? [];
  useReveal(items.length);
  useScrollMemory('/psyche', items.length > 0);

  const lead = items.find((item) => item.kind !== 'video') ?? items[0] ?? null;
  const rest = lead ? items.filter((item) => item.id !== lead.id) : items;
  const featured = rest[0] ?? null;
  const stack = rest.slice(1, 3);
  const rows = rest.slice(3, 9);
  const plate = rest[9] ?? null;
  const more = rest.slice(10, 18);

  return (
    <div className="psy">
      <div className="psy__grain" aria-hidden="true" />
      <WorldNav source="psyche" />

      <div className="psy__page">
        {!snapshot ? (
          <>
            <div className="container">
              <div style={{ height: 96 }} />
            </div>
            <PsyState error={error} busy={busy} onRetry={refresh} />
          </>
        ) : (
          <div className="container">
            <header className="psy-mast">
              <div className="psy-mast__left">
                <span className="psy-mast__kicker">PSYCHE · عالم اللهب</span>
                <h1 className="psy-mast__title">أحدث ما نُشر في Psyche</h1>
              </div>
              <div className="psy-mast__note">
                <span>
                  <strong>{archiveTotal || items.length}</strong>{' '}
                  {archiveTotal
                    ? 'مادة في الفهرس الكامل'
                    : archiveEnabled
                      ? 'مادة في الفهرس حتى الآن'
                      : 'مادة في هذه الجلسة'}
                </span>
                {archiveEnabled ? (
                  <a className="arc-jump" href="#archive">
                    الفهرس الكامل
                  </a>
                ) : null}
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  className="psy-refresh"
                  data-busy={busy ? '1' : undefined}
                  onClick={refresh}
                >
                  <Icon name="refresh" size={13} />
                  {busy ? 'يُحدّث…' : 'تحديث الخلاصة'}
                </button>
                {snapshot.stale ? <span className="world-stale">نسخة محفوظة</span> : null}
              </div>
            </header>

            {lead ? <Lede item={lead} /> : null}

            {featured || stack.length ? (
              <section className="psy-section" data-reveal>
                <div className="psy-section__head">
                  <span className="psy-section__index">01</span>
                  <h2 className="psy-section__title">مقالات مختارة</h2>
                  <span className="psy-section__line" aria-hidden="true" />
                  <span className="psy-section__aside">من أحدث الأعداد</span>
                </div>
                <div className="psy-pair">
                  {featured ? <Feature item={featured} /> : null}
                  <div className="psy-stack">
                    {stack.map((item, index) => (
                      <StackItem key={item.id} item={item} index={index + 2} />
                    ))}
                  </div>
                </div>
              </section>
            ) : null}

            {rows.length ? (
              <section className="psy-section" data-reveal>
                <div className="psy-section__head">
                  <span className="psy-section__index">02</span>
                  <h2 className="psy-section__title">الأحدث</h2>
                  <span className="psy-section__line" aria-hidden="true" />
                  <span className="psy-section__aside">مرتّبة بحسب تاريخ النشر</span>
                </div>
                <div className="psy-rows">
                  {rows.map((item, index) => (
                    <Row key={item.id} item={item} index={index + 1} />
                  ))}
                </div>
              </section>
            ) : null}

            {plate ? <Plate item={plate} /> : null}

            <div className="psy-statement" data-reveal>
              <span className="psy-statement__word">عالم اللهب</span>
              <p className="psy-statement__line">{SOURCES.psyche.tagline}</p>
            </div>

            {more.length ? (
              <section className="psy-section" data-reveal>
                <div className="psy-section__head">
                  <span className="psy-section__index">03</span>
                  <h2 className="psy-section__title">المزيد من Psyche</h2>
                  <span className="psy-section__line" aria-hidden="true" />
                </div>
                <div className="psy-rows">
                  {more.map((item, index) => (
                    <Row key={item.id} item={item} index={index + 1} />
                  ))}
                </div>
              </section>
            ) : null}

          </div>
        )}

        {archiveEnabled ? (
          <WorldArchive source="psyche" initial={archive} total={archiveTotal} enabled />
        ) : null}

        <div className="container">
          <footer className="psy-foot">
            <p className="psy-foot__note">
              كل ما تقرأه هنا منشور على psyche.co ومملوك لتحريره. نعرض النص الكامل عندما
              يكون متاحاً للعامة، ونُبقي رابط المصدر الأصلي ظاهراً دائماً.
            </p>
            <a
              className="psy-foot__link"
              href="https://psyche.co"
              target="_blank"
              rel="noreferrer"
            >
              psyche.co
              <Icon name="external" size={13} />
            </a>
          </footer>
        </div>
      </div>
    </div>
  );
}
