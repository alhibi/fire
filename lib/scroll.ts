'use client';

import { useEffect } from 'react';

/**
 * Next's App Router puts scroll restoration in manual mode, and a dynamic
 * segment can come back at the top after a reader. This keeps one position per
 * page for the lifetime of the tab and puts it back only when the page is
 * reached with a real Back, so a fresh visit still starts at the top.
 */

const PREFIX = 'ff.scroll:';
const RETURN_TTL = 4000;

let pendingReturn: string | null = null;
let pendingTimer = 0;
let bound = false;

export function bindScrollReturn(): void {
  if (bound || typeof window === 'undefined') return;
  bound = true;

  window.addEventListener('popstate', () => {
    pendingReturn = window.location.pathname;
    if (pendingTimer) window.clearTimeout(pendingTimer);
    pendingTimer = window.setTimeout(() => {
      pendingReturn = null;
    }, RETURN_TTL);
  });
}

function readSaved(key: string): number {
  try {
    const raw = window.sessionStorage.getItem(key);
    const value = raw ? Number(raw) : 0;
    return Number.isFinite(value) && value > 2 ? value : 0;
  } catch {
    return 0;
  }
}

export function useScrollMemory(path: string, ready = true): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const key = PREFIX + path;
    let frame = 0;
    const save = () => {
      frame = 0;
      try {
        window.sessionStorage.setItem(key, String(Math.round(window.scrollY)));
      } catch {
        /* private mode without storage: scrolling still works */
      }
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(save);
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    if (pendingReturn === path) {
      pendingReturn = null;
      const y = readSaved(key);
      if (y) {
        // two frames: one for the restored tree, one for its images to claim
        // their space, so the offset is not clamped to a shorter document
        window.requestAnimationFrame(() =>
          window.requestAnimationFrame(() => window.scrollTo({ top: y, behavior: 'auto' })),
        );
      }
    }

    return () => {
      window.removeEventListener('scroll', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [path, ready]);
}
