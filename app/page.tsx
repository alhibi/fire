import { Gate } from '@/components/Gate';
import { getLatest } from '@/lib/feeds';

export default async function GatePage() {
  const [psyche, aeon, noema] = await Promise.all([
    getLatest('psyche'),
    getLatest('aeon'),
    getLatest('noema'),
  ]);

  return (
    <div id="main">
      <Gate psyche={psyche} aeon={aeon} noema={noema} />
    </div>
  );
}
