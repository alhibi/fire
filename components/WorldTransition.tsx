'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import { bindScrollReturn } from '@/lib/scroll';
import type { SourceId } from '@/lib/types';

type Cross = (target: SourceId, href: string) => void;

const CrossContext = createContext<Cross>(() => {});

export function useWorldTransition() {
  return useContext(CrossContext);
}

export function WorldTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();

  // one listener for the whole app: it marks a page as reached by Back
  useEffect(() => {
    bindScrollReturn();
  }, []);
  const [veil, setVeil] = useState<{ target: SourceId; nonce: number } | null>(null);

  const cross = useCallback<Cross>(
    (target, href) => {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (reduced) {
        router.push(href);
        return;
      }

      setVeil({ target, nonce: Date.now() });
      // start loading while the veil is still opening, so the world is painted
      // by the time it lifts instead of after it
      window.setTimeout(() => router.push(href), 260);
      window.setTimeout(() => setVeil(null), 1500);
    },
    [router],
  );

  /* an article card yields under the finger before the page takes over */
  useEffect(() => {
    const onPress = (event: Event) => {
      const target = (event.target as Element | null)?.closest?.('a[href^="/read/"]');
      if (!(target instanceof HTMLElement)) return;
      target.classList.add('is-opening');
      window.setTimeout(() => target.classList.remove('is-opening'), 1600);
    };
    document.addEventListener('pointerdown', onPress, true);
    return () => document.removeEventListener('pointerdown', onPress, true);
  }, []);

  return (
    <CrossContext.Provider value={cross}>
      {children}
      {veil ? (
        <div
          key={veil.nonce}
          className={`wt wt--${veil.target} wt--run`}
          aria-hidden="true"
        />
      ) : null}
    </CrossContext.Provider>
  );
}
