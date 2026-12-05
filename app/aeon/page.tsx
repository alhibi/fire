import { AeonWorld } from '@/components/AeonWorld';
import { countCatalogSource, recentCatalog } from '@/lib/catalog';
import { ensureCatalogSeeded } from '@/lib/catalog-seed';
import { getFeed } from '@/lib/feeds';

export const dynamic = 'force-dynamic';

const ARCHIVE_PAGE = 48;

export default async function AeonPage() {
  await ensureCatalogSeeded();
  const [snapshot, archive, archiveTotal] = await Promise.all([
    getFeed('aeon').catch(() => null),
    recentCatalog('aeon', ARCHIVE_PAGE).catch(() => []),
    countCatalogSource('aeon').catch(() => 0),
  ]);
  return (
    <div id="main">
      <AeonWorld initial={snapshot} archive={archive} archiveTotal={archiveTotal} />
    </div>
  );
}
