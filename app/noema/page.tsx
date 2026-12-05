import { NoemaWorld } from '@/components/NoemaWorld';
import { countCatalogSource, recentCatalog } from '@/lib/catalog';
import { getD1 } from '@/lib/cloud-d1';
import { ensureCatalogSeeded } from '@/lib/catalog-seed';
import { getFeed } from '@/lib/feeds';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'عالم التراب · Noema',
  description: 'مقالات Noema عن التقنية والمناخ ومستقبل الأرض، بالعربية، مع فهرس كامل لأرشيف noemamag.com.',
};

const ARCHIVE_PAGE = 48;

export default async function NoemaPage() {
  await ensureCatalogSeeded();
  const [snapshot, archive, archiveTotal, catalog] = await Promise.all([
    getFeed('noema').catch(() => null),
    recentCatalog('noema', ARCHIVE_PAGE).catch(() => []),
    countCatalogSource('noema').catch(() => 0),
    getD1().then(Boolean),
  ]);
  return (
    <div id="main">
      <NoemaWorld
        initial={snapshot}
        archive={archive}
        archiveTotal={archiveTotal}
        archiveEnabled={catalog}
      />
    </div>
  );
}
