import { SearchView } from '@/components/SearchView';
import { searchCatalog } from '@/lib/catalog';
import { getFeed } from '@/lib/feeds';
import { asSourceId } from '@/lib/sources';
import type { FeedItem } from '@/lib/types';

export const metadata = { title: 'البحث' };

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; scope?: string }>;
}) {
  const { q, scope } = await searchParams;
  const source = asSourceId(scope ?? null);
  const query = q?.trim() ?? '';

  // The catalog is the only place that can answer a full-text question, and
  // its matches may exist only inside an essay body. They are passed through
  // as a separate set so the client never filters them with the metadata
  // scorer.
  const [psyche, aeon, noema, catalog] = await Promise.allSettled([
    getFeed('psyche'),
    getFeed('aeon'),
    getFeed('noema'),
    query
      ? searchCatalog(query, source, 160)
      : Promise.resolve([] as FeedItem[]),
  ]);

  const items: FeedItem[] = [];
  const seen = new Set<string>();
  const add = (item: FeedItem) => {
    if (seen.has(item.id)) return;
    seen.add(item.id);
    items.push(item);
  };

  if (psyche.status === 'fulfilled') psyche.value.items.forEach(add);
  if (aeon.status === 'fulfilled') aeon.value.items.forEach(add);
  if (noema.status === 'fulfilled') noema.value.items.forEach(add);

  items.sort(
    (a, b) =>
      (Date.parse(b.publishedAt ?? '') || 0) - (Date.parse(a.publishedAt ?? '') || 0),
  );

  const matches = catalog.status === 'fulfilled' ? catalog.value : [];

  return (
    <div id="main">
      <SearchView
        items={items}
        initialMatches={matches}
        initialQuery={q ?? ''}
        initialScope={source ?? 'all'}
      />
    </div>
  );
}
