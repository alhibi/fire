import { NoemaWorld } from '@/components/NoemaWorld';
import { countCatalogSource, recentCatalog } from '@/lib/catalog';
import { ensureCatalogSeeded } from '@/lib/catalog-seed';
import { getFeed } from '@/lib/feeds';

export const dynamic = 'force-dynamic';

const ARCHIVE_PAGE = 48;

export default async function NoemaPage() {
  await ensureCatalogSeeded();
  const [snapshot, archive, archiveTotal] = await Promise.all([
    getFeed('noema').catch(() => null),
    recentCatalog('noema', ARCHIVE_PAGE).catch(() => []),
    countCatalogSource('noema').catch(() => 0),
  ]);
  return (
    <div id="main">
      <NoemaWorld initial={snapshot} archive={archive} archiveTotal={archiveTotal} />
    </div>
  );
}
