import { itemId, plausibleTitle, sectionOf } from './sources';
import type { Article, ArticleMeta, ExtractionResult, SourceId } from './types';

/**
 * Which language the body should show. A saved English preference must not
 * leave the reader staring at an empty page when only the Arabic edition
 * survived; in that case Arabic is the only complete text.
 */
export function readingLanguage(
  preference: 'ar' | 'en',
  hasArticle: boolean,
  hasTranslation: boolean,
): 'ar' | 'en' {
  return !hasArticle && hasTranslation ? 'ar' : preference;
}

/**
 * Decide what the reading page can show.
 *
 * The important case is the last one: when the publisher's page is gone there
 * is no English article, but a curated edition may still be embedded in the
 * build. The page then keeps the real English headline, byline and date from
 * the manifest and lets the reader render the Arabic edition on its own.
 */
export function resolveReadView(input: {
  source: SourceId;
  url: string;
  extracted: ExtractionResult | null;
  stored: Article | null;
  curatedMeta: ArticleMeta | null;
}): { meta: ArticleMeta; article: Article | null } {
  const extractedArticle =
    input.extracted?.ok && input.extracted.article ? input.extracted.article : null;
  const article = extractedArticle ?? input.stored;

  if (article) {
    return {
      article,
      meta: extractedArticle ? input.extracted!.meta : article,
    };
  }

  return {
    article: null,
    meta:
      input.curatedMeta ??
      input.extracted?.meta ?? {
        id: itemId(input.source, input.url),
        source: input.source,
        url: input.url,
        title: plausibleTitle(input.url),
        section: sectionOf(input.url, input.source) || undefined,
        kind: 'essay',
      },
  };
}
