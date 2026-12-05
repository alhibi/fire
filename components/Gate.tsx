'use client';

import { useState, type MouseEvent } from 'react';
import { SOURCES, imageAt, imageSrcSet } from '@/lib/sources';
import type { FeedItem, SourceId } from '@/lib/types';
import { useWorldTransition } from './WorldTransition';

function Latest({ item }: { item: FeedItem | null }) {
  return (
    <div className="gate__latest">
      {item?.image ? (
        <div className="gate__latest-media">
          <img
            src={imageAt(item.image, 480)}
            srcSet={imageSrcSet(item.image, [160, 240, 480])}
            sizes="96px"
            alt=""
            loading="lazy"
            decoding="async"
          />
        </div>
      ) : null}
      <div className="gate__latest-body">
        <div className="gate__latest-label">أحدث ما نُشر</div>
        {item ? (
          <div className="gate__latest-title" dir="ltr">
            {item.title}
          </div>
        ) : (
          <div className="gate__latest-title">يُجلب أحدث مقال من المصدر عند الدخول.</div>
        )}
      </div>
    </div>
  );
}

export function Gate({
  psyche,
  aeon,
  noema,
}: {
  psyche: FeedItem | null;
  aeon: FeedItem | null;
  noema: FeedItem | null;
}) {
  const [hover, setHover] = useState<SourceId | null>(null);
  const cross = useWorldTransition();

  const enter = (source: SourceId) => (event: MouseEvent<HTMLAnchorElement>) => {
    // Middle-click, Cmd/Ctrl-click and "open in new tab" belong to the
    // browser. Intercepting them made the gate the one place a reader could
    // not open a world in a second tab.
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    cross(source, `/${source}`);
  };

  return (
    <main className="gate" data-hover={hover ?? undefined} onMouseLeave={() => setHover(null)}>
      <h1 className="visually-hidden">
        FIRE, FROST &amp; EARTH — قارئ تحريري لثلاثة عوالم: Psyche عالم اللهب، Aeon عالم
        الصقيع، وNoema عالم التراب
      </h1>
      <a
        className="gate__side gate__side--psyche"
        href="/psyche"
        onClick={enter('psyche')}
        onMouseEnter={() => setHover('psyche')}
        onFocus={() => setHover('psyche')}
        aria-label="ادخل Psyche — عالم اللهب"
      >
        <div className="gate__aura" aria-hidden="true" />
        <div className="gate__grain" aria-hidden="true" />
        <div className="gate__ghost" aria-hidden="true">
          PSYCHE
        </div>

        <div className="gate__inner">
          <div className="gate__top">
            <span className="gate__index">01</span>
            <span className="gate__top-divider" aria-hidden="true" />
            <span>PSYCHE.CO</span>
            <span className="gate__top-meta">{SOURCES.psyche.tagline}</span>
          </div>

          <div className="gate__headline-block">
            <span className="gate__kicker">عالم اللهب</span>
            <h2 className="gate__headline">ما يعتمل في الداخل</h2>
            <p className="gate__line">{SOURCES.psyche.blurb}</p>
          </div>

          <div className="gate__foot">
            <Latest item={psyche} />
            <span className="gate__enter">
              ادخل Psyche
              <span className="gate__arrow" aria-hidden="true" />
            </span>
          </div>
        </div>
      </a>

      <a
        className="gate__side gate__side--aeon"
        href="/aeon"
        onClick={enter('aeon')}
        onMouseEnter={() => setHover('aeon')}
        onFocus={() => setHover('aeon')}
        aria-label="ادخل Aeon — عالم الصقيع"
      >
        <div className="gate__planes" aria-hidden="true" />

        <div className="gate__inner">
          <div className="gate__top">
            <span className="gate__index">02</span>
            <span className="gate__top-divider" aria-hidden="true" />
            <span>AEON.CO</span>
            <span className="gate__top-meta">{SOURCES.aeon.tagline}</span>
          </div>

          <div className="gate__headline-block">
            <span className="gate__kicker">عالم الصقيع</span>
            <h2 className="gate__headline">ما يتّسع أمام الفكر</h2>
            <p className="gate__line">{SOURCES.aeon.blurb}</p>
          </div>

          <div className="gate__foot">
            <Latest item={aeon} />
            <span className="gate__enter">
              ادخل Aeon
              <span className="gate__arrow" aria-hidden="true" />
            </span>
          </div>
        </div>
      </a>

      <a
        className="gate__side gate__side--noema"
        href="/noema"
        onClick={enter('noema')}
        onMouseEnter={() => setHover('noema')}
        onFocus={() => setHover('noema')}
        aria-label="ادخل Noema — عالم التراب"
      >
        <div className="gate__terrain" aria-hidden="true" />
        <div className="gate__grain gate__grain--earth" aria-hidden="true" />
        <div className="gate__ghost gate__ghost--noema" aria-hidden="true">
          NOEMA
        </div>

        <div className="gate__inner">
          <div className="gate__top">
            <span className="gate__index">03</span>
            <span className="gate__top-divider" aria-hidden="true" />
            <span>NOEMAMAG.COM</span>
            <span className="gate__top-meta">{SOURCES.noema.tagline}</span>
          </div>

          <div className="gate__headline-block">
            <span className="gate__kicker">عالم التراب</span>
            <h2 className="gate__headline">ما تنبت به الأرض من فكر</h2>
            <p className="gate__line">{SOURCES.noema.blurb}</p>
          </div>

          <div className="gate__foot">
            <Latest item={noema} />
            <span className="gate__enter">
              ادخل Noema
              <span className="gate__arrow" aria-hidden="true" />
            </span>
          </div>
        </div>
      </a>

      <div className="gate__seam gate__seam--one" aria-hidden="true" />
      <div className="gate__seam gate__seam--two" aria-hidden="true" />

      <div className="gate__brand">
        <span className="warm">FIRE</span>
        <span className="amp">,</span>
        <span className="cold">FROST</span>
        <span className="amp">&amp;</span>
        <span className="earth">EARTH</span>
        <span className="gate__brand-sep" aria-hidden="true" />
        <span className="gate__brand-ar">قارئ تحريري لثلاثة عوالم</span>
      </div>
    </main>
  );
}
