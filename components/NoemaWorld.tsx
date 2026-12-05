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

function Hero({ item }: { item: FeedItem }) {
  return (
    <section className="noe-lede" data-reveal>
      <Link className="noe-lede__figure" href={readHref('noema', item.url)} aria-label={item.title}>
        {item.image ? (
          <img
            src={imageAt(item.image, 1600)}
            srcSet={imageSrcSet(item.image, [640, 960, 1280, 1600])}
            sizes="(max-width: 960px) 100vw, 58vw"
            alt={item.imageAlt ?? ''}
            loading="eager"
            fetchPriority="high"
            decoding="async"
          />
        ) : (
          <div className="noe-lede__fallback" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        )}
        <span className="noe-lede__plate">
          <span>طبقة ظاهرة</span>
          <span>NOEMA · 01</span>
        </span>
      </Link>

      <div className="noe-lede__copy">
        <div className="noe-lede__eyebrow">
          <span>{item.section ?? 'Noema'}</span>
          <span>مقال افتتاحي</span>
        </div>
        <h2 className="noe-lede__title" dir="ltr">
          {item.title}
        </h2>
        {item.excerpt ? (
          <p className="noe-lede__dek" dir="ltr">
            {item.excerpt}
          </p>
        ) : null}
        <MetaLine item={item} className="noe-lede__meta" />
        <span className="noe-cta">
          اقرأ من المصدر
          <span className="noe-cta__line" aria-hidden="true" />
        </span>
      </div>
    </section>
  );
}

function Stratum({ item, index }: { item: FeedItem; index: number }) {
  return (
    <Link className="noe-stratum" href={readHref('noema', item.url)}>
      <span className="noe-stratum__index">{String(index).padStart(2, '0')}</span>
      <div className="noe-stratum__body">
        <span className="noe-stratum__eyebrow">{item.section ?? 'Noema'}</span>
        <h3 className="noe-stratum__title" dir="ltr">
          {item.title}
        </h3>
        {item.excerpt ? (
          <p className="noe-stratum__dek" dir="ltr">
            {item.excerpt}
          </p>
        ) : null}
      </div>
      <div className="noe-stratum__meta">
        <MetaLine item={item} className="meta-line" />
        <span className="noe-stratum__arrow" aria-hidden="true">
          <Icon name="forward" size={13} />
        </span>
      </div>
    </Link>
  );
}

function Card({ item }: { item: FeedItem }) {
  return (
    <Link className="noe-card" href={readHref('noema', item.url)}>
      {item.image ? (
        <div className="noe-card__media">
          <img
            src={imageAt(item.image, 720)}
            srcSet={imageSrcSet(item.image, [320, 480, 720])}
            sizes="(max-width: 720px) 100vw, 30vw"
            alt=""
            loading="lazy"
            decoding="async"
          />
        </div>
      ) : null}
      <span className="noe-card__eyebrow">{item.section ?? 'Noema'}</span>
      <h3 className="noe-card__title" dir="ltr">
        {item.title}
      </h3>
      <MetaLine item={item} className="noe-card__meta" />
    </Link>
  );
}

function NoemaState({
  error,
  busy,
  onRetry,
}: {
  error: boolean;
  busy: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="noe-state container">
      <div className="noe-state__mark" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <h1 className="noe-state__title">
        {error ? 'تعذّر الوصول إلى Noema' : 'نُقلّب تراب عالم ثالث…'}
      </h1>
      <p className="noe-state__text">
        {error
          ? 'لم تستجب خلاصة noemamag.com في هذه اللحظة. يمكنك إعادة المحاولة، أو متابعة القراءة من مكتبتك المحفوظة.'
          : 'يُجلب أحدث ما نُشر على noemamag.com. قد تستغرق اللحظة الأولى قرابة ثانية.'}
      </p>
      <div className="noe-state__actions">
        <button type="button" className="noe-btn" onClick={onRetry} disabled={busy}>
          <Icon name="refresh" size={13} />
          {busy ? 'يُحاول…' : 'إعادة المحاولة'}
        </button>
        <a className="noe-btn" href="https://www.noemamag.com" target="_blank" rel="noreferrer">
          فتح noemamag.com
        </a>
        <Link className="noe-btn" href="/library">
          المكتبة
        </Link>
      </div>
    </div>
  );
}

