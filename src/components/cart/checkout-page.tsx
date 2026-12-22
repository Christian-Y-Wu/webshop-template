'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, ChevronDown, ChevronLeft, Lock, PauseCircle, Store, Truck } from 'lucide-react';
import { DiscountField } from '@/components/cart/discount-field';
import { GiftWrapToggle } from '@/components/cart/gift-wrap-toggle';
import { SummaryRows } from '@/components/cart/summary-rows';
import { useStore } from '@/components/providers/store-provider';
import { MediaImage } from '@/components/ui/media-image';
import { PaymentIcons } from '@/components/ui/payment-icons';
import { siteConfig } from '@/config/site';
import { analytics } from '@/lib/analytics';
import { countryOptions } from '@/lib/countries';
import type { TranslationKey } from '@/lib/i18n/dictionaries';
import { REGION_REQUIRED, parseCustomer, type CustomerField } from '@/lib/order/address';
import { parkOrder, recordOrder } from '@/lib/order-history';
import type { CartProblem } from '@/lib/order/price-cart';
import { computeTotals } from '@/lib/order-totals';
import { homeCountry, quoteShipping, shippableCountries, walletsAvailable, type DeliveryMethod } from '@/lib/shipping';
import {
  EMPTY_DETAILS,
  forgetDetails,
  parseDetails,
  readSavedDetails,
  saveDetails,
  type Details,
} from '@/lib/saved-details';
import { baseCurrency, cn, formatMoney } from '@/lib/utils';

interface PlacedOrder {
  reference: string;
  instructions: string;
  delivered: boolean;
}

const PROBLEM_KEYS: Record<CartProblem['code'], TranslationKey> = {
  unavailable: 'checkout.unavailable',
  option: 'checkout.option',
  sold_out: 'checkout.soldOut',
  limited: 'checkout.limited',
};

/* The form survives a trip to the payment page and back — a declined card
   shouldn't mean typing your address again. sessionStorage: gone with the tab. */
const DRAFT_KEY = 'aura:checkout';

function readDraft(): Partial<Details> {
  try {
    return parseDetails(window.sessionStorage.getItem(DRAFT_KEY));
  } catch {
    return {};
  }
}

export function clearCheckoutDraft() {
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // Nothing stored, nothing to clear.
  }
}

