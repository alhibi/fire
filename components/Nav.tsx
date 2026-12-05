'use client';

import Link from 'next/link';
import { SOURCES, SOURCE_IDS, worldMode } from '@/lib/sources';
import type { SourceId } from '@/lib/types';
import { useWorldTransition } from './WorldTransition';

export function WorldNav({ source }: { source: SourceId }) {
  const cross = useWorldTransition();
  const others = SOURCE_IDS.filter((id) => id !== source);
  const config = SOURCES[source];
  const mode = worldMode(source);

  return (
    <nav className={`nav nav--${mode}`} aria-label="التنقل الرئيسي">
      <Link href={`/${source}`} className="nav__brand" aria-label={`${config.name} — ${config.arabic}`}>
        <span className={`nav__world-mark nav__world-mark--${mode}`} aria-hidden="true" />
        <span className="nav__word">{config.name}</span>
        <span className="nav__arabic">{config.arabic}</span>
      </Link>

      <div className="nav__links">
        <Link className="nav__link nav__link--home" href={`/${source}`}>
          الاستكشاف
        </Link>
        <Link className="nav__link" href="/search" data-optional="1">
          البحث
        </Link>
        <Link className="nav__link" href="/library">
          المكتبة
        </Link>
        {others.map((other) => (
          <button
            key={other}
            type="button"
            className={`nav__switch nav__switch--${other}`}
            onClick={() => cross(other, `/${other}`)}
            aria-label={`الانتقال إلى ${SOURCES[other].name} — ${SOURCES[other].arabic}`}
          >
            <span className="nav__glyph" aria-hidden="true" />
            <span className="nav__switch-prefix">إلى </span>
            {SOURCES[other].name}
          </button>
        ))}
      </div>
    </nav>
  );
}
