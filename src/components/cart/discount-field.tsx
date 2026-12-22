'use client';

import { useEffect, useId, useState } from 'react';
import { Tag, X } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import type { CurrencyConfig } from '@/config/site';
import { findDiscount } from '@/lib/discounts';
import { formatMoney } from '@/lib/utils';

/**
 * The discount-code box. One code for the whole store: apply it in the drawer
 * and it is still there on the cart page and at checkout.
 */
export function DiscountField({ currency }: { currency: CurrencyConfig }) {
  const { discountCode, setDiscountCode, totals, t } = useStore();
  const [draft, setDraft] = useState(discountCode);
  const messageId = useId();

  // A code can also arrive from a link (?code=…) or from another tab.
  useEffect(() => setDraft(discountCode), [discountCode]);

  const problem = discountCode ? totals.discountProblem : undefined;

  return (
    <div>
      {/* Not a <form>: at checkout this sits inside one. */}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Tag size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" aria-hidden />
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              setDiscountCode(draft);
            }}
            placeholder={t('cart.discountCode')}
            aria-label={t('cart.discountCode')}
            aria-invalid={Boolean(problem)}
            aria-describedby={discountCode ? messageId : undefined}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            maxLength={60}
            className="input pl-9"
          />
        </div>
        <button type="button" onClick={() => setDiscountCode(draft)} className="btn-outline px-5">
          {t('cart.apply')}
        </button>
      </div>
      <div id={messageId} role="status">
        {totals.discountCode && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-success">
            ✓ {totals.discountDescription || totals.discountCode}
            <button
              type="button"
              onClick={() => setDiscountCode('')}
              className="rounded-full p-0.5 text-ink-muted hover:text-ink"
              aria-label={t('code.remove')}
            >
              <X size={13} />
            </button>
          </p>
        )}
        {problem && (
          <p className="mt-2 text-xs text-sale">
            {t(`code.${problem}`, {
              code: discountCode,
              amount: formatMoney(findDiscount(discountCode)?.minSubtotal ?? 0, currency),
            })}
          </p>
        )}
      </div>
    </div>
  );
}
