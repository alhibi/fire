import { SearchView } from '@/components/SearchView';
import { recentCatalog, searchCatalog } from '@/lib/catalog';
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
  const [psyche, aeon, noema, catalog] = await Promise.allSettled([
    getFeed('psyche'),
    getFeed('aeon'),
    getFeed('noema'),
    q ? searchCatalog(q, source, 160) : recentCatalog(source, 160),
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
  if (catalog.status === 'fulfilled') catalog.value.forEach(add);

  items.sort(
    (a, b) =>
      (Date.parse(b.publishedAt ?? '') || 0) - (Date.parse(a.publishedAt ?? '') || 0),
  );

  return (
    <div id="main">
      <SearchView
        items={items}
        initialQuery={q ?? ''}
        initialScope={source ?? 'all'}
      />
    </div>
  );
}
