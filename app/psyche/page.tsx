import { PsycheWorld } from '@/components/PsycheWorld';
import { getFeed } from '@/lib/feeds';

export default async function PsychePage() {
  const snapshot = await getFeed('psyche').catch(() => null);
  return (
    <div id="main">
      <PsycheWorld initial={snapshot} />
    </div>
  );
}
