'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { arabicDate, minutesShort, relativeArabic } from '@/lib/format';
import { SOURCES, imageAt, imageSrcSet, readHref } from '@/lib/sources';
import {
  historyItems,
  library,
  queuedItems,
  savedItems,
  useLibrary,
  type LibraryEntry,
} from '@/lib/store';
import { Icon } from './Icons';
import { ShelfHead } from './ShelfHead';

type Tab = 'saved' | 'queue' | 'history';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'saved', label: 'المحفوظات' },
  { id: 'queue', label: 'قائمة القراءة' },
  { id: 'history', label: 'سجل القراءة' },
];

function ItemRow({
  entry,
  tab,
  onRemove,
}: {
  entry: LibraryEntry;
  tab: Tab;
  onRemove: (entry: LibraryEntry, tab: Tab) => void;
}) {
  const progress = entry.progress ?? 0;
  return (
    <div className="shelf-item">
      {entry.image ? (
        <img
          className="shelf-item__thumb"
          src={imageAt(entry.image, 320)}
          srcSet={imageSrcSet(entry.image, [160, 320])}
          sizes="(max-width: 720px) 74px, 104px"
          alt=""
          loading="lazy"
          decoding="async"
        />
      ) : (
        <div className="shelf-item__thumb shelf-item__thumb--empty">
          {SOURCES[entry.source].name}
        </div>
      )}

      <div className="shelf-item__body">
        <div className="shelf-item__top">
          <span className={`shelf-chip shelf-chip--${entry.source}`}>
            {SOURCES[entry.source].name}
          </span>
          {entry.section ? <span className="shelf-item__meta">{entry.section}</span> : null}
        </div>
        <Link className="shelf-item__title" href={readHref(entry.source, entry.url)} dir="ltr">
          {entry.title}
        </Link>
        <div className="shelf-item__meta">
          {entry.author ? <span>{entry.author}</span> : null}
          {entry.author && entry.publishedAt ? <span className="sep" aria-hidden="true" /> : null}
          {entry.publishedAt ? <span>{arabicDate(entry.publishedAt)}</span> : null}
          {entry.minutes ? (
            <>
              <span className="sep" aria-hidden="true" />
              <span>{minutesShort(entry.minutes)}</span>
            </>
          ) : null}
          {tab === 'history' ? (
            <>
              <span className="sep" aria-hidden="true" />
              <span>آخر قراءة {relativeArabic(new Date(entry.readAt ?? Date.now()).toISOString())}</span>
            </>
          ) : null}
        </div>
        {tab === 'history' && progress > 0.01 ? (
          <>
            <div className="shelf-progress" aria-hidden="true">
              <span style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <div className="shelf-item__meta">{Math.round(progress * 100)}% من المقال</div>
          </>
        ) : null}
      </div>

      <div className="shelf-item__actions">
        <button
          type="button"
          className="shelf-icon"
          onClick={() => onRemove(entry, tab)}
          aria-label={
            tab === 'history'
              ? entry.savedAt || entry.queuedAt
                ? `إزالة ${entry.title} من سجل القراءة`
                : `حذف ${entry.title} من سجل القراءة`
              : `إزالة ${entry.title} من المكتبة`
          }
        >
          <Icon name="trash" size={14} />
        </button>
        <Link
          className="shelf-icon"
          href={readHref(entry.source, entry.url)}
          aria-label={`افتح ${entry.title}`}
        >
          <Icon name="back" size={14} />
        </Link>
      </div>
    </div>
  );
}

