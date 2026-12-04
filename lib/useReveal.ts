'use client';

import { useEffect } from 'react';

/**
 * Adds `is-in` to every `[data-reveal]` element once it enters the viewport.
 * Pass a dependency (item count, article id) so new markup is observed again.
 */
export function useReveal(dep: unknown = null) {
  useEffect(() => {
    const elements = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (!elements.length) return;

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced || typeof IntersectionObserver === 'undefined') {
      elements.forEach((element) => element.classList.add('is-in'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: '0px 0px -10% 0px', threshold: 0.05 },
    );

    elements.forEach((element) => observer.observe(element));

    // insurance: content must never stay hidden if the observer misbehaves
    const fallback = window.setTimeout(() => {
      elements.forEach((element) => element.classList.add('is-in'));
    }, 2600);

    return () => {
      observer.disconnect();
      window.clearTimeout(fallback);
    };
  }, [dep]);
}
