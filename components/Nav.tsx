'use client';

import Link from 'next/link';
import { SOURCES } from '@/lib/sources';
import type { SourceId } from '@/lib/types';
import { useWorldTransition } from './WorldTransition';

export function WorldNav({ source }: { source: SourceId }) {
  const cross = useWorldTransition();
  const other: SourceId = source === 'psyche' ? 'aeon' : 'psyche';
  const config = SOURCES[source];

  return (
    <nav className={`nav nav--${source === 'psyche' ? 'psy' : 'aeo'}`} aria-label="التنقل الرئيسي">
      <Link href={`/${source}`} className="nav__brand" aria-label={`${config.name} — ${config.arabic}`}>
        {source === 'psyche' ? (
          <span className="nav__dot" aria-hidden="true" />
        ) : (
          <span className="nav__mark" aria-hidden="true" />
        )}
        <span className="nav__word">{config.name}</span>
        <span className="nav__arabic">{config.arabic}</span>
      </Link>

      <div className="nav__links">
        <Link className="nav__link" href={`/${source}`}>
          الاستكشاف
        </Link>
        <Link className="nav__link" href="/search" data-optional="1">
          البحث
        </Link>
        <Link className="nav__link" href="/library">
          المكتبة
        </Link>
        <button
          type="button"
          className="nav__switch"
          onClick={() => cross(other, `/${other}`)}
          aria-label={`الانتقال إلى ${SOURCES[other].name} — ${SOURCES[other].arabic}`}
        >
          <span className="nav__glyph" aria-hidden="true" />
          {other === 'aeon' ? 'إلى Aeon' : 'إلى Psyche'}
        </button>
      </div>
    </nav>
  );
}
