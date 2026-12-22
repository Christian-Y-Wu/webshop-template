'use client';

import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { imageFor } from '@/lib/data/products';
import type { Product } from '@/lib/types';

interface AddInput {
  product: Product;
  color?: string;
  size?: string;
  quantity?: number;
}

/**
 * Add to cart, say so and open the drawer — the same everywhere there is a
 * button for it. Returns false when there was nothing left to add.
 */
export function useAddToCart() {
  const { addLine, t } = useStore();
  const { toast, openOverlay } = useUI();

  return (input: AddInput, { openCart = true } = {}): boolean => {
    const { product, quantity = 1 } = input;
    const added = addLine(input);
    const short = added < quantity;
    // The drawer sliding in says "added" well enough, and a toast would lie on
    // top of its checkout button. Say something only when it isn't the case.
    if (short || !openCart) {
      toast({
        title: t(short ? 'cart.thatsAll' : 'product.added'),
        description: product.title,
        image: imageFor(product, input.color),
        variant: short ? 'default' : 'success',
      });
    }
    if (openCart) openOverlay('cart');
    return added > 0;
  };
}
