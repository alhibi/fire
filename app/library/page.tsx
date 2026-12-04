import { Library } from '@/components/Library';

export const metadata = { title: 'المكتبة' };

export default async function LibraryPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const initialTab = tab === 'queue' || tab === 'history' ? tab : 'saved';

  return (
    <div id="main">
      <Library initialTab={initialTab} />
    </div>
  );
}
