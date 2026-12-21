'use client';

import Link from 'next/link';
import { ArrowRight, Clock, Heart, MapPin, Package } from 'lucide-react';
import { AccountShell } from '@/components/account/account-shell';
import { useAuth } from '@/components/providers/auth-provider';
import { useStore } from '@/components/providers/store-provider';
import { useOrders } from '@/components/account/use-orders';
import { useEffect, useState } from 'react';
import { formatDate } from '@/lib/utils';
import { readAddress } from '@/lib/saved-address';

/**
 * Account dashboard. Everything here is real but local: orders placed, items
 * saved and the address remembered in this browser (the template has no order
 * backend — see src/lib/order-history.ts).
 */
export function AccountDashboard() {
  const { user } = useAuth();
  const { wishlist, hydrated } = useStore();
  const orders = useOrders();
  const [hasAddress, setHasAddress] = useState(false);
  useEffect(() => setHasAddress(readAddress() !== null), []);
  const latest = orders?.[0];

  const stats = [
    { label: 'Total orders', value: orders ? String(orders.length) : '…', icon: Package },
    {
      label: 'Awaiting payment',
      value: orders ? String(orders.filter((o) => o.status === 'Awaiting payment').length) : '…',
      icon: Clock,
    },
    { label: 'Wishlist items', value: hydrated ? String(wishlist.length) : '…', icon: Heart },
    { label: 'Saved addresses', value: hasAddress ? '1' : '0', icon: MapPin },
  ];

  return (
    <AccountShell
      title={user ? `Hello, ${user.firstName} 👋` : 'Hello 👋'}
      description="Welcome back to your account."
    >
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-card border border-line bg-surface p-5">
            <s.icon size={20} className="text-accent" />
            <p className="mt-3 font-serif text-2xl">{s.value}</p>
            <p className="text-xs text-ink-muted">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="mt-8 rounded-card border border-line bg-surface p-6">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-xl">Orders</h2>
          <Link
            href="/account/orders"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-ink link-underline"
          >
            View all <ArrowRight size={15} />
          </Link>
        </div>
        <p className="mt-4 rounded-xl bg-surface-muted p-4 text-sm text-ink-soft">
          {latest
            ? `Your latest order, ${latest.reference}, was placed on ${formatDate(latest.placedAt)}.`
            : 'You haven’t ordered anything from this browser yet.'}
        </p>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Link
          href="/account/addresses"
          className="group flex items-center justify-between rounded-card border border-line bg-surface p-5 hover:border-ink"
        >
          <div>
            <p className="font-medium text-ink">Manage addresses</p>
            <p className="text-sm text-ink-muted">Update your shipping details</p>
          </div>
          <ArrowRight size={18} className="text-ink-muted transition-transform group-hover:translate-x-1" />
        </Link>
        <Link
          href="/account/settings"
          className="group flex items-center justify-between rounded-card border border-line bg-surface p-5 hover:border-ink"
        >
          <div>
            <p className="font-medium text-ink">Profile settings</p>
            <p className="text-sm text-ink-muted">Your name and account</p>
          </div>
          <ArrowRight size={18} className="text-ink-muted transition-transform group-hover:translate-x-1" />
        </Link>
      </div>
    </AccountShell>
  );
}
