import type { Metadata } from 'next';
import { AccountShell } from '@/components/account/account-shell';
import { AddressForm } from '@/components/account/address-form';
import { buildMetadata } from '@/lib/seo';

export const metadata: Metadata = buildMetadata({ title: 'Address', path: '/account/addresses', noIndex: true });

export default function AddressesPage() {
  return (
    <AccountShell title="Your address" description="Filled in for you at checkout.">
      <AddressForm />
    </AccountShell>
  );
}
