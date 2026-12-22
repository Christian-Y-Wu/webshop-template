'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LifeBuoy, RotateCcw } from 'lucide-react';
import { MediaImage } from '@/components/ui/media-image';
import { encodeCart } from '@/lib/cart-link';
import { readOrders, type PastOrder } from '@/lib/order-history';
import { cn, formatDate } from '@/lib/utils';

/** An order keeps the currency it was charged in, whatever the store uses now. */
function charged(order: PastOrder, amount = order.total) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: order.currency }).format(amount);
}

/** Orders placed from this browser; `children` while there are none. */
export function OrderList({ children }: { children: React.ReactNode }) {
  const [orders, setOrders] = useState<PastOrder[] | null>(null);
  useEffect(() => setOrders(readOrders()), []);

  if (!orders) return <div className="skeleton h-48 rounded-card" />;
  if (orders.length === 0) return children;

  return (
    <div className="space-y-5">
      <p className="text-sm text-ink-muted">Orders placed from this browser. The confirmation email has the full details.</p>
      {orders.map((order) => (
        <div key={order.reference} className="overflow-hidden rounded-card border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-muted/50 px-5 py-4 text-sm">
            <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-1">
              <span className="max-w-[16rem] truncate font-medium text-ink">{order.reference}</span>
              <span className="text-ink-muted">{formatDate(order.placedAt)}</span>
              <span className="font-medium text-ink">{charged(order)}</span>
            </div>
            <span className={cn('badge', order.status === 'Paid' ? 'bg-success/12 text-success' : 'bg-highlight/25 text-ink')}>
              {order.status}
            </span>
          </div>
          <ul className="divide-y divide-line px-5">
            {order.lines.map((line) => (
              <li key={line.id} className="flex items-center gap-4 py-4">
                <div className="relative h-16 w-14 shrink-0 overflow-hidden rounded-lg">
                  <MediaImage seed={line.image.seed} src={line.image.src} alt="" monogram={false} sizes="56px" />
                </div>
                <div className="min-w-0 flex-1">
                  <Link href={`/products/${line.slug}`} className="text-sm font-medium text-ink hover:text-accent">
                    {line.quantity > 1 && `${line.quantity} × `}
                    {line.title}
                  </Link>
                  <p className="text-xs text-ink-muted">{[line.color, line.size].filter(Boolean).join(' · ')}</p>
                </div>
                <span className="text-sm text-ink-soft">{charged(order, line.price * line.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3 border-t border-line px-5 py-4">
            <Link href={`/cart?items=${encodeCart(order.lines)}`} className="btn-outline gap-2 px-4 py-2 text-sm">
              <RotateCcw size={15} aria-hidden /> Order again
            </Link>
            <Link href="/pages/contact" className="btn-ghost gap-2 px-4 py-2 text-sm">
              <LifeBuoy size={15} aria-hidden /> Help or return
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
