import { AeonWorld } from '@/components/AeonWorld';
import { getFeed } from '@/lib/feeds';

export default async function AeonPage() {
  const snapshot = await getFeed('aeon').catch(() => null);
  return (
    <div id="main">
      <AeonWorld initial={snapshot} />
    </div>
  );
}
