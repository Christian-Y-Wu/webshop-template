'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, Gift, Lock, ShieldCheck, Truck } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { MediaImage } from '@/components/ui/media-image';
import { PaymentIcons } from '@/components/ui/payment-icons';
import { DiscountField } from '@/components/cart/discount-field';
import { ExpressCheckout, expressAvailable } from '@/components/cart/express-checkout';
import { REGION_REQUIRED } from '@/config/countries';
import { baseCurrency, siteConfig } from '@/config/site';
import { PAYMENT_PROVIDER_CATALOG } from '@/config/settings-schema';
import { analytics } from '@/lib/analytics';
import { cn, formatMoney } from '@/lib/utils';
import {
  emptyCustomer,
  needsPostalCode,
  parseCustomer,
  shippingCountries,
  type CustomerDetails,
  type CustomerErrors,
  type CustomerField,
} from '@/lib/customer';
import { parkOrder, recordOrder } from '@/lib/order-history';
import { forgetAddress, readAddress, saveAddress } from '@/lib/saved-address';

/** What the buyer is told about paying, per configured provider. */
const PAYMENT_NOTE: Record<string, string> = {
  stripe: 'Payment is processed securely by Stripe — you’ll be redirected to complete your purchase.',
  paypal: 'You’ll be redirected to PayPal to approve the payment, then straight back here.',
  mollie: 'You’ll be redirected to Mollie to pay by card, iDEAL, Bancontact or bank transfer.',
  paymentLink: 'You’ll be taken to our secure checkout page to complete the payment.',
  invoice: 'Place your order now and pay by bank transfer — we’ll send the details with your confirmation.',
  demo: 'This store is still in demo mode, so no payment is taken and no order is placed.',
};

interface PlacedOrder {
  reference: string;
  instructions: string;
  delivered: boolean;
}

