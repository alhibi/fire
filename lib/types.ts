export type SourceId = 'psyche' | 'aeon' | 'noema';

export type ItemKind = 'essay' | 'video' | 'conversation' | 'guide' | 'idea' | 'other';

export interface FeedItem {
  id: string;
  source: SourceId;
  title: string;
  url: string;
  author?: string;
  publishedAt?: string;
  excerpt?: string;
  image?: string;
  imageAlt?: string;
  section?: string;
  kind: ItemKind;
  /** Reading minutes, only when it has actually been measured from the article. */
  minutes?: number;
}

export interface FeedSnapshot {
  source: SourceId;
  fetchedAt: number;
  items: FeedItem[];
  stale?: boolean;
}

export interface ArticleMeta {
  id: string;
  source: SourceId;
  url: string;
  title: string;
  author?: string;
  publishedAt?: string;
  dek?: string;
  section?: string;
  kind: ItemKind;
  heroImage?: string;
  imageAlt?: string;
}

export interface Article extends ArticleMeta {
  html: string;
  minutes: number;
  words: number;
  fetchedAt: number;
}

export interface ExtractionResult {
  ok: boolean;
  reason?: 'no-body' | 'unavailable' | 'blocked' | 'video';
  meta: ArticleMeta;
  article?: Article;
}
