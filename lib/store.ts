'use client';

import { useSyncExternalStore } from 'react';
import type { SourceId } from './types';

export interface LibrarySeed {
  id: string;
  source: SourceId;
  title: string;
  url: string;
  author?: string;
  publishedAt?: string;
  image?: string;
  section?: string;
  minutes?: number;
}

export interface LibraryEntry extends LibrarySeed {
  savedAt?: number;
  queuedAt?: number;
  readAt?: number;
  progress?: number;
  scroll?: number;
}

export interface ReadingPrefs {
  size: number;
  measure: number;
  leading: number;
  theme: 'paper' | 'night';
  /** Which edition opens first: the Arabic translation or the English source. */
  lang: 'ar' | 'en';
}

export interface LibraryState {
  entries: Record<string, LibraryEntry>;
  prefs: ReadingPrefs;
  ready: boolean;
}

const ENTRIES_KEY = 'ff.library.v1';
const PREFS_KEY = 'ff.prefs.v1';

export const DEFAULT_PREFS: ReadingPrefs = {
  size: 19,
  measure: 660,
  leading: 1.8,
  theme: 'paper',
  lang: 'ar',
};

const EMPTY: LibraryState = { entries: {}, prefs: DEFAULT_PREFS, ready: false };

/** A seed with `undefined` fields must not erase what the library already knows. */
function withoutGaps(seed: LibrarySeed): Partial<LibrarySeed> {
  const out: Partial<LibrarySeed> = {};
  for (const [key, value] of Object.entries(seed)) {
    if (value !== undefined && value !== null && value !== '') {
      (out as Record<string, unknown>)[key] = value;
    }
  }
  return out;
}

let state: LibraryState = EMPTY;
const listeners = new Set<() => void>();
let loaded = false;
let writeTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  listeners.forEach((listener) => listener());
}

export function sanitizePrefs(value: unknown): ReadingPrefs {
  const raw = (value ?? {}) as Partial<ReadingPrefs>;
  const clamp = (n: unknown, min: number, max: number, fallback: number) => {
    const parsed = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
    return Math.min(max, Math.max(min, parsed));
  };
  return {
    size: clamp(raw.size, 16, 28, DEFAULT_PREFS.size),
    measure: clamp(raw.measure, 520, 900, DEFAULT_PREFS.measure),
    leading: clamp(raw.leading, 1.4, 2.2, DEFAULT_PREFS.leading),
    theme: raw.theme === 'night' ? 'night' : 'paper',
    lang: raw.lang === 'en' ? 'en' : 'ar',
  };
}

function load() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  let entries: Record<string, LibraryEntry> = {};
  let prefs = DEFAULT_PREFS;
  try {
    const rawEntries = window.localStorage.getItem(ENTRIES_KEY);
    if (rawEntries) {
      const parsed = JSON.parse(rawEntries);
      if (parsed && typeof parsed === 'object') entries = parsed as Record<string, LibraryEntry>;
    }
  } catch {
    entries = {};
  }
  try {
    const rawPrefs = window.localStorage.getItem(PREFS_KEY);
    if (rawPrefs) prefs = sanitizePrefs(JSON.parse(rawPrefs));
  } catch {
    prefs = DEFAULT_PREFS;
  }
  state = { entries, prefs, ready: true };
  emit();
}

function persist() {
  if (typeof window === 'undefined') return;
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    try {
      window.localStorage.setItem(ENTRIES_KEY, JSON.stringify(state.entries));
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs));
    } catch {
      /* storage may be full or blocked; the session stays usable */
    }
  }, 140);
}

function commit(next: LibraryState) {
  state = next;
  persist();
  emit();
}

function prune(entries: Record<string, LibraryEntry>, id: string): Record<string, LibraryEntry> {
  const entry = entries[id];
  if (!entry) return entries;
  if (!entry.savedAt && !entry.queuedAt && !entry.readAt) {
    const copy = { ...entries };
    delete copy[id];
    return copy;
  }
  return entries;
}

let storageBound = false;

/** Another tab saving an article should show up here without a reload. */
function bindStorage() {
  if (storageBound || typeof window === 'undefined') return;
  storageBound = true;
  window.addEventListener('storage', (event) => {
    if (event.key !== ENTRIES_KEY && event.key !== PREFS_KEY) return;
    loaded = false;
    load();
  });
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  bindStorage();
  load();
  return () => {
    listeners.delete(callback);
  };
}

function getSnapshot() {
  return state;
}

function getServerSnapshot() {
  return EMPTY;
}

