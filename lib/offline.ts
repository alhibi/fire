'use client';

import type { Article, FeedSnapshot, SourceId } from './types';
import type { Translation } from './translate';

/**
 * Device-local cache for reading without a connection.
 *
 * Two stores ship together: the English article as the publisher served it,
 * and the finished Arabic edition. Caching only the article used to mean an
 * offline reader lost the translation they were actually reading; the reader
 * now restores whichever edition it had.
 */

const DB_NAME = 'fireandfrost';
const ARTICLES = 'articles';
const EDITIONS = 'translations';
const VERSION = 2;

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, VERSION);
    } catch {
      resolve(null);
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ARTICLES)) db.createObjectStore(ARTICLES);
      if (!db.objectStoreNames.contains(EDITIONS)) db.createObjectStore(EDITIONS);
    };
    request.onsuccess = () => {
      const db = request.result;
      // A newer tab may upgrade the schema; let it, and reopen next time.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
  return dbPromise;
}

function put(store: string, key: IDBValidKey, value: unknown): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise<void>((resolve, reject) => {
        if (!db) {
          resolve();
          return;
        }
        try {
          const tx = db.transaction(store, 'readwrite');
          tx.objectStore(store).put(value, key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        } catch (error) {
          reject(error);
        }
      }),
  );
}

function get<T>(store: string, key: IDBValidKey): Promise<T | null> {
  return openDb().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) {
          resolve(null);
          return;
        }
        try {
          const tx = db.transaction(store, 'readonly');
          const request = tx.objectStore(store).get(key);
          request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
          request.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
}

function drop(store: string, key: IDBValidKey): Promise<void> {
  return openDb().then(
    (db) =>
      new Promise<void>((resolve) => {
        if (!db) {
          resolve();
          return;
        }
        try {
          const tx = db.transaction(store, 'readwrite');
          tx.objectStore(store).delete(key);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        } catch {
          resolve();
        }
      }),
  );
}

export async function saveOffline(article: Article): Promise<void> {
  try {
    await put(ARTICLES, article.id, article);
  } catch {
    /* offline cache is best effort */
  }
}

export async function readOffline(id: string): Promise<Article | null> {
  try {
    return await get<Article>(ARTICLES, id);
  } catch {
    return null;
  }
}

export async function removeOffline(id: string): Promise<void> {
  try {
    await drop(ARTICLES, id);
  } catch {
    /* ignore */
  }
}

export async function saveOfflineTranslation(translation: Translation): Promise<void> {
  try {
    await put(EDITIONS, translation.id, translation);
  } catch {
    /* quota or private mode */
  }
}

export async function readOfflineTranslation(id: string): Promise<Translation | null> {
  try {
    const record = await get<Translation>(EDITIONS, id);
    if (!record || typeof record.html !== 'string' || !record.html.trim()) return null;
    return record;
  } catch {
    return null;
  }
}

export async function removeOfflineTranslation(id: string): Promise<void> {
  try {
    await drop(EDITIONS, id);
  } catch {
    /* ignore */
  }
}

const feedKey = (source: SourceId) => `ff.feed.${source}`;

export function cacheFeedSnapshot(snapshot: FeedSnapshot): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(feedKey(snapshot.source), JSON.stringify(snapshot));
  } catch {
    /* quota */
  }
}

export function readCachedFeed(source: SourceId): FeedSnapshot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(feedKey(source));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FeedSnapshot;
    if (!parsed || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}
