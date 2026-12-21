import type { Metadata } from 'next';
import { buildMetadata } from '@/lib/seo';
import { AccountShell } from '@/components/account/account-shell';
import { SavedAddressCard } from '@/components/account/saved-address-card';

export const metadata: Metadata = buildMetadata({ title: 'Addresses', path: '/account/addresses', noIndex: true });

export default function AddressesPage() {
  return (
    <AccountShell title="Saved address" description="Kept on this device only, to fill in checkout.">
      <SavedAddressCard />
    </AccountShell>
  );
}
