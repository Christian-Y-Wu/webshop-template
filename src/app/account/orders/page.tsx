import type { Metadata } from 'next';
import Link from 'next/link';
import { Mail, RotateCcw } from 'lucide-react';
import { OrderList } from '@/components/account/order-list';
import { AccountShell } from '@/components/account/account-shell';
import { MediaImage } from '@/components/ui/media-image';
import { siteConfig } from '@/config/site';
import { encodeCart } from '@/lib/cart-link';
import { getProduct, priceFor } from '@/lib/data/products';
import { baseCurrency, formatMoney } from '@/lib/utils';
import { buildMetadata } from '@/lib/seo';

export const metadata: Metadata = buildMetadata({ title: 'Orders', path: '/account/orders', noIndex: true });

/* ==========================================================================
   ORDERS — the store keeps none (they live at your payment provider and in
   your inbox), so the list is of orders placed from this browser, and
   directions when there are none. In demo mode
   the page shows what it looks like with orders in it, and says they're samples.
   ========================================================================== */

const SAMPLES = [
  {
    id: 'SAMPLE-2',
    date: 'June 24, 2026',
    status: 'In transit',
    tone: 'bg-highlight/25 text-ink',
    items: [
      { slug: 'aria-merino-sweater', color: 'Oat', size: 'M', quantity: 1 },
      { slug: 'lumen-soy-candle', color: undefined, size: undefined, quantity: 2 },
    ],
  },
  {
    id: 'SAMPLE-1',
    date: 'May 11, 2026',
    status: 'Delivered',
    tone: 'bg-success/12 text-success',
    items: [{ slug: 'terra-stoneware-vase', color: undefined, size: undefined, quantity: 1 }],
  },
];

export default function OrdersPage() {
  if (siteConfig.checkout.provider !== 'demo') {
    return (
      <AccountShell title="Orders" description="Everything about an order is in its confirmation email.">
        <OrderList>
        <div className="rounded-card border border-line bg-surface p-6">
          <p className="flex items-start gap-3 text-ink-soft">
            <Mail size={20} className="mt-0.5 shrink-0 text-accent" aria-hidden />
            Look for the email with your order number. Can’t find it, or want to know where your parcel is? Write to us
            and we’ll look it up.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/pages/contact" className="btn-primary">Contact us</Link>
            {siteConfig.features.withdrawalForm && (
              <Link href="/pages/withdraw" className="btn-outline">Withdraw from a purchase</Link>
            )}
          </div>
        </div>
        </OrderList>
      </AccountShell>
    );
  }

  const orders = SAMPLES.map((order) => {
    const items = order.items.flatMap((i) => {
      const product = getProduct(i.slug);
      return product ? [{ ...i, product }] : [];
    });
    return { ...order, items, total: items.reduce((sum, i) => sum + priceFor(i.product, i.size) * i.quantity, 0) };
  }).filter((order) => order.items.length > 0);

  return (
    <AccountShell title="Orders" description="Sample orders: this store is in demo mode.">
      <div className="space-y-5">
        {orders.map((order) => (
          <div key={order.id} className="overflow-hidden rounded-card border border-line bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-muted/50 px-5 py-4 text-sm">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                <span className="font-medium text-ink">{order.id}</span>
                <span className="text-ink-muted">{order.date}</span>
                <span className="font-medium text-ink">{formatMoney(order.total, baseCurrency)}</span>
              </div>
              <span className={`badge ${order.tone}`}>{order.status}</span>
            </div>
            <ul className="divide-y divide-line px-5">
              {order.items.map(({ product, color, size, quantity }) => (
                <li key={product.id} className="flex items-center gap-4 py-4">
                  <div className="relative h-16 w-14 shrink-0 overflow-hidden rounded-lg">
                    <MediaImage
                      seed={product.images[0].seed}
                      src={product.images[0].src}
                      alt=""
                      monogram={false}
                      sizes="56px"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <Link href={`/products/${product.slug}`} className="text-sm font-medium text-ink hover:text-accent">
                      {quantity > 1 && `${quantity} × `}
                      {product.title}
                    </Link>
                    <p className="text-xs text-ink-muted">{[color, size].filter(Boolean).join(' · ')}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="border-t border-line px-5 py-4">
              <Link
                href={`/cart?items=${encodeCart(order.items.map((i) => ({ ...i, slug: i.product.slug })))}`}
                className="btn-outline gap-2 px-4 py-2 text-sm"
              >
                <RotateCcw size={15} aria-hidden /> Order again
              </Link>
            </div>
          </div>
        ))}
      </div>
    </AccountShell>
  );
}
