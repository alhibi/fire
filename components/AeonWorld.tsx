'use client';

import Link from 'next/link';
import { arabicDate } from '@/lib/format';
import { imageAt, imageSrcSet, readHref } from '@/lib/sources';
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
    <section className="aeo-hero" data-reveal>
      <div className="aeo-hero__copy">
        <div className="aeo-hero__kicker">
          {item.section ?? 'Aeon'} · افتتاحية
        </div>
        <h2 className="aeo-hero__title" dir="ltr">
          {item.title}
        </h2>
        {item.excerpt ? (
          <p className="aeo-hero__dek" dir="ltr">
            {item.excerpt}
          </p>
        ) : null}
        <MetaLine item={item} className="aeo-hero__meta" />
        <Link className="aeo-cta" href={readHref('aeon', item.url)}>
          اقرأ المقال
          <span className="arrow" aria-hidden="true" />
        </Link>
      </div>

      <figure className="aeo-hero__figure">
        <Link href={readHref('aeon', item.url)} aria-label={item.title}>
          <div className="aeo-hero__frame">
            {item.image ? (
              <img
                src={imageAt(item.image, 1600)}
                srcSet={imageSrcSet(item.image, [720, 1080, 1440, 1600])}
                sizes="(max-width: 960px) 100vw, 49vw"
                alt={item.imageAlt ?? ''}
                loading="eager"
                fetchPriority="high"
                decoding="async"
              />
            ) : null}
          </div>
        </Link>
        <figcaption className="aeo-hero__caption">
          <span dir="ltr">{item.imageAlt ?? item.title}</span>
          <span>{item.section ?? 'Aeon'}</span>
        </figcaption>
      </figure>
    </section>
  );
}

function IndexRow({ item, index }: { item: FeedItem; index: number }) {
  return (
    <Link className="aeo-row" href={readHref('aeon', item.url)}>
      <span className="aeo-row__num">{String(index).padStart(2, '0')}</span>
      <div className="aeo-row__body">
        <h3 className="aeo-row__title" dir="ltr">
          {item.title}
        </h3>
        <MetaLine item={item} className="aeo-row__meta" />
      </div>
      <span className="aeo-row__arrow" aria-hidden="true">
        <Icon name="forward" size={14} />
      </span>
    </Link>
  );
}

function Plate({ item }: { item: FeedItem }) {
  return (
    <section className="aeo-plate" data-reveal>
      <div className="aeo-plate__frame">
        <Link href={readHref('aeon', item.url)} aria-label={item.title}>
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
        </Link>
        <div className="aeo-plate__cap">
          <strong dir="ltr">{item.title}</strong>
          <span>
            {item.section ?? 'Aeon'} · {item.publishedAt ? arabicDate(item.publishedAt) : ''}
          </span>
        </div>
      </div>
    </section>
  );
}

function Card({ item }: { item: FeedItem }) {
  return (
    <Link className="aeo-card" href={readHref('aeon', item.url)}>
      <span className="aeo-card__eyebrow">{item.section ?? 'Aeon'}</span>
      <h3 className="aeo-card__title" dir="ltr">
        {item.title}
      </h3>
      {item.excerpt ? (
        <p className="aeo-card__excerpt" dir="ltr">
          {item.excerpt}
        </p>
      ) : null}
      <MetaLine item={item} className="aeo-card__meta" />
    </Link>
  );
}

function AeonState({
  error,
  busy,
  onRetry,
}: {
  error: boolean;
  busy: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="aeo-state container">
      <div className="aeo-state__mark" aria-hidden="true">
        <span />
      </div>
      <h1 className="aeo-state__title">
        {error ? 'تعذّر الوصول إلى Aeon' : 'نُرتّب عالم الصقيع…'}
      </h1>
      <p className="aeo-state__text">
        {error
          ? 'لم تستجب خلاصة aeon.co في هذه اللحظة. يمكنك إعادة المحاولة، أو متابعة القراءة من مكتبتك المحفوظة.'
          : 'يُجلب أحدث ما نُشر على aeon.co. قد تستغرق اللحظة الأولى قرابة ثانية.'}
      </p>
      <div className="aeo-state__actions">
        <button type="button" className="aeo-btn" onClick={onRetry} disabled={busy}>
          <Icon name="refresh" size={13} />
          {busy ? 'يُحاول…' : 'إعادة المحاولة'}
        </button>
        <a className="aeo-btn" href="https://aeon.co" target="_blank" rel="noreferrer">
          فتح aeon.co
        </a>
        <Link className="aeo-btn" href="/library">
          المكتبة
        </Link>
      </div>
    </div>
  );
}