export function CheckoutPageContent() {
  const { lines, subtotal, totals, hydrated, clearCart } = useStore();
  // Checkout always charges (and displays) in the store's base currency,
  // never the shopper's display currency.
  const currency = baseCurrency;
  const provider = siteConfig.checkout.provider;
  const providerMeta = PAYMENT_PROVIDER_CATALOG.find((p) => p.value === provider);

  const [customer, setCustomer] = useState<CustomerDetails>(emptyCustomer);
  const [errors, setErrors] = useState<CustomerErrors>({});
  const [remember, setRemember] = useState(false);
  const [newsletter, setNewsletter] = useState(false);
  const [loading, setLoading] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const needsShipping = lines.some((l) => !l.digital);
  // A payment link collects contact and address on its own page.
  const collectDetails = provider !== 'paymentLink';
  // Exactly the formula the server re-runs before charging anything, so the
  // number on the button is always the number the buyer pays.
  const { shipping, discountAmount, tax, taxIncluded, total } = totals;

  useEffect(() => {
    const saved = readAddress();
    if (saved) {
      setCustomer((c) => ({ ...c, ...saved, note: '' }));
      setRemember(true);
    }
    if (new URLSearchParams(window.location.search).get('payment') === 'failed') {
      setPayError('That payment didn’t go through and you haven’t been charged. Please try again.');
    }
  }, []);

  // Country names in the visitor's language. Only built once the cart has
  // loaded, since server and browser may spell a few of them differently.
  const countries = useMemo(() => {
    if (!hydrated) return [];
    const names = new Intl.DisplayNames(undefined, { type: 'region' });
    return shippingCountries()
      .map((code) => ({ code, name: names.of(code) ?? code }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [hydrated]);

  const set = (field: CustomerField) => (value: string) => {
    setCustomer((c) => ({ ...c, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  function showErrors(found: CustomerErrors) {
    setErrors(found);
    const first = (Object.keys(emptyCustomer()) as CustomerField[]).find((k) => found[k]);
    if (first) formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
  }

  async function handlePay(express = false) {
    if (loading) return;
    setPayError(null);
    if (collectDetails && !express) {
      const { errors: found } = parseCustomer(customer, { address: needsShipping });
      if (Object.keys(found).length > 0) return showErrors(found);
      if (remember) saveAddress(customer);
      else forgetAddress();
    }
    setLoading(true);

    // Recorded before the redirect to the payment provider: pairing this with
    // `purchase` on the success page is what makes drop-off measurable.
    analytics.beginCheckout(
      total,
      lines.reduce((sum, l) => sum + l.quantity, 0),
      totals.discountCode,
    );
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // Which products and how many. Prices are the server's business.
          lines: lines.map((l) => ({
            productId: l.productId,
            color: l.color,
            size: l.size,
            quantity: l.quantity,
            giftWrap: l.giftWrap,
          })),
          discountCode: totals.discountCode,
          expectedTotal: total,
          customer,
          express,
        }),
      });
      const data = await res.json();

      if (data.url || data.placed) {
        if (newsletter && customer.email) {
          // `keepalive` lets it finish while the page navigates away.
          void fetch('/api/newsletter', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: customer.email, source: 'checkout' }),
            keepalive: true,
          }).catch(() => undefined);
        }
      }
      if (data.url) {
        parkOrder({ lines, total, currency: currency.code });
        window.location.href = data.url;
        return;
      }
      if (data.placed) {
        recordOrder({
          reference: data.reference,
          placedAt: new Date().toISOString(),
          lines,
          total,
          currency: currency.code,
          status: total > 0 ? 'Awaiting payment' : 'Paid',
        });
        setPlaced({ reference: data.reference, instructions: data.instructions, delivered: data.delivered });
        clearCart();
        window.scrollTo({ top: 0 });
        return;
      }
      if (data.error === 'not_configured') {
        setPayError(
          data.reason === 'demo'
            ? 'This store is in demo mode — no payment was taken. Pick a payment provider in the Admin Studio to go live.'
            : `Payments aren’t finished being set up${
                data.missing?.length ? ` (missing ${data.missing.join(', ')})` : ''
              }. Please get in touch and we’ll take your order directly.`,
        );
        return;
      }
      if (data.fields) showErrors(data.fields);
      setPayError(data.message ?? 'Something went wrong placing your order. Please try again.');
    } catch {
      setPayError('Something went wrong placing your order. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  // Invoice / bank-transfer orders never leave the site, so the confirmation
  // has to live here rather than on the post-redirect success page.
  if (placed) {
    return (
      <div className="container-page max-w-xl py-24 text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-success/10 text-success">
          <Check size={26} />
        </span>
        <h1 className="mt-6 font-serif text-3xl">Order received</h1>
        <p className="mt-3 text-ink-soft">
          Thank you — your reference is <strong className="text-ink">{placed.reference}</strong>.
        </p>
        {placed.instructions && (
          <p className="mt-6 whitespace-pre-wrap rounded-card border border-line bg-surface p-5 text-left text-sm text-ink-soft">
            {placed.instructions}
          </p>
        )}
        <p className="mt-6 text-xs text-ink-muted">
          {placed.delivered
            ? 'We’ve got your order and will confirm by email shortly.'
            : `Please quote your reference when you pay, or contact us at ${siteConfig.email}.`}
        </p>
        <Link href="/collections/all" className="btn-outline mt-8">
          Continue shopping
        </Link>
      </div>
    );
  }

  if (hydrated && lines.length === 0) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="font-serif text-3xl">Your cart is empty</h1>
        <p className="mt-3 text-ink-soft">Add something before heading to checkout.</p>
        <Link href="/collections/all" className="btn-primary mt-8">
          Start shopping
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-surface lg:bg-[linear-gradient(to_right,rgb(var(--color-surface))_50%,rgb(var(--color-canvas))_50%)]">
      <div className="mx-auto grid max-w-6xl lg:grid-cols-2">
        {/* Form side */}
        <div className="px-5 py-8 sm:px-10 lg:py-12">
          <div className="mx-auto max-w-lg">
            <div className="flex items-center justify-between">
              <h1 className="font-serif text-2xl">Checkout</h1>
              <Link href="/cart" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
                <ChevronLeft size={15} /> Back to cart
              </Link>
            </div>

            {/* Express — wallets the provider offers on its own hosted page,
                which also collects the address. Payments & checkout. */}
            {expressAvailable && (
              <>
                <ExpressCheckout className="mt-8" onSelect={() => handlePay(true)} disabled={loading} />
                <div className="my-6 flex items-center gap-4 text-xs text-ink-muted">
                  <span className="h-px flex-1 bg-line" /> or fill in your details <span className="h-px flex-1 bg-line" />
                </div>
              </>
            )}

            <form
              ref={formRef}
              noValidate
              className="mt-8 space-y-8"
              onSubmit={(e) => {
                e.preventDefault();
                void handlePay();
              }}
            >
              {collectDetails && (
                <fieldset>
                  <legend className="mb-3 font-serif text-lg">Contact</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <CheckoutInput name="email" label="Email" type="email" autoComplete="email" className="sm:col-span-2" value={customer.email} error={errors.email} onChange={set('email')} />
                    <CheckoutInput name="firstName" label="First name" autoComplete="given-name" value={customer.firstName} error={errors.firstName} onChange={set('firstName')} />
                    <CheckoutInput name="lastName" label="Last name" autoComplete="family-name" value={customer.lastName} error={errors.lastName} onChange={set('lastName')} />
                    <CheckoutInput name="phone" label="Phone (optional, for the courier)" type="tel" autoComplete="tel" className="sm:col-span-2" value={customer.phone} error={errors.phone} onChange={set('phone')} />
                  </div>
                  {/* Unticked by default: a pre-ticked box isn't consent. */}
                  <Checkbox checked={newsletter} onChange={setNewsletter}>
                    Email me with news and offers
                  </Checkbox>
                </fieldset>
              )}

              {collectDetails && needsShipping && (
                <fieldset>
                  <legend className="mb-3 font-serif text-lg">Delivery</legend>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block sm:col-span-2">
                      <span className="mb-1.5 block text-xs font-medium text-ink-soft">Country</span>
                      <select
                        name="country"
                        autoComplete="country"
                        className="input"
                        value={customer.country}
                        aria-invalid={Boolean(errors.country)}
                        onChange={(e) => set('country')(e.target.value)}
                      >
                        {countries.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      {errors.country && <span className="mt-1 block text-xs text-sale">{errors.country}</span>}
                    </label>
                    <CheckoutInput name="address" label="Street and number" autoComplete="address-line1" className="sm:col-span-2" value={customer.address} error={errors.address} onChange={set('address')} />
                    <CheckoutInput name="address2" label="Apartment, floor, etc. (optional)" autoComplete="address-line2" className="sm:col-span-2" value={customer.address2} error={errors.address2} onChange={set('address2')} />
                    <CheckoutInput name="postalCode" label={needsPostalCode(customer.country) ? 'Postal code' : 'Postal code (optional)'} autoComplete="postal-code" value={customer.postalCode} error={errors.postalCode} onChange={set('postalCode')} />
                    <CheckoutInput name="city" label="City" autoComplete="address-level2" value={customer.city} error={errors.city} onChange={set('city')} />
                    {REGION_REQUIRED.has(customer.country) && (
                      <CheckoutInput name="region" label="State or province" autoComplete="address-level1" className="sm:col-span-2" value={customer.region} error={errors.region} onChange={set('region')} />
                    )}
                    <label className="block sm:col-span-2">
                      <span className="mb-1.5 block text-xs font-medium text-ink-soft">Delivery note or gift message (optional)</span>
                      <textarea name="note" rows={2} maxLength={500} className="input resize-y" value={customer.note} onChange={(e) => set('note')(e.target.value)} />
                    </label>
                  </div>
                  <Checkbox checked={remember} onChange={setRemember}>
                    Remember these details on this device
                  </Checkbox>
                </fieldset>
              )}

              <fieldset>
                <legend className="mb-3 font-serif text-lg">Payment</legend>
                <div className="rounded-xl border border-line bg-canvas p-4 text-sm text-ink-muted">
                  <p className="flex items-center gap-2">
                    <Lock size={14} className="shrink-0" />
                    {PAYMENT_NOTE[provider] ?? providerMeta?.description}
                  </p>
                </div>
              </fieldset>

              <button type="submit" disabled={loading} className="btn-accent w-full py-4 text-base disabled:opacity-70">
                <Lock size={16} />
                {loading
                  ? provider === 'invoice'
                    ? 'Placing your order…'
                    : 'Redirecting…'
                  : provider === 'invoice'
                    ? `Place order · ${formatMoney(total, currency)}`
                    : `Pay ${formatMoney(total, currency)}`}
              </button>
              {payError && (
                <p role="alert" className="rounded-xl bg-surface-muted p-3 text-center text-xs text-ink-soft">{payError}</p>
              )}
              <p className="flex items-center justify-center gap-1.5 text-xs text-ink-muted">
                <ShieldCheck size={13} /> All transactions are secure and encrypted.
              </p>
            </form>
          </div>
        </div>

        {/* Summary side */}
        <aside className="border-t border-line bg-canvas px-5 py-8 sm:px-10 lg:border-l lg:border-t-0 lg:py-12">
          <div className="mx-auto max-w-md lg:sticky lg:top-12">
            <ul className="space-y-4">
              {lines.map((line) => (
                <li key={line.id} className="flex items-center gap-4">
                  <div className="relative h-16 w-14 shrink-0 overflow-hidden rounded-lg">
                    <MediaImage seed={line.image.seed} src={line.image.src} alt={line.image.alt} monogram={false} sizes="56px" />
                    <span className="absolute right-0 top-0 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[11px] font-medium text-canvas">
                      {line.quantity}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{line.title}</p>
                    <p className="text-xs text-ink-muted">{[line.color, line.size].filter(Boolean).join(' · ')}</p>
                  </div>
                  <span className="text-sm font-medium">{formatMoney(line.price * line.quantity, currency)}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6">
              <DiscountField />
            </div>

            <dl className="mt-6 space-y-2.5 border-t border-line pt-6 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-soft">Subtotal</dt>
                <dd className="font-medium">{formatMoney(subtotal, currency)}</dd>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-success">
                  <dt>{totals.discountDescription}</dt>
                  <dd className="font-medium">-{formatMoney(discountAmount, currency)}</dd>
                </div>
              )}
              <div className="flex justify-between">
                <dt className="flex items-center gap-1.5 text-ink-soft">
                  <Truck size={14} /> Shipping
                </dt>
                <dd className="font-medium">{shipping === 0 ? 'Free' : formatMoney(shipping, currency)}</dd>
              </div>
              {lines.some((l) => l.giftWrap) && (
                <p className="text-xs text-ink-muted">Subtotal includes gift wrapping.</p>
              )}
              {tax > 0 && (
                <div className="flex justify-between">
                  <dt className="text-ink-soft">{taxIncluded ? 'Tax (included)' : 'Estimated tax'}</dt>
                  <dd className={taxIncluded ? 'text-ink-muted' : 'font-medium'}>{formatMoney(tax, currency)}</dd>
                </div>
              )}
            </dl>
            <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
              <span className="font-medium">Total</span>
              <span className="font-serif text-2xl">{formatMoney(total, currency)}</span>
            </div>

            <div className="mt-6 flex items-center justify-between rounded-xl bg-surface-muted p-3 text-xs text-ink-soft">
              {siteConfig.features.giftWrap ? (
                <span className="inline-flex items-center gap-1.5">
                  <Gift size={14} className="text-accent" /> Gift wrapping {formatMoney(siteConfig.giftWrapPrice, currency)} / item
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-accent" /> {siteConfig.trust.guaranteeDays}-day returns
                </span>
              )}
              <PaymentIcons methods={siteConfig.payments.slice(0, 4)} />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

function CheckoutInput({
  label,
  error,
  onChange,
  className,
  ...props
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> & {
  label: string;
  error?: string;
  onChange: (value: string) => void;
}) {
  const errorId = `${props.name}-error`;
  return (
    <label className={cn('block', className)}>
      <span className="mb-1.5 block text-xs font-medium text-ink-soft">{label}</span>
      <input
        {...props}
        className={cn('input', error && 'border-sale')}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error && (
        <span id={errorId} className="mt-1 block text-xs text-sale">
          {error}
        </span>
      )}
    </label>
  );
}

function Checkbox({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="mt-3 flex items-center gap-2 text-sm text-ink-soft">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 accent-[rgb(var(--color-accent))]"
      />
      {children}
    </label>
  );
}
