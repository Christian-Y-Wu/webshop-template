import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { CompareHeading } from '@/components/compare/compare-heading';
import { CompareTable } from '@/components/compare/compare-table';
import { siteConfig } from '@/config/site';
import { buildMetadata } from '@/lib/seo';

export const metadata: Metadata = buildMetadata({
  title: 'Compare products',
  description: 'See products side by side: price, sizes, materials and specifications.',
  path: '/compare',
  noIndex: true,
});

export default function ComparePage() {
  if (!siteConfig.features.compare) notFound();
  return (
    <div className="container-page py-8 lg:py-12">
      <CompareHeading />
      <Suspense>
        <CompareTable />
      </Suspense>
    </div>
  );
}
