import { AeonWorld } from '@/components/AeonWorld';
import { countCatalogSource, recentCatalog } from '@/lib/catalog';
import { getD1 } from '@/lib/cloud-d1';
import { ensureCatalogSeeded } from '@/lib/catalog-seed';
import { getFeed } from '@/lib/feeds';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'عالم الصقيع · Aeon',
  description: 'مقالات Aeon في الفلسفة والعلوم والأسئلة الكبرى، بالعربية، مع فهرس كامل لأرشيف aeon.co.',
};

const ARCHIVE_PAGE = 48;

export default async function AeonPage() {
  await ensureCatalogSeeded();
  const [snapshot, archive, archiveTotal, catalog] = await Promise.all([
    getFeed('aeon').catch(() => null),
    recentCatalog('aeon', ARCHIVE_PAGE).catch(() => []),
    countCatalogSource('aeon').catch(() => 0),
    getD1().then(Boolean),
  ]);
  return (
    <div id="main">
      <AeonWorld
        initial={snapshot}
        archive={archive}
        archiveTotal={archiveTotal}
        archiveEnabled={catalog}
      />
    </div>
  );
}
