'use client';

import { useParams } from 'next/navigation';
import { ReaderSkeleton } from '@/components/ReaderSkeleton';

export default function ReadLoading() {
  const params = useParams<{ source?: string }>();
  const raw = params?.source;
  const source = Array.isArray(raw) ? raw[0] : raw;
  return <ReaderSkeleton kind={source === 'aeon' ? 'aeo' : 'psy'} />;
}
