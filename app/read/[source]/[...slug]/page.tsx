import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { after } from 'next/server';
import { Suspense } from 'react';
import { Reader } from '@/components/Reader';
import { ReaderSkeleton } from '@/components/ReaderSkeleton';
import { getStoredArticle, rememberArticle } from '@/lib/catalog';
import { extractArticle } from '@/lib/extract';
import { getFeed } from '@/lib/feeds';
import { SOURCES, asSourceId, itemId, plausibleTitle, sectionOf } from '@/lib/sources';
import { ensureTranslation, readTranslation, storedTranslation } from '@/lib/translate';
import type { ArticleMeta, ExtractionResult, SourceId } from '@/lib/types';

export const dynamic = 'force-dynamic';

type Params = { source: string; slug: string[] };

function buildUrl(source: SourceId, slug: string[]): string {
  const path = slug.map((segment) => encodeURIComponent(segment)).join('/');
  return `${SOURCES[source].origin}/${path}`;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { source, slug } = await params;
  const id = asSourceId(source);
  if (!id || !slug?.length) return { title: 'قراءة' };
  const url = buildUrl(id, slug);
  // A prepared Arabic edition names the tab and the history entry. Reading the
  // stored title keeps metadata free of a second page fetch.
  const arabic = await storedTranslation(url);
  return {
    title: arabic?.title ?? plausibleTitle(url),
    description: arabic?.dek,
  };
}

export default async function ReadPage({ params }: { params: Promise<Params> }) {
  const { source, slug } = await params;
  const id = asSourceId(source);
  if (!id || !slug?.length) notFound();

  // The shell answers at once; the extraction streams into it. Fetching the
  // full text is the slow part, and no one should stare at a blank page for it.
  return (
    <Suspense fallback={<ReaderSkeleton kind={id === 'aeon' ? 'aeo' : 'psy'} />}>
      <ArticleRoom id={id} url={buildUrl(id, slug)} />
    </Suspense>
  );
}

async function ArticleRoom({ id, url }: { id: SourceId; url: string }) {
  const [extracted, feed] = await Promise.all([
    extractArticle(url).catch(() => null as ExtractionResult | null),
    getFeed(id).catch(() => null),
  ]);

  // Keep the first full copy of every opened essay. If the publisher later
  // drops the page, the reader can still serve what it has already seen.
  let result = extracted;
  if (extracted?.ok && extracted.article) {
    await rememberArticle(extracted.article).catch(() => {});
  } else if (!extracted?.ok) {
    const stored = await getStoredArticle(url);
    if (stored) result = { ok: true, meta: stored, article: stored };
  }

  const meta: ArticleMeta = result?.meta ?? {
    id: itemId(id, url),
    source: id,
    url,
    title: plausibleTitle(url),
    section: sectionOf(url) || undefined,
    kind: 'essay',
  };

  // A finished Arabic edition is read from disk — no network, no wait. If it
  // is missing, the request is allowed to finish first and the translation is
  // prepared in the background while the English text stays readable.
  const translation = result?.ok && result.article ? await readTranslation(result.article) : null;
  if (result?.ok && result.article && !translation) {
    const pending = result.article;
    try {
      after(() => ensureTranslation(pending).catch(() => {}));
    } catch {
      void ensureTranslation(pending).catch(() => {});
    }
  }

  const currentPath = (() => {
    try {
      return new URL(url).pathname;
    } catch {
      return url;
    }
  })();

  // a reader finishing an essay should be offered essays, not video pages
  // that only carry a blurb
  const others = (feed?.items ?? []).filter((item) => {
    try {
      return new URL(item.url).pathname !== currentPath;
    } catch {
      return true;
    }
  });
  const essays = others.filter((item) => item.kind !== 'video');
  const related = (
    essays.length >= 3 ? essays : [...essays, ...others.filter((item) => item.kind === 'video')]
  ).slice(0, 3);

  return (
    <div id="main">
      <Reader
        source={id}
        meta={meta}
        article={result?.ok && result.article ? result.article : null}
        translation={translation}
        reason={result?.reason}
        related={related}
      />
    </div>
  );
}
