'use client';

import { siteConfig } from '@/config/site';
import { cn } from '@/lib/utils';

/** Wallets Stripe's hosted page really offers. */
const WALLETS = ['Apple Pay', 'Google Pay', 'Link'];

/** Wallet checkout needs a provider whose own page offers wallets *and*
 *  collects the delivery address — that's Stripe. Demo mode shows the row so
 *  the design can be judged. Switched off under Payments & checkout. */
export const expressAvailable =
  siteConfig.checkout.expressCheckout && ['stripe', 'demo'].includes(siteConfig.checkout.provider);

export function ExpressCheckout({
  onSelect,
  disabled,
  className,
}: {
  onSelect: () => void;
  disabled?: boolean;
  className?: string;
}) {
  if (!expressAvailable) return null;
  return (
    <div className={className}>
      <p className="mb-2 text-center text-[11px] uppercase tracking-widest text-ink-muted">Express checkout</p>
      <div className="grid grid-cols-3 gap-2">
        {WALLETS.map((wallet) => (
          <button
            key={wallet}
            type="button"
            onClick={onSelect}
            disabled={disabled}
            className={cn(
              'flex h-11 items-center justify-center rounded-xl border border-line bg-surface text-xs font-semibold text-ink-soft transition-colors hover:border-ink disabled:opacity-60 sm:text-sm',
            )}
          >
            {wallet}
          </button>
        ))}
      </div>
    </div>
  );
}
