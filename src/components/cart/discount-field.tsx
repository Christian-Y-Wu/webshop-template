'use client';

import { useState } from 'react';
import { Tag, X } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { siteConfig } from '@/config/site';
import { checkDiscount, findDiscount } from '@/lib/discounts';
import { formatMoney } from '@/lib/utils';

/** The one discount-code box, shared by the drawer, the cart and checkout.
 *  The code itself lives in the store, so entering it once is enough. */
export function DiscountField() {
  const { subtotal, discountCode, applyDiscountCode, removeDiscountCode, currency } = useStore();
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  if (siteConfig.discountCodes.length === 0) return null;

  if (discountCode) {
    const check = checkDiscount(discountCode, subtotal);
    const minimum = !check.ok && check.reason === 'minimum' ? check.minimum : null;
    return (
      <div className="flex items-start justify-between gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-sm">
        <p className="flex min-w-0 items-start gap-2">
          <Tag size={15} className="mt-0.5 shrink-0 text-accent" />
          <span>
            <strong className="font-medium text-ink">{discountCode}</strong>
            <span role="status" className={`block text-xs ${minimum === null ? 'text-success' : 'text-ink-muted'}`}>
              {minimum === null
                ? findDiscount(discountCode)?.description
                : `Add ${formatMoney(minimum - subtotal, currency)} more to use this code.`}
            </span>
          </span>
        </p>
        <button
          type="button"
          onClick={removeDiscountCode}
          className="-m-1 p-1 text-ink-muted hover:text-ink"
          aria-label={`Remove discount code ${discountCode}`}
        >
          <X size={16} />
        </button>
      </div>
    );
  }

  function apply() {
    if (!input.trim()) return;
    const check = applyDiscountCode(input);
    if (check.ok || check.reason === 'minimum') {
      setInput('');
      setError('');
    } else {
      setError(check.reason === 'expired' ? `“${input}” has expired.` : `“${input}” isn’t a valid code.`);
    }
  }

  return (
    <div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Tag size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setError('');
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              // Inside the checkout form, Enter here must not place the order.
              e.preventDefault();
              apply();
            }}
            placeholder="Discount code"
            aria-label="Discount code"
            aria-invalid={Boolean(error)}
            autoCapitalize="characters"
            className="input pl-9"
          />
        </div>
        <button type="button" onClick={apply} className="btn-outline px-5">
          Apply
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-sale">
          {error}
        </p>
      )}
    </div>
  );
}