export function NoemaWorld({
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
  const { snapshot, busy, error, refresh } = useWorldFeed('noema', initial);
  const items = snapshot?.items ?? [];
  useReveal(items.length);
  useScrollMemory('/noema', items.length > 0);

  const lead = items.find((item) => item.kind !== 'video') ?? items[0] ?? null;
  const remaining = lead ? items.filter((item) => item.id !== lead.id) : items;
  const strata = remaining.slice(0, 5);
  const cards = remaining.slice(5, 8);
  const more = remaining.slice(8, 16);

  return (
    <div className="noe">
      <div className="noe__contours" aria-hidden="true" />
      <WorldNav source="noema" />

      <div className="noe__page">
        {!snapshot ? (
          <>
            <div className="container" style={{ height: 96 }} />
            <NoemaState error={error} busy={busy} onRetry={refresh} />
          </>
        ) : (
          <div className="container">
            <header className="noe-mast">
              <div className="noe-mast__left">
                <span className="noe-mast__kicker">NOEMA · عالم التراب</span>
                <h1 className="noe-mast__title">أحدث ما نُشر في Noema</h1>
                <p className="noe-mast__dek">
                  فكرٌ يقرأ التقنية والمناخ والفلسفة من الأرض، لا من فوقها.
                </p>
              </div>
              <div className="noe-mast__note">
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
                <span className="noe-mast__dot" aria-hidden="true" />
                <button
                  type="button"
                  className="noe-refresh"
                  data-busy={busy ? '1' : undefined}
                  onClick={refresh}
                >
                  <Icon name="refresh" size={13} />
                  {busy ? 'يُحدّث…' : 'تحديث الخلاصة'}
                </button>
                {snapshot.stale ? <span className="world-stale">نسخة محفوظة</span> : null}
              </div>
            </header>

            {lead ? <Hero item={lead} /> : null}

            {strata.length ? (
              <section className="noe-strata" data-reveal>
                <div className="noe-strata__head">
                  <span className="noe-strata__kicker">STRATA</span>
                  <h2 className="noe-strata__title">طبقات</h2>
                  <span className="noe-strata__rule" aria-hidden="true" />
                  <p className="noe-strata__note">
                    أحدث مواد Noema مرتّبة كما تظهر، بلا تصنيفات لم ينشرها المصدر.
                  </p>
                </div>
                <div className="noe-strata__list">
                  {strata.map((item, index) => (
                    <Stratum key={item.id} item={item} index={index + 2} />
                  ))}
                </div>
              </section>
            ) : null}

            {cards.length ? (
              <section className="noe-cards" data-reveal aria-label="مواد مختارة">
                {cards.map((item) => (
                  <Card key={item.id} item={item} />
                ))}
              </section>
            ) : null}

            <section className="noe-statement" data-reveal>
              <span className="noe-statement__word" aria-hidden="true">
                التراب
              </span>
              <div className="noe-statement__body">
                <span className="noe-statement__kicker">EARTH · عالم ثالث</span>
                <p className="noe-statement__line">{SOURCES.noema.tagline}</p>
                <span className="noe-statement__sign">NOEMA</span>
              </div>
            </section>

            {more.length ? (
              <section className="noe-more" data-reveal>
                <div className="noe-more__head">
                  <span className="noe-more__kicker">DEEPER</span>
                  <h2 className="noe-more__title">من الطبقات الأعمق</h2>
                  <span className="noe-more__count">{String(more.length).padStart(2, '0')}</span>
                </div>
                <div className="noe-more__rows">
                  {more.map((item, index) => (
                    <Link className="noe-more__row" href={readHref('noema', item.url)} key={item.id}>
                      <span className="noe-more__index">{String(index + 1).padStart(2, '0')}</span>
                      <h3 className="noe-more__name" dir="ltr">
                        {item.title}
                      </h3>
                      <span className="noe-more__meta">
                        {item.author ? <span>{item.author}</span> : null}
                        {item.publishedAt ? <span>{arabicDate(item.publishedAt)}</span> : null}
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}

          </div>
        )}

        {archiveEnabled ? (
          <WorldArchive source="noema" initial={archive} total={archiveTotal} enabled />
        ) : null}

        <div className="container">
          <footer className="noe-foot">
            <p className="noe-foot__note">
              كل ما تقرأه هنا منشور على noemamag.com ومملوك لتحريره. نعرض النص الكامل عندما
              يكون متاحاً للعامة، ونُبقي رابط المصدر الأصلي ظاهراً دائماً.
            </p>
            <a
              className="noe-foot__link"
              href="https://www.noemamag.com"
              target="_blank"
              rel="noreferrer"
            >
              noemamag.com
              <Icon name="external" size={12} />
            </a>
          </footer>
        </div>
      </div>
    </div>
  );
}
