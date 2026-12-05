import { PsycheWorld } from '@/components/PsycheWorld';
import { countCatalogSource, recentCatalog } from '@/lib/catalog';
import { ensureCatalogSeeded } from '@/lib/catalog-seed';
import { getFeed } from '@/lib/feeds';

export const dynamic = 'force-dynamic';

const ARCHIVE_PAGE = 48;

export default async function PsychePage() {
  await ensureCatalogSeeded();
  const [snapshot, archive, archiveTotal] = await Promise.all([
    getFeed('psyche').catch(() => null),
    recentCatalog('psyche', ARCHIVE_PAGE).catch(() => []),
    countCatalogSource('psyche').catch(() => 0),
  ]);
  return (
    <div id="main">
      <PsycheWorld initial={snapshot} archive={archive} archiveTotal={archiveTotal} />
    </div>
  );
}
