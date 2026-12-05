import { NoemaWorld } from '@/components/NoemaWorld';
import { getFeed } from '@/lib/feeds';

export default async function NoemaPage() {
  const snapshot = await getFeed('noema').catch(() => null);
  return (
    <div id="main">
      <NoemaWorld initial={snapshot} />
    </div>
  );
}