export function useLibrary(): LibraryState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function useEntry(id: string): LibraryEntry | undefined {
  const library = useLibrary();
  return library.entries[id];
}

export const library = {
  toggleSaved(seed: LibrarySeed): boolean {
    load();
    const existing = state.entries[seed.id];
    const saved = Boolean(existing?.savedAt);
    const nextEntry: LibraryEntry = { ...(existing ?? {}), ...withoutGaps(seed) };
    if (saved) delete nextEntry.savedAt;
    else nextEntry.savedAt = Date.now();
    const entries = { ...state.entries, [seed.id]: nextEntry };
    commit({ ...state, entries: prune(entries, seed.id) });
    return !saved;
  },

  toggleQueued(seed: LibrarySeed): boolean {
    load();
    const existing = state.entries[seed.id];
    const queued = Boolean(existing?.queuedAt);
    const nextEntry: LibraryEntry = { ...(existing ?? {}), ...withoutGaps(seed) };
    if (queued) delete nextEntry.queuedAt;
    else nextEntry.queuedAt = Date.now();
    const entries = { ...state.entries, [seed.id]: nextEntry };
    commit({ ...state, entries: prune(entries, seed.id) });
    return !queued;
  },

  /**
   * Record a visit. `readAt` is the *last* time the essay was opened, which is
   * what the history tab prints and sorts by; the furthest progress and the
   * saved scroll offset survive because they are separate fields.
   */
  remember(seed: LibrarySeed) {
    load();
    const existing = state.entries[seed.id];
    const entry: LibraryEntry = {
      ...(existing ?? {}),
      ...withoutGaps(seed),
      readAt: Date.now(),
      progress: existing?.progress ?? 0,
      scroll: existing?.scroll,
    };
    commit({ ...state, entries: { ...state.entries, [seed.id]: entry } });
  },

  setPosition(id: string, progress: number, scroll: number) {
    load();
    const existing = state.entries[id];
    if (!existing) return;
    const clamped = Math.min(1, Math.max(0, progress));
    const entry: LibraryEntry = {
      ...existing,
      progress: Math.max(existing.progress ?? 0, clamped),
      scroll: Math.min(1, Math.max(0, scroll)),
      readAt: existing.readAt ?? Date.now(),
    };
    commit({ ...state, entries: { ...state.entries, [id]: entry } });
  },

  remove(id: string) {
    load();
    const entries = { ...state.entries };
    delete entries[id];
    commit({ ...state, entries });
  },

  /**
   * Forget that an essay was read, without throwing away the fact that it was
   * saved or queued. Deleting the wrong thing from the history tab used to
   * remove the bookmark as well.
   */
  forgetHistory(id: string) {
    load();
    const existing = state.entries[id];
    if (!existing) return;
    const entries = { ...state.entries };
    if (!existing.savedAt && !existing.queuedAt) {
      delete entries[id];
    } else {
      entries[id] = {
        ...existing,
        readAt: undefined,
        progress: undefined,
        scroll: undefined,
      };
    }
    commit({ ...state, entries });
  },

  clearHistory() {
    load();
    const entries: Record<string, LibraryEntry> = {};
    for (const [id, entry] of Object.entries(state.entries)) {
      if (entry.savedAt || entry.queuedAt) {
        entries[id] = { ...entry, readAt: undefined, progress: undefined, scroll: undefined };
      }
    }
    commit({ ...state, entries });
  },

  setPrefs(patch: Partial<ReadingPrefs>) {
    load();
    commit({ ...state, prefs: sanitizePrefs({ ...state.prefs, ...patch }) });
  },

  resetPrefs() {
    load();
    commit({ ...state, prefs: { ...DEFAULT_PREFS } });
  },

  isSaved(id: string): boolean {
    load();
    return Boolean(state.entries[id]?.savedAt);
  },
};

export function savedItems(lib: LibraryState): LibraryEntry[] {
  return Object.values(lib.entries)
    .filter((entry) => entry.savedAt)
    .sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
}

export function queuedItems(lib: LibraryState): LibraryEntry[] {
  return Object.values(lib.entries)
    .filter((entry) => entry.queuedAt)
    .sort((a, b) => (b.queuedAt ?? 0) - (a.queuedAt ?? 0));
}

export function historyItems(lib: LibraryState): LibraryEntry[] {
  return Object.values(lib.entries)
    .filter((entry) => entry.readAt)
    .sort((a, b) => (b.readAt ?? 0) - (a.readAt ?? 0));
}
