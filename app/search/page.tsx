import { SearchView } from '@/components/SearchView';
import { getFeed } from '@/lib/feeds';
import type { FeedItem } from '@/lib/types';

export const metadata = { title: 'البحث' };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; scope?: string }>;
}) {
  const { q, scope } = await searchParams;
  const [psyche, aeon] = await Promise.allSettled([getFeed('psyche'), getFeed('aeon')]);
  const items: FeedItem[] = [];

  if (psyche.status === 'fulfilled') items.push(...psyche.value.items);
  if (aeon.status === 'fulfilled') items.push(...aeon.value.items);

  items.sort(
    (a, b) =>
      (Date.parse(b.publishedAt ?? '') || 0) - (Date.parse(a.publishedAt ?? '') || 0),
  );

  return (
    <div id="main">
      <SearchView
        items={items}
        initialQuery={q ?? ''}
        initialScope={scope === 'psyche' || scope === 'aeon' ? scope : 'all'}
      />
    </div>
  );
}
