import { Fragment } from 'react';
import { arabicDate, minutesShort } from '@/lib/format';
import type { FeedItem } from '@/lib/types';

type Part = { text: string; rtl?: boolean };

export function MetaLine({ item, className }: { item: FeedItem; className: string }) {
  const parts: Part[] = [];
  if (item.author) parts.push({ text: item.author });
  // A bare "27 نوفمبر 2026" inside an LTR row reorders its numerals; isolate it.
  if (item.publishedAt) parts.push({ text: arabicDate(item.publishedAt), rtl: true });
  if (item.minutes) parts.push({ text: minutesShort(item.minutes), rtl: true });
  if (item.section) parts.push({ text: item.section });

  return (
    <div className={className}>
      {parts.map((part, index) => (
        <Fragment key={`${part.text}-${index}`}>
          {index > 0 ? <span className="sep" aria-hidden="true" /> : null}
          <span dir={part.rtl ? 'rtl' : undefined}>{part.text}</span>
        </Fragment>
      ))}
    </div>
  );
}
