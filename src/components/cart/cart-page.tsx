'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { ArrowRight, Gift, Info, Lock, ShoppingBag, Trash2, Undo2 } from 'lucide-react';
import { DiscountField } from '@/components/cart/discount-field';
import { GiftWrapToggle } from '@/components/cart/gift-wrap-toggle';
import { QuantityStepper } from '@/components/cart/quantity-stepper';
import { SharedCart } from '@/components/cart/shared-cart';
import { SummaryRows } from '@/components/cart/summary-rows';
import { useStore } from '@/components/providers/store-provider';
import { MediaImage } from '@/components/ui/media-image';
import { Price } from '@/components/ui/price';
import { FreeShippingBar } from '@/components/ui/free-shipping-bar';
import { PaymentIcons } from '@/components/ui/payment-icons';
import { ShareButton } from '@/components/ui/share-button';
import { ProductRail } from '@/components/product/product-rail';
import { products } from '@/lib/data/products';
import { siteConfig } from '@/config/site';
import { analytics } from '@/lib/analytics';
import { encodeCart } from '@/lib/cart-link';
import { shippingDependsOnCountry } from '@/lib/shipping';

export function CartPageContent() {
  const {
    lines,
    cartCount,
    subtotal,
    totals,
    updateQuantity,
    maxQuantity,
    removeLine,
    saveForLater,
    savedForLater,
    moveToCart,
    setDiscountCode,
    cartRefreshed,
    currency,
    hydrated,
    t,
  } = useStore();
  const router = useRouter();
  const params = useSearchParams();
  const sharedItems = params.get('items');
  const linkedCode = params.get('code');

  // Recorded once per visit to the cart, after rehydration — before that the
  // cart is empty and the event would report a value of zero for everyone.
  const cartViewed = useRef(false);
  useEffect(() => {
    if (!hydrated || cartViewed.current || lines.length === 0) return;
    cartViewed.current = true;
    analytics.viewCart(
      subtotal,
      lines.reduce((sum, l) => sum + l.quantity, 0),
    );
  }, [hydrated, lines, subtotal]);

  // /cart?code=WELCOME10 — a code from a newsletter button. Checked like any
  // other, so a made-up one just says so.
  const codeTaken = useRef(false);
  useEffect(() => {
    if (!hydrated || !linkedCode || codeTaken.current) return;
    codeTaken.current = true;
    setDiscountCode(linkedCode);
  }, [hydrated, linkedCode, setDiscountCode]);

  const recommendations = products
    .filter((p) => p.bestSeller && p.stock > 0 && !lines.some((l) => l.productId === p.id))
    .slice(0, 8);

  if (!hydrated) {
    return <div className="container-page py-24 text-center text-ink-muted">{t('cart.loading')}</div>;
  }

  const shared = sharedItems && (
    <SharedCart items={sharedItems} onDone={() => router.replace('/cart', { scroll: false })} />
  );

  if (lines.length === 0 && savedForLater.length === 0) {
    return (
      <div className="container-page py-12 lg:py-20">
        {shared}
        <div className="mx-auto max-w-md text-center">
          <div className="mx-auto grid h-24 w-24 place-items-center rounded-full bg-surface-muted">
            <ShoppingBag size={38} className="text-ink-muted" aria-hidden />
          </div>
          <h1 className="mt-6 font-serif text-3xl">{t('cart.empty')}</h1>
          <p className="mt-3 text-ink-soft">{t('cart.emptyBody')}</p>
          <Link href="/collections/all" className="btn-primary mt-8">
            {t('nav.shopAll')} <ArrowRight size={16} aria-hidden />
          </Link>
        </div>
        {recommendations.length > 0 && (
          <div className="mt-20">
            <p className="eyebrow mb-6 text-center">{t('cart.recommend')}</p>
            <ProductRail products={recommendations} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="container-page py-8 lg:py-12">
      {shared}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-3xl lg:text-4xl">{t('cart.heading')}</h1>
          <p className="mt-1 text-sm text-ink-muted">{t('cart.count', { n: cartCount })}</p>
        </div>
        {lines.length > 0 && (
          <ShareButton
            path={() => `/cart?items=${encodeCart(lines)}`}
            title={siteConfig.name}
            labelKey="cart.share"
          />
        )}
      </div>

      {cartRefreshed && lines.length > 0 && (
        <p className="mt-6 flex gap-2.5 rounded-xl bg-surface-muted p-4 text-sm text-ink-soft" role="status">
          <Info size={17} className="mt-0.5 shrink-0 text-accent" aria-hidden />
          <span>
            <strong className="font-medium text-ink">{t('cart.refreshed')}.</strong> {t('cart.refreshedBody')}
          </span>
        </p>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_380px] lg:gap-14">
        {/* Lines */}
        <div>
          {siteConfig.features.freeShippingBar && lines.length > 0 && (
            <div className="mb-6 rounded-card border border-line bg-surface p-5 empty:hidden">
              <FreeShippingBar subtotal={subtotal} />
            </div>
          )}

          {lines.length > 0 ? (
            <ul className="divide-y divide-line border-y border-line">
              {lines.map((line) => (
                <li key={line.id} className="flex gap-4 py-5 sm:gap-6">
                  <Link
                    href={`/products/${line.slug}`}
                    className="relative h-32 w-24 shrink-0 overflow-hidden rounded-xl bg-surface-muted sm:h-36 sm:w-28"
                  >
                    <MediaImage
                      seed={line.image.seed}
                      src={line.image.src}
                      alt={line.image.alt}
                      monogram={false}
                      sizes="112px"
                    />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                      <div>
                        <Link href={`/products/${line.slug}`} className="font-medium text-ink hover:text-accent">
                          {line.title}
                        </Link>
                        <p className="mt-0.5 text-sm text-ink-muted">
                          {[line.color, line.size].filter(Boolean).join(' · ')}
                        </p>
                        {line.giftWrap && (
                          <p className="mt-1 inline-flex items-center gap-1 text-xs text-accent">
                            <Gift size={12} aria-hidden /> {t('cart.giftWrapped')}
                          </p>
                        )}
                      </div>
                      <Price
                        amount={line.price * line.quantity}
                        compareAt={line.compareAtPrice ? line.compareAtPrice * line.quantity : null}
                      />
                    </div>

                    <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-3">
                      <QuantityStepper
                        value={line.quantity}
                        max={maxQuantity(line.id)}
                        min={0}
                        onChange={(quantity) => updateQuantity(line.id, quantity)}
                      />
                      <div className="flex items-center gap-4 text-sm">
                        <button
                          type="button"
                          onClick={() => saveForLater(line.id)}
                          className="text-ink-muted hover:text-ink"
                        >
                          {t('cart.saveForLater')}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeLine(line.id)}
                          className="p-1 text-ink-muted hover:text-sale"
                          aria-label={`${t('cart.remove')}: ${line.title}`}
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-card border border-dashed border-line px-5 py-10 text-center text-ink-muted">
              {t('cart.onlySaved')}
            </p>
          )}

          <Link
            href="/collections/all"
            className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-ink link-underline"
          >
            <ArrowRight size={15} className="rotate-180" aria-hidden /> {t('cart.continue')}
          </Link>

          {/* Saved for later */}
          {savedForLater.length > 0 && (
            <div className="mt-12">
              <h2 className="font-serif text-xl">
                {t('cart.savedForLater')} ({savedForLater.length})
              </h2>
              <ul className="mt-4 divide-y divide-line border-y border-line">
                {savedForLater.map((line) => (
                  <li key={line.id} className="flex items-center gap-4 py-4">
                    <Link
                      href={`/products/${line.slug}`}
                      className="relative h-20 w-16 shrink-0 overflow-hidden rounded-lg"
                    >
                      <MediaImage
                        seed={line.image.seed}
                        src={line.image.src}
                        alt={line.image.alt}
                        monogram={false}
                        sizes="64px"
                      />
                    </Link>
                    <div className="min-w-0 flex-1">
                      <Link href={`/products/${line.slug}`} className="text-sm font-medium text-ink hover:text-accent">
                        {line.title}
                      </Link>
                      <p className="text-xs text-ink-muted">{[line.color, line.size].filter(Boolean).join(' · ')}</p>
                      <Price amount={line.price} size="sm" className="mt-0.5" />
                    </div>
                    <button
                      type="button"
                      onClick={() => moveToCart(line.id)}
                      className="btn-outline gap-1.5 px-4 py-2 text-xs"
                    >
                      <Undo2 size={14} aria-hidden /> {t('cart.moveToCart')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Summary */}
        {lines.length > 0 && (
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-card border border-line bg-surface p-6">
              <h2 className="font-serif text-xl">{t('cart.summary')}</h2>
              <div className="mt-5 space-y-3">
                <GiftWrapToggle currency={currency} />
                <DiscountField currency={currency} />
              </div>
              <SummaryRows
                totals={totals}
                currency={currency}
                estimate={shippingDependsOnCountry && totals.shipping > 0}
                className="mt-6"
              />
              <Link href="/checkout" className="btn-accent mt-6 w-full">
                <Lock size={15} aria-hidden /> {t('cart.secureCheckout')}
              </Link>
              <PaymentIcons methods={siteConfig.payments} className="mt-4 justify-center" />
            </div>
          </aside>
        )}
      </div>

      {/* Recommendations */}
      {recommendations.length > 0 && (
        <div className="mt-20">
          <p className="eyebrow mb-6">{t('cart.recommend')}</p>
          <ProductRail products={recommendations} />
        </div>
      )}
    </div>
  );
}
