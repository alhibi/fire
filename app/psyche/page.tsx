import { PsycheWorld } from '@/components/PsycheWorld';
import { countCatalogSource, recentCatalog } from '@/lib/catalog';
import { getD1 } from '@/lib/cloud-d1';
import { ensureCatalogSeeded } from '@/lib/catalog-seed';
import { getFeed } from '@/lib/feeds';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'عالم اللهب · Psyche',
  description: 'أحدث مقالات Psyche مترجمة إلى العربية، مع فهرس كامل لكل ما نشرته psyche.co وبحث في العناوين والمتون.',
};

const ARCHIVE_PAGE = 48;

export default async function PsychePage() {
  await ensureCatalogSeeded();
  const [snapshot, archive, archiveTotal, catalog] = await Promise.all([
    getFeed('psyche').catch(() => null),
    recentCatalog('psyche', ARCHIVE_PAGE).catch(() => []),
    countCatalogSource('psyche').catch(() => 0),
    getD1().then(Boolean),
  ]);
  return (
    <div id="main">
      <PsycheWorld
        initial={snapshot}
        archive={archive}
        archiveTotal={archiveTotal}
        archiveEnabled={catalog}
      />
    </div>
  );
}
