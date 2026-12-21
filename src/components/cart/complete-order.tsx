'use client';

import { useEffect, useRef } from 'react';
import { useStore } from '@/components/providers/store-provider';
import { analytics } from '@/lib/analytics';
import { completeParkedOrder } from '@/lib/order-history';

/**
 * Wraps up a verified order: empties the cart, files the order in this
 * browser's history and records the purchase. The total comes from the
 * payment provider, never from the cart, so it can't be skewed.
 *
 * Waits for the store to rehydrate — clearing earlier would be undone when
 * the saved cart is restored a moment later — and skips everything on a
 * refresh, so a new cart isn't emptied by an old order page.
 */
export function CompleteOrder({
  transactionId,
  value,
  paid,
}: {
  transactionId: string;
  value?: number;
  paid: boolean;
}) {
  const { hydrated, clearCart } = useStore();
  const done = useRef(false);

  useEffect(() => {
    if (!hydrated || done.current) return;
    done.current = true;
    if (completeParkedOrder(transactionId, value, paid)) {
      clearCart();
      analytics.purchase(transactionId, value);
    }
  }, [hydrated, clearCart, transactionId, value, paid]);

  return null;
}
