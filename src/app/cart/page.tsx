import type { Metadata } from 'next';
import { Suspense } from 'react';
import { buildMetadata } from '@/lib/seo';
import { CartPageContent } from '@/components/cart/cart-page';

export const metadata: Metadata = buildMetadata({
  title: 'Shopping Cart',
  description: 'Review the items in your cart and proceed to secure checkout.',
  path: '/cart',
  noIndex: true,
});

export default function CartPage() {
  return (
    // The cart reads ?items= and ?code= in the browser, so the page itself
    // stays static.
    <Suspense>
      <CartPageContent />
    </Suspense>
  );
}
