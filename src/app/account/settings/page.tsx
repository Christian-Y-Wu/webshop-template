import type { Metadata } from 'next';
import { AccountShell } from '@/components/account/account-shell';
import { SettingsPanel } from '@/components/account/settings-panel';
import { buildMetadata } from '@/lib/seo';

export const metadata: Metadata = buildMetadata({ title: 'Settings', path: '/account/settings', noIndex: true });

export default function SettingsPage() {
  return (
    <AccountShell title="Settings" description="Your name, and the way out.">
      <SettingsPanel />
    </AccountShell>
  );
}
