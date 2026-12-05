'use client';

import Link from 'next/link';
import type { MouseEvent } from 'react';
import { SOURCES, SOURCE_IDS, worldMode } from '@/lib/sources';
import type { SourceId } from '@/lib/types';
import { useWorldTransition } from './WorldTransition';

export function WorldNav({ source }: { source: SourceId }) {
  const cross = useWorldTransition();
  const others = SOURCE_IDS.filter((id) => id !== source);
  const config = SOURCES[source];
  const mode = worldMode(source);

  const enter = (target: SourceId) => (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    cross(target, `/${target}`);
  };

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
        <Link className="nav__link" href="/">
          البوابة
        </Link>
        <Link className="nav__link" href="/search" data-optional="1">
          البحث
        </Link>
        <Link className="nav__link" href="/library">
          المكتبة
        </Link>
        {others.map((other) => (
          <Link
            key={other}
            href={`/${other}`}
            className={`nav__switch nav__switch--${other}`}
            onClick={enter(other)}
            aria-label={`الانتقال إلى ${SOURCES[other].name} — ${SOURCES[other].arabic}`}
          >
            <span className="nav__glyph" aria-hidden="true" />
            <span className="nav__switch-prefix">إلى </span>
            {SOURCES[other].name}
          </Link>
        ))}
      </div>
    </nav>
  );
}
