import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { WishlistContent, WishlistHeading } from '@/components/account/wishlist-content';
import { siteConfig } from '@/config/site';
import { buildMetadata } from '@/lib/seo';

/* Public on purpose: a wishlist lives in the visitor's browser and can be sent
   to someone as a link — neither needs an account. */

export const metadata: Metadata = buildMetadata({ title: 'Wishlist', path: '/wishlist', noIndex: true });

export default function WishlistPage() {
  if (!siteConfig.features.wishlist) notFound();
  return (
    <div className="container-page py-8 lg:py-12">
      <WishlistHeading />
      <Suspense>
        <WishlistContent />
      </Suspense>
    </div>
  );
}