export function AeonWorld({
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
  const { snapshot, busy, error, refresh } = useWorldFeed('aeon', initial);
  const items = snapshot?.items ?? [];
  useReveal(items.length);
  useScrollMemory('/aeon', items.length > 0);

  const lead = items.find((item) => item.kind !== 'video') ?? items[0] ?? null;
  const remaining = lead ? items.filter((item) => item.id !== lead.id) : items;
  const index = remaining.slice(0, 8);
  const plate = remaining[8] ?? null;
  const cards = remaining.slice(9, 12);
  const rest = remaining.slice(12, 19);

  return (
    <div className="aeo">
      <div className="aeo__lines" aria-hidden="true" />
      <WorldNav source="aeon" />

      <div className="aeo__page">
        {!snapshot ? (
          <>
            <div className="container" style={{ height: 96 }} />
            <AeonState error={error} busy={busy} onRetry={refresh} />
          </>
        ) : (
          <div className="container">
            <header className="aeo-mast">
              <div>
                <span className="aeo-mast__kicker">AEON · عالم الصقيع</span>
                <h1 className="aeo-mast__title">أحدث ما نُشر في Aeon</h1>
              </div>
              <div className="aeo-mast__note">
                <strong>{arabicDate(new Date(snapshot.fetchedAt).toISOString())}</strong>
                <span>
                  {archiveTotal || items.length}{' '}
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
                <button
                  type="button"
                  className="aeo-refresh"
                  data-busy={busy ? '1' : undefined}
                  onClick={refresh}
                >
                  <Icon name="refresh" size={12} />
                  {busy ? 'يُحدّث…' : 'تحديث الخلاصة'}
                </button>
                {snapshot.stale ? <span className="world-stale">نسخة محفوظة</span> : null}
              </div>
            </header>

            {lead ? <Hero item={lead} /> : null}

            {index.length ? (
              <section className="aeo-index" data-reveal>
                <div className="aeo-index__head">
                  <span className="aeo-index__kicker">INDEX</span>
                  <h2 className="aeo-index__title">الفهرس</h2>
                  <span className="aeo-index__count">
                    {String(index.length).padStart(2, '0')}
                  </span>
                  <p className="aeo-index__note">
                    أحدث مواد Aeon مرتّبة بحسب تاريخ النشر، دون تصنيفات لم ينشرها المصدر.
                  </p>
                </div>
                <div className="aeo-index__rows">
                  {index.map((item, position) => (
                    <IndexRow key={item.id} item={item} index={position + 2} />
                  ))}
                </div>
              </section>
            ) : null}

            {plate ? <Plate item={plate} /> : null}

            {cards.length ? (
              <section className="aeo-cards" data-reveal>
                {cards.map((item) => (
                  <Card key={item.id} item={item} />
                ))}
              </section>
            ) : null}

            {rest.length ? (
              <section className="aeo-index" data-reveal>
                <div className="aeo-index__head">
                  <span className="aeo-index__kicker">ARCHIVE</span>
                  <h2 className="aeo-index__title">من العدد نفسه</h2>
                  <p className="aeo-index__note">مواد أخرى ظهرت في الخلاصة نفسها.</p>
                </div>
                <div className="aeo-index__rows">
                  {rest.map((item, position) => (
                    <IndexRow key={item.id} item={item} index={position + 1} />
                  ))}
                </div>
              </section>
            ) : null}

          </div>
        )}

        {archiveEnabled ? (
          <WorldArchive source="aeon" initial={archive} total={archiveTotal} enabled />
        ) : null}

        <div className="container">
          <footer className="aeo-foot">
            <p className="aeo-foot__note">
              كل ما تقرأه هنا منشور على aeon.co ومملوك لتحريره. نعرض النص الكامل عندما يكون
              متاحاً للعامة، ونُبقي رابط المصدر الأصلي ظاهراً دائماً.
            </p>
            <a className="aeo-foot__link" href="https://aeon.co" target="_blank" rel="noreferrer">
              aeon.co
              <Icon name="external" size={12} />
            </a>
          </footer>
        </div>
      </div>
    </div>
  );
}

