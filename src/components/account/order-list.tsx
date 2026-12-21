'use client';

import Link from 'next/link';
import { LifeBuoy, Package, RotateCcw } from 'lucide-react';
import { useOrders } from '@/components/account/use-orders';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { MediaImage } from '@/components/ui/media-image';
import { getProductById } from '@/lib/data/products';
import type { PastOrder } from '@/lib/order-history';
import { cn, formatDate } from '@/lib/utils';

/** An order keeps the currency it was charged in, whatever the store uses now. */
function charged(order: PastOrder, amount = order.total) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: order.currency }).format(amount);
}

export function OrderList() {
  const orders = useOrders();
  const { addLine } = useStore();
  const { toast, openOverlay } = useUI();

  if (!orders) return <div className="skeleton h-48 rounded-card" />;

  if (orders.length === 0) {
    return (
      <div className="rounded-card border border-dashed border-line py-14 text-center">
        <Package size={28} className="mx-auto text-ink-muted" />
        <p className="mt-4 font-medium text-ink">No orders yet</p>
        <p className="mt-1 text-sm text-ink-muted">Orders you place from this browser show up here.</p>
        <Link href="/collections/all" className="btn-primary mt-6">
          Start shopping
        </Link>
      </div>
    );
  }

  function reorder(order: PastOrder) {
    let added = 0;
    for (const line of order.lines) {
      const product = getProductById(line.productId);
      const available =
        product && product.stock > 0 && (!product.sizes?.length || product.sizes.includes(line.size ?? ''));
      if (!available) continue;
      addLine({ product, color: line.color, size: line.size, quantity: line.quantity });
      added += 1;
    }
    if (added === 0) {
      toast({ title: 'Nothing to reorder', description: 'These items are no longer available.' });
      return;
    }
    if (added < order.lines.length) {
      toast({ title: 'Some items are no longer available', description: `Added ${added} of ${order.lines.length}.` });
    }
    openOverlay('cart');
  }

  return (
    <div className="space-y-5">
      {orders.map((order) => (
        <div key={order.reference} className="overflow-hidden rounded-card border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-muted/50 px-5 py-4">
            <div className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-1 text-sm">
              <span className="max-w-[16rem] truncate font-medium text-ink" title={order.reference}>
                {order.reference}
              </span>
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
                <Link href={`/products/${line.slug}`} className="relative h-16 w-14 shrink-0 overflow-hidden rounded-lg">
                  <MediaImage seed={line.image.seed} src={line.image.src} alt={line.image.alt} monogram={false} sizes="56px" />
                </Link>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink">{line.title}</p>
                  <p className="text-xs text-ink-muted">
                    {[line.color, line.size, `Qty ${line.quantity}`].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <span className="text-sm text-ink-soft">{charged(order, line.price * line.quantity)}</span>
              </li>
            ))}
          </ul>

          <div className="flex flex-wrap gap-3 border-t border-line px-5 py-4">
            <button type="button" onClick={() => reorder(order)} className="btn-outline gap-2 px-4 py-2 text-sm">
              <RotateCcw size={15} /> Reorder
            </button>
            <Link href="/pages/contact" className="btn-ghost gap-2 px-4 py-2 text-sm">
              <LifeBuoy size={15} /> Help or return
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
