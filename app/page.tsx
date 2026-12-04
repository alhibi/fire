import { Gate } from '@/components/Gate';
import { getLatest } from '@/lib/feeds';

export default async function GatePage() {
  const [psyche, aeon] = await Promise.all([getLatest('psyche'), getLatest('aeon')]);

  return (
    <div id="main">
      <Gate psyche={psyche} aeon={aeon} />
    </div>
  );
}
