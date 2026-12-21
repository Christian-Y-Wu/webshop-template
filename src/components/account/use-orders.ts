'use client';

import { useEffect, useState } from 'react';
import { readOrders, type PastOrder } from '@/lib/order-history';

/** Orders placed from this browser; null until localStorage has been read. */
export function useOrders(): PastOrder[] | null {
  const [orders, setOrders] = useState<PastOrder[] | null>(null);
  useEffect(() => setOrders(readOrders()), []);
  return orders;
}