export function CheckoutPageContent() {
  const { lines, pricedLines, discountCode, hydrated, clearCart, locale, t } = useStore();
  const returned = useSearchParams().get('payment');
  // Checkout always charges (and displays) in the store's base currency,
  // never the shopper's illustrative display currency — see the note on
  // siteConfig.currencies and src/app/api/checkout/route.ts.
  const currency = baseCurrency;
  const { provider, storePickup, pickupInstructions, minimumOrder, paused, pausedMessage } = siteConfig.checkout;

  const [details, setDetails] = useState<Details>(EMPTY_DETAILS);
  const [wantsPickup, setWantsPickup] = useState(false);
  const [newsletter, setNewsletter] = useState(false);
  const [remember, setRemember] = useState(false);
  const [loading, setLoading] = useState(false);
  const [missing, setMissing] = useState<CustomerField[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  /** The server's total, once it has said ours is out of date. */
  const [newTotal, setNewTotal] = useState<number | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const saved = readSavedDetails();
    setRemember(Boolean(saved.email));
    setDetails((d) => ({ ...d, country: homeCountry(), ...saved, ...readDraft() }));
  }, []);

  const countries = useMemo(() => countryOptions(shippableCountries(), locale), [locale]);
  const digital = lines.length > 0 && lines.every((l) => l.digital);
  const method: DeliveryMethod = digital ? 'digital' : wantsPickup && storePickup ? 'pickup' : 'ship';

  // Exactly the formula the server re-runs before charging anything, so the
  // number on the button is always the number the buyer pays.
  const totals = useMemo(
    () => computeTotals(pricedLines, discountCode || undefined, { country: details.country || undefined, method }),
    [pricedLines, discountCode, details.country, method],
  );
  useEffect(() => setNewTotal(null), [totals]);
  const toPay = newTotal ?? totals.total;
  const estimate = quoteShipping(totals.subtotal, { country: details.country || undefined, method }).estimate;
  const money = (amount: number) => formatMoney(amount, currency);

  const set = (field: keyof Details) => (value: string) => {
    setDetails((d) => ({ ...d, [field]: value }));
    if (!missing.includes(field as CustomerField)) return;
    const left = missing.filter((f) => f !== field);
    setMissing(left);
    // The last one fixed: the notice has said what it had to.
    if (left.length === 0) setErrors([]);
  };

  function showMissing(fields: CustomerField[]) {
    setMissing(fields);
    setErrors([t('checkout.fixFields')]);
    // Take the buyer to the first field that needs them.
    requestAnimationFrame(() => {
      const first = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      first?.focus();
    });
  }

  function handlePay(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    const check = parseCustomer(details, method);
    if (check.missing.length > 0) return showMissing(check.missing);
    void pay();
  }

  /** `express`: with a wallet, whose own page asks who and where. */
  async function pay(express = false) {
    setLoading(true);
    setErrors([]);
    let leaving = false;
    // Recorded before the redirect to the payment provider: pairing this with
    // `purchase` on the success page is what makes drop-off measurable.
    analytics.beginCheckout(
      totals.total,
      lines.reduce((sum, l) => sum + l.quantity, 0),
      totals.discountCode,
    );
    try {
      window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(details));
    } catch {
      // Private mode: the form just won't be remembered.
    }
    if (!express) {
      if (remember) saveDetails(details);
      else forgetDetails();
    }
    const bought = { total: toPay, currency: siteConfig.defaultCurrency, lines };

    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          // What is being bought. Never what it costs: the server knows.
          lines: lines.map(({ productId, title, color, size, quantity, giftWrap }) => ({
            productId, title, color, size, quantity, giftWrap,
          })),
          customer: details,
          express,
          method,
          discountCode: totals.discountCode,
          expectedTotal: toPay,
          locale,
        }),
      });
      const data = await res.json();

      if ((data.url || data.placed) && newsletter && details.email) {
        // The order doesn't wait for it, and doesn't fail with it.
        void fetch('/api/newsletter', {
          method: 'POST',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: details.email, source: 'checkout' }),
        }).catch(() => undefined);
      }

      if (data.url) {
        leaving = true;
        // A payment link never reports back, so nothing would file it later.
        if (provider !== 'paymentLink') parkOrder(bought);
        window.location.assign(data.url);
        return;
      }
      if (data.placed) {
        analytics.purchase(data.reference, toPay);
        recordOrder({
          ...bought,
          reference: data.reference,
          placedAt: new Date().toISOString(),
          status: toPay > 0 ? 'Awaiting payment' : 'Paid',
        });
        setPlaced({ reference: data.reference, instructions: data.instructions, delivered: data.delivered });
        clearCheckoutDraft();
        clearCart();
        window.scrollTo({ top: 0 });
        return;
      }

      switch (data.error) {
        case 'missing_details':
          return showMissing(data.fields ?? []);
        case 'cart_changed':
          return setErrors(
            (data.problems as CartProblem[]).map((p) =>
              t(PROBLEM_KEYS[p.code], { title: p.title, n: p.available ?? 0 }),
            ),
          );
        case 'total_changed':
          setNewTotal(data.total);
          return setErrors([t('checkout.totalChanged', { amount: money(data.total) })]);
        case 'below_minimum':
          return setErrors([t('checkout.minimum', { amount: money(data.minimum) })]);
        case 'paused':
          return setErrors([data.message || t('checkout.paused')]);
        case 'rate_limited':
          return setErrors([t('checkout.tooMany')]);
        case 'not_configured':
          return setErrors([
            data.reason === 'demo'
              ? t('checkout.demo')
              : t('checkout.notReady', { email: siteConfig.email }) +
                (data.missing?.length ? ` (${data.missing.join(', ')})` : ''),
          ]);
        default:
          return setErrors([t('checkout.error')]);
      }
    } catch {
      setErrors([t('checkout.error')]);
    } finally {
      // Stay busy while the browser is on its way to the payment page, or a
      // second press starts a second payment.
      if (!leaving) setLoading(false);
    }
  }

  // Coming back with the browser's Back button restores the page as it was
  // left — with the button still busy.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => e.persisted && setLoading(false);
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);

  // Invoice / bank-transfer orders never leave the site, so the confirmation
  // has to live here rather than on the post-redirect success page.
  if (placed) {
    return (
      <div className="container-page max-w-xl py-24 text-center" role="status">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-success/10 text-success">
          <Check size={26} aria-hidden />
        </span>
        <h1 className="mt-6 font-serif text-3xl">{t('order.received')}</h1>
        <p className="mt-3 text-ink-soft">
          {t('order.reference')}: <strong className="text-ink">{placed.reference}</strong>
        </p>
        {placed.instructions && (
          <p className="mt-6 whitespace-pre-wrap rounded-card border border-line bg-surface p-5 text-left text-sm text-ink-soft">
            {placed.instructions}
          </p>
        )}
        {placed.instructions && <p className="mt-6 text-sm text-ink-muted">{t('order.quote')}</p>}
        <p className="mt-2 text-sm text-ink-muted">
          <a href={`mailto:${siteConfig.email}`} className="link-underline">{siteConfig.email}</a>
        </p>
        <Link href="/collections/all" className="btn-outline mt-8">{t('cart.continue')}</Link>
      </div>
    );
  }

  if (!hydrated) {
    return <div className="container-page py-24 text-center text-ink-muted">{t('cart.loading')}</div>;
  }

  if (lines.length === 0) {
    return (
      <div className="container-page py-24 text-center">
        <h1 className="font-serif text-3xl">{t('cart.empty')}</h1>
        <p className="mt-3 text-ink-soft">{t('checkout.empty')}</p>
        <Link href="/collections/all" className="btn-primary mt-8">{t('nav.shopAll')}</Link>
      </div>
    );
  }

  const tooSmall = minimumOrder > 0 && totals.items < minimumOrder;
  const field = (name: keyof Details, key: TranslationKey, props: Partial<FieldProps> = {}) => (
    <Field
      name={name}
      label={t(key)}
      value={details[name]}
      onChange={set(name)}
      error={
        missing.includes(name as CustomerField)
          ? t(name === 'email' && details.email ? 'checkout.badEmail' : 'checkout.required')
          : undefined
      }
      {...props}
    />
  );

  return (
    <div className="min-h-screen bg-surface">
      <div className="grid lg:min-h-screen lg:grid-cols-2">
        {/* Form side */}
        <div className="px-5 py-8 sm:px-10 lg:py-12">
          <div className="mx-auto max-w-lg lg:mr-0">
            <div className="flex items-center justify-between">
              <h1 className="font-serif text-2xl">{t('checkout.title')}</h1>
              <Link href="/cart" className="inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
                <ChevronLeft size={15} aria-hidden /> {t('checkout.back')}
              </Link>
            </div>

            {(returned === 'cancelled' || returned === 'failed') && errors.length === 0 && (
              <Notice tone={returned === 'failed' ? 'error' : 'info'}>
                {t(returned === 'failed' ? 'checkout.failed' : 'checkout.cancelled')}
              </Notice>
            )}
            {paused && (
              <Notice tone="info" icon={<PauseCircle size={17} aria-hidden />}>
                <strong className="font-medium text-ink">{t('checkout.paused')}.</strong> {pausedMessage}
              </Notice>
            )}

            {walletsAvailable && method !== 'pickup' && !paused && !tooSmall && toPay > 0 && (
              <div className="mt-8">
                <p className="mb-2 text-center text-xs text-ink-muted">{t('checkout.express')}</p>
                <div className="grid grid-cols-3 gap-2">
                  {['Apple Pay', 'Google Pay', 'Link'].map((wallet) => (
                    <button
                      key={wallet}
                      type="button"
                      onClick={() => pay(true)}
                      disabled={loading}
                      className="btn-outline min-h-11 px-2 py-2.5 text-xs sm:text-sm"
                    >
                      {wallet}
                    </button>
                  ))}
                </div>
                <p className="mt-6 flex items-center gap-3 text-xs text-ink-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
                  {t('checkout.orForm')}
                </p>
              </div>
            )}

            <form ref={formRef} className="mt-8 space-y-8" onSubmit={handlePay} noValidate>
              <fieldset>
                <legend className="mb-3 font-serif text-lg">{t('checkout.contact')}</legend>
                <div className="grid gap-3">
                  {field('email', 'checkout.email', { type: 'email', autoComplete: 'email', inputMode: 'email' })}
                  {field('phone', 'checkout.phone', { type: 'tel', autoComplete: 'tel', inputMode: 'tel' })}
                </div>
                {/* Unticked: marketing consent is something a person gives. */}
                <label className="mt-3 flex items-center gap-2 text-sm text-ink-soft">
                  <input
                    type="checkbox"
                    checked={newsletter}
                    onChange={(e) => setNewsletter(e.target.checked)}
                    className="h-4 w-4 accent-[rgb(var(--color-accent))]"
                  />
                  {t('checkout.newsletter')}
                </label>
              </fieldset>

              <fieldset>
                <legend className="mb-3 font-serif text-lg">{t('checkout.delivery')}</legend>
                {digital && <p className="mb-3 text-sm text-ink-muted">{t('checkout.digital')}</p>}
                {!digital && storePickup && (
                  <div className="mb-4 grid gap-2 sm:grid-cols-2">
                    <Choice checked={!wantsPickup} onChange={() => setWantsPickup(false)} icon={<Truck size={17} aria-hidden />}>
                      {t('checkout.ship')}
                    </Choice>
                    <Choice checked={wantsPickup} onChange={() => setWantsPickup(true)} icon={<Store size={17} aria-hidden />}>
                      {t('checkout.pickup')}
                    </Choice>
                  </div>
                )}
                {method === 'pickup' && pickupInstructions && (
                  <p className="mb-4 whitespace-pre-wrap rounded-xl bg-surface-muted p-4 text-sm text-ink-soft">
                    {pickupInstructions}
                  </p>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  {field('name', 'checkout.name', { autoComplete: 'name', wide: true })}
                  {method === 'ship' && (
                    <>
                      <div className="sm:col-span-2">
                        <CountrySelect
                          value={details.country}
                          onChange={set('country')}
                          options={countries}
                          error={missing.includes('country') ? t('checkout.required') : undefined}
                        />
                      </div>
                      {field('line1', 'checkout.line1', { autoComplete: 'address-line1', wide: true })}
                      {field('line2', 'checkout.line2', { autoComplete: 'address-line2', wide: true })}
                      {field('postalCode', 'checkout.postalCode', { autoComplete: 'postal-code' })}
                      {field('city', 'checkout.city', { autoComplete: 'address-level2' })}
                      {field('region', REGION_REQUIRED.has(details.country) ? 'checkout.regionRequired' : 'checkout.region', {
                        autoComplete: 'address-level1',
                        wide: true,
                      })}
                    </>
                  )}
                  {field('note', 'checkout.note', { wide: true, maxLength: 500 })}
                </div>
                <label className="mt-3 flex items-center gap-2 text-sm text-ink-soft">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-4 w-4 accent-[rgb(var(--color-accent))]"
                  />
                  {t('checkout.remember')}
                </label>
                {method === 'ship' && estimate && (
                  <p className="mt-3 text-sm text-ink-muted">{t('checkout.arrives', { estimate })}</p>
                )}
              </fieldset>

              <fieldset>
                <legend className="mb-3 font-serif text-lg">{t('checkout.payment')}</legend>
                <p className="flex gap-2 rounded-xl border border-line bg-canvas p-4 text-sm text-ink-muted">
                  <Lock size={14} className="mt-0.5 shrink-0" aria-hidden />
                  {t(`pay.${provider}`)}
                </p>
              </fieldset>

              {tooSmall && <Notice tone="info">{t('checkout.minimum', { amount: money(minimumOrder) })}</Notice>}
              <div role="alert" className="empty:hidden">
                {errors.length > 0 && (
                  <Notice tone="error">
                    {errors.map((message) => (
                      <span key={message} className="block">{message}</span>
                    ))}
                  </Notice>
                )}
              </div>

              <button
                type="submit"
                disabled={loading || tooSmall || paused}
                className="btn-accent w-full whitespace-normal py-4 text-base disabled:opacity-60"
              >
                <Lock size={16} aria-hidden />
                {loading
                  ? t('checkout.working')
                  : t(provider === 'invoice' ? 'checkout.place' : 'checkout.pay', { amount: money(toPay) })}
              </button>
              <div className="space-y-1.5 text-center text-xs text-ink-muted">
                {provider !== 'invoice' && provider !== 'demo' && <p>{t('checkout.cardSafe')}</p>}
                <p>
                  <Link href="/pages/terms" target="_blank" className="underline underline-offset-2 hover:text-ink">
                    {t('checkout.terms')}
                  </Link>
                </p>
                {siteConfig.features.withdrawalForm && (
                  <p>
                    <Link href="/pages/withdraw" target="_blank" className="underline underline-offset-2 hover:text-ink">
                      {t('checkout.withdraw')}
                    </Link>
                  </p>
                )}
              </div>
            </form>
          </div>
        </div>

        {/* Summary side */}
        <aside className="border-t border-line bg-canvas px-5 py-8 sm:px-10 lg:border-l lg:border-t-0 lg:py-12">
          <div className="mx-auto max-w-md lg:sticky lg:top-28 lg:ml-0">
            <h2 className="sr-only">{t('cart.summary')}</h2>
            <ul className="space-y-4">
              {lines.map((line) => (
                <li key={line.id} className="flex items-center gap-4">
                  <div className="relative shrink-0">
                    <div className="relative h-16 w-14 overflow-hidden rounded-lg">
                      <MediaImage
                        seed={line.image.seed}
                        src={line.image.src}
                        alt={line.image.alt}
                        monogram={false}
                        sizes="56px"
                      />
                    </div>
                    <span className="absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center rounded-full bg-ink px-1 text-[11px] font-medium text-canvas">
                      {line.quantity}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{line.title}</p>
                    <p className="text-xs text-ink-muted">
                      {[line.color, line.size, line.giftWrap && t('cart.giftWrapped')].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className="text-sm font-medium tabular-nums">{money(line.price * line.quantity)}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6 space-y-3">
              <GiftWrapToggle currency={currency} />
              <DiscountField currency={currency} />
            </div>
            <SummaryRows totals={totals} currency={currency} className="mt-6 border-t border-line pt-6" />
            <PaymentIcons methods={siteConfig.payments} className="mt-6" />
          </div>
        </aside>
      </div>
    </div>
  );
}

/* ---- Form pieces ---------------------------------------------------------- */

interface FieldProps {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  type?: string;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  maxLength?: number;
  wide?: boolean;
}

const LABEL = 'mb-1 block text-xs text-ink-muted';

function Field({ name, label, value, onChange, error, wide, maxLength = 200, type = 'text', ...input }: FieldProps) {
  const id = useId();
  return (
    <div className={cn(wide && 'sm:col-span-2')}>
      <label htmlFor={id} className={LABEL}>{label}</label>
      <input
        id={id}
        name={name}
        type={type}
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn('input text-base sm:text-sm', error && 'border-sale')}
        {...input}
      />
      {error && <p id={`${id}-error`} className="mt-1 text-xs text-sale">{error}</p>}
    </div>
  );
}

function CountrySelect({
  value,
  onChange,
  options,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  options: { code: string; name: string }[];
  error?: string;
}) {
  const { t } = useStore();
  const id = useId();
  return (
    <>
      <label htmlFor={id} className={LABEL}>{t('checkout.country')}</label>
      <div className="relative">
      <select
        id={id}
        name="country"
        autoComplete="country"
        value={options.some((o) => o.code === value) ? value : ''}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn('input appearance-none pr-10 text-base sm:text-sm', error && 'border-sale')}
      >
        <option value="" disabled>{t('checkout.chooseCountry')}</option>
        {options.map((o) => (
          <option key={o.code} value={o.code}>{o.name}</option>
        ))}
      </select>
      <ChevronDown
        size={16}
        aria-hidden
        className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink-muted"
      />
      </div>
      {error && <p id={`${id}-error`} className="mt-1 text-xs text-sale">{error}</p>}
    </>
  );
}

function Choice({
  checked,
  onChange,
  icon,
  children,
}: {
  checked: boolean;
  onChange: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-center gap-2.5 rounded-xl border p-3.5 text-sm transition-colors',
        'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent',
        checked ? 'border-ink bg-canvas text-ink' : 'border-line text-ink-soft hover:border-ink/40',
      )}
    >
      <input type="radio" name="method" checked={checked} onChange={onChange} className="sr-only" />
      {icon} {children}
    </label>
  );
}

function Notice({
  tone,
  icon,
  children,
}: {
  tone: 'info' | 'error';
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'mt-6 flex gap-2.5 rounded-xl p-4 text-sm text-ink-soft first:mt-0',
        tone === 'error' ? 'border border-sale/40 bg-sale/5' : 'bg-surface-muted',
      )}
    >
      <span className={cn('mt-0.5 shrink-0', tone === 'error' ? 'text-sale' : 'text-accent')}>
        {icon ?? <AlertCircle size={17} aria-hidden />}
      </span>
      <div>{children}</div>
    </div>
  );
}
