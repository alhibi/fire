'use client';

import { useParams } from 'next/navigation';
import { ReaderSkeleton } from '@/components/ReaderSkeleton';
import { asSourceId, worldMode } from '@/lib/sources';

export default function ReadLoading() {
  const params = useParams<{ source?: string }>();
  const raw = params?.source;
  const source = asSourceId(Array.isArray(raw) ? raw[0] : raw);
  return <ReaderSkeleton kind={source ? worldMode(source) : 'psy'} />;
}
