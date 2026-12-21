import type { Metadata } from 'next';
import { buildMetadata } from '@/lib/seo';
import { AccountShell } from '@/components/account/account-shell';
import { ProfileSettings } from '@/components/account/profile-settings';

export const metadata: Metadata = buildMetadata({ title: 'Settings', path: '/account/settings', noIndex: true });

export default function SettingsPage() {
  return (
    <AccountShell title="Profile settings" description="Your personal details.">
      <ProfileSettings />
    </AccountShell>
  );
}
