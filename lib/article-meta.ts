import type { Article, ArticleMeta } from './types';

/**
 * The metadata a reader should see.
 *
 * The server usually extracts the article before rendering, but it can also
 * hand the client a placeholder title taken from the URL slug (publisher slow,
 * blocked, or the extraction simply failed). When the browser later succeeds
 * through /api/article, the prose updates but the header used to keep the slug
 * title, the missing byline and the missing hero image. The live article is the
 * better record: prefer whichever field it actually has, and fall back to the
 * server's copy for identity and for anything still missing.
 */
export function mergeArticleMeta(base: ArticleMeta, article: Article | null): ArticleMeta {
  if (!article) return base;

  const pick = (next: string | undefined, fallback: string | undefined) => {
    const value = next?.trim();
    return value ? value : fallback;
  };

  return {
    ...base,
    id: base.id || article.id,
    source: base.source,
    url: base.url,
    title: pick(article.title, base.title) || base.title,
    author: pick(article.author, base.author) || undefined,
    publishedAt: article.publishedAt ?? base.publishedAt,
    dek: pick(article.dek, base.dek) || undefined,
    section: pick(article.section, base.section) || undefined,
    kind: article.kind ?? base.kind,
    heroImage: article.heroImage ?? base.heroImage,
    imageAlt: article.imageAlt ?? base.imageAlt,
  };
}
