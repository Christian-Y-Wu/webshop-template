import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { WithdrawalForm, WithdrawalHeading } from '@/components/account/withdrawal-form';
import { siteConfig } from '@/config/site';
import { buildMetadata } from '@/lib/seo';

/* The withdrawal function EU law asks of a web shop since 19 June 2026 — see
   src/app/api/withdrawal/route.ts. Switched off under Features if you don't
   sell to consumers in the EU. */

export const metadata: Metadata = buildMetadata({
  title: 'Withdraw from contract',
  description: `Withdraw from a purchase at ${siteConfig.name}. You get a receipt by email.`,
  path: '/pages/withdraw',
});

export default function WithdrawPage() {
  if (!siteConfig.features.withdrawalForm) notFound();
  return (
    <div className="container-page py-10 lg:py-16">
      <div className="mx-auto max-w-prose">
        <WithdrawalHeading />
        <WithdrawalForm />
      </div>
    </div>
  );
}
