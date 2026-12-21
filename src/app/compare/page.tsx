import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CompareTable } from '@/components/product/compare-table';
import { siteConfig } from '@/config/site';
import { buildMetadata } from '@/lib/seo';

export const metadata: Metadata = buildMetadata({
  title: 'Compare',
  description: 'Compare products side by side.',
  path: '/compare',
  noIndex: true,
});

export default function ComparePage() {
  if (!siteConfig.features.compare) notFound();
  return <CompareTable />;
}