export function Library({ initialTab }: { initialTab: Tab }) {
  const lib = useLibrary();
  const [tab, setTab] = useState<Tab>(initialTab);

  /* The tab belongs in the URL: reloading, sharing or reopening the page
     should not silently drop the reader into a different shelf. The URL is
     changed in place — this page holds its state on the client, so a router
     navigation would only refetch the server shell. */
  useEffect(() => {
    const target = tab === 'saved' ? '/library' : `/library?tab=${tab}`;
    if (`${window.location.pathname}${window.location.search}` === target) return;
    window.history.replaceState(null, '', target);
  }, [tab]);

  const saved = savedItems(lib);
  const queued = queuedItems(lib);
  const history = historyItems(lib);
  const current = tab === 'saved' ? saved : tab === 'queue' ? queued : history;

  const copy =
    tab === 'saved'
      ? {
          title: 'المحفوظات',
          sub: 'المقالات التي اخترت الاحتفاظ بها. تبقى على جهازك، ويُخزَّن النص الكامل والنسخة العربية عند فتح المقال.',
          empty: 'لم تحفظ أي مقال بعد.',
          hint: 'افتح مقالاً في Psyche أو Aeon أو Noema، ثم اضغط «حفظ» في شريط القراءة.',
        }
      : tab === 'queue'
        ? {
            title: 'قائمة القراءة',
            sub: 'ما تنوي العودة إليه لاحقاً، مرتباً بحسب ما أضفته.',
            empty: 'قائمة القراءة فارغة.',
            hint: 'من داخل أي مقال، اضغط «لاحقاً» لتضيفه إلى هنا.',
          }
        : {
            title: 'سجل القراءة',
            sub: 'كل مقال فتحته، وآخر موضع توقفت عنده. يُستعاد الموضع تلقائياً عند العودة، ويُحدَّث الوقت مع كل زيارة.',
            empty: 'لا يوجد سجل قراءة بعد.',
            hint: 'يُضاف كل مقال تفتحه إلى السجل تلقائياً.',
          };

  return (
    <div className="shelf">
      <div className="shelf__aura" aria-hidden="true" />
      <div className="shelf__page">
        <ShelfHead />

        <main className="shelf-main">
          <div className="shelf-intro">
            <span className="shelf-kicker">PRIVATE LIBRARY</span>
            <h1 className="shelf-title">{copy.title}</h1>
            <p className="shelf-sub">{copy.sub}</p>
          </div>

          <div className="shelf-tools">
            <div className="shelf-tabs" role="tablist" aria-label="أقسام المكتبة">
            {TABS.map((item) => {
              const count =
                item.id === 'saved' ? saved.length : item.id === 'queue' ? queued.length : history.length;
              return (
                <button
                  key={item.id}
                  role="tab"
                  aria-selected={tab === item.id}
                  className="shelf-tab"
                  data-active={tab === item.id ? '1' : undefined}
                  onClick={() => setTab(item.id)}
                >
                  {item.label}
                  <span className="shelf-tab__count">{count}</span>
                </button>
              );
            })}
            </div>
            {tab === 'history' && history.length ? (
              <button
                type="button"
                className="shelf-clear"
                onClick={() => library.clearHistory()}
              >
                مسح السجل
              </button>
            ) : null}
          </div>

          {current.length ? (
            <div className="shelf-list">
              {current.map((entry) => (
                <ItemRow
                  key={entry.id}
                  entry={entry}
                  tab={tab}
                  onRemove={(target, targetTab) =>
                    targetTab === 'history'
                      ? library.forgetHistory(target.id)
                      : library.remove(target.id)
                  }
                />
              ))}
            </div>
          ) : (
            <div className="shelf-empty">
              <span className="shelf-empty__mark" aria-hidden="true">
                <Icon name="book" size={20} />
              </span>
              <h2 className="shelf-empty__title">{copy.empty}</h2>
              <p className="shelf-empty__text">{copy.hint}</p>
              <div className="shelf-empty__links">
                <Link className="shelf-world-link shelf-world-link--psy" href="/psyche">
                  <span className="dot" aria-hidden="true" />
                  <span>عالم اللهب</span>
                </Link>
                <Link className="shelf-world-link shelf-world-link--aeo" href="/aeon">
                  <span className="dot" aria-hidden="true" />
                  <span>عالم الصقيع</span>
                </Link>
                <Link className="shelf-world-link shelf-world-link--noe" href="/noema">
                  <span className="dot" aria-hidden="true" />
                  <span>عالم التراب</span>
                </Link>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
