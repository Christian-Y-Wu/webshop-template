import type { Metadata } from 'next';
import { buildMetadata } from '@/lib/seo';
import { AccountShell } from '@/components/account/account-shell';
import { OrderList } from '@/components/account/order-list';

export const metadata: Metadata = buildMetadata({ title: 'Orders', path: '/account/orders', noIndex: true });

export default function OrdersPage() {
  return (
    <AccountShell title="Order history" description="What you’ve ordered from this browser.">
      <OrderList />
    </AccountShell>
  );
}
