'use client';

import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { Lock, ShoppingBag, Trash2, X } from 'lucide-react';
import { DiscountField } from '@/components/cart/discount-field';
import { GiftWrapToggle } from '@/components/cart/gift-wrap-toggle';
import { QuantityStepper } from '@/components/cart/quantity-stepper';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { siteConfig } from '@/config/site';
import { products } from '@/lib/data/products';
import { isSingleProduct, getFeaturedProduct } from '@/lib/store-mode';
import { useFocusTrap } from '@/lib/use-focus-trap';
import { MediaImage } from '@/components/ui/media-image';
import { Price } from '@/components/ui/price';
import { FreeShippingBar } from '@/components/ui/free-shipping-bar';
import { PaymentIcons } from '@/components/ui/payment-icons';
import { formatMoney } from '@/lib/utils';

export function CartDrawer() {
  const { overlay, closeOverlay } = useUI();
  const open = overlay === 'cart';
  const trapRef = useFocusTrap<HTMLElement>(open, closeOverlay);
  const { lines, cartCount, subtotal, totals, updateQuantity, maxQuantity, removeLine, saveForLater, currency, t } =
    useStore();

  const recommendations = products
    .filter((p) => p.bestSeller && p.stock > 0 && !lines.some((l) => l.productId === p.id))
    .slice(0, 4);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeOverlay}
            className="fixed inset-0 z-[var(--z-overlay)] bg-ink/40 backdrop-blur-sm"
          />
          <motion.aside
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-y-0 right-0 z-[var(--z-overlay)] flex w-full max-w-md flex-col bg-canvas"
            role="dialog"
            aria-modal="true"
            aria-label={t('cart.heading')}
            ref={trapRef}
            tabIndex={-1}
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="flex items-center gap-2 font-serif text-xl">
                {t('cart.title')}
                <span className="text-sm text-ink-muted">({cartCount})</span>
              </h2>
              <button onClick={closeOverlay} className="btn-ghost -mr-2" aria-label={t('common.close')}>
                <X size={22} />
              </button>
            </div>

            {lines.length === 0 ? (
              <EmptyCart onClose={closeOverlay} />
            ) : (
              <>
                {/* Free shipping */}
                {siteConfig.features.freeShippingBar && (
                  <div className="border-b border-line px-5 py-4 empty:hidden">
                    <FreeShippingBar subtotal={subtotal} />
                  </div>
                )}

                {/* Lines */}
                <div className="flex-1 overflow-y-auto px-5">
                  <ul className="divide-y divide-line">
                    {lines.map((line) => (
                      <li key={line.id} className="flex gap-4 py-4">
                        <Link
                          href={`/products/${line.slug}`}
                          onClick={closeOverlay}
                          className="relative h-24 w-20 shrink-0 overflow-hidden rounded-xl bg-surface-muted"
                        >
                          <MediaImage
                            seed={line.image.seed}
                            src={line.image.src}
                            alt={line.image.alt}
                            monogram={false}
                            sizes="80px"
                          />
                        </Link>
                        <div className="flex min-w-0 flex-1 flex-col">
                          <div className="flex justify-between gap-2">
                            <Link
                              href={`/products/${line.slug}`}
                              onClick={closeOverlay}
                              className="text-sm font-medium text-ink hover:text-accent"
                            >
                              {line.title}
                            </Link>
                            <button
                              onClick={() => removeLine(line.id)}
                              className="text-ink-muted transition-colors hover:text-sale"
                              aria-label={`${t('cart.remove')}: ${line.title}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                          <p className="mt-0.5 text-xs text-ink-muted">
                            {[line.color, line.size].filter(Boolean).join(' · ')}
                          </p>

                          <div className="mt-auto flex items-center justify-between pt-2">
                            <QuantityStepper
                              value={line.quantity}
                              max={maxQuantity(line.id)}
                              min={0}
                              onChange={(quantity) => updateQuantity(line.id, quantity)}
                            />
                            <Price amount={line.price * line.quantity} size="sm" />
                          </div>

                          <button
                            onClick={() => saveForLater(line.id)}
                            className="mt-2 self-start text-[11px] text-ink-muted underline-offset-2 hover:text-ink hover:underline"
                          >
                            {t('cart.saveForLater')}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <div className="my-3 space-y-3">
                    <GiftWrapToggle currency={currency} />
                    <DiscountField currency={currency} />
                  </div>

                  {/* Recommendations */}
                  {recommendations.length > 0 && (
                    <div className="border-t border-line py-4">
                      <p className="eyebrow mb-3">{t('cart.recommend')}</p>
                      <div className="flex gap-3 overflow-x-auto no-scrollbar">
                        {recommendations.map((p) => (
                          <Link
                            key={p.id}
                            href={`/products/${p.slug}`}
                            onClick={closeOverlay}
                            className="w-28 shrink-0"
                          >
                            <div className="relative aspect-[4/5] overflow-hidden rounded-xl">
                              <MediaImage
                                seed={p.images[0].seed}
                                src={p.images[0].src}
                                alt={p.images[0].alt}
                                monogram={false}
                                sizes="112px"
                              />
                            </div>
                            <p className="mt-1.5 truncate text-xs font-medium">{p.title}</p>
                            <Price amount={p.price} size="sm" />
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Footer */}
                <div className="border-t border-line bg-surface px-5 py-4">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-sm text-ink-soft">{t('cart.subtotal')}</span>
                    <span className="font-serif text-xl">{formatMoney(subtotal, currency)}</span>
                  </div>
                  {totals.discountAmount > 0 && (
                    <div className="mb-1 flex items-center justify-between text-sm text-success">
                      <span>{totals.discountDescription || totals.discountCode}</span>
                      <span>−{formatMoney(totals.discountAmount, currency)}</span>
                    </div>
                  )}
                  <p className="mb-3 text-xs text-ink-muted">
                    {t(totals.taxIncluded ? 'cart.atCheckoutIncluded' : 'cart.atCheckout')}
                  </p>
                  <Link href="/cart" onClick={closeOverlay} className="btn-outline mb-2 w-full">
                    {t('cart.viewCart')}
                  </Link>
                  <Link href="/checkout" onClick={closeOverlay} className="btn-accent w-full">
                    <Lock size={15} aria-hidden /> {t('cart.secureCheckout')}
                  </Link>

                  <PaymentIcons methods={siteConfig.payments} className="mt-3 justify-center" />
                </div>
              </>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

function EmptyCart({ onClose }: { onClose: () => void }) {
  const { t } = useStore();
  // Single-product stores send shoppers straight to the one product; catalog
  // stores nudge them toward collections.
  const featured = isSingleProduct ? getFeaturedProduct() : null;

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
      <div className="grid h-20 w-20 place-items-center rounded-full bg-surface-muted">
        <ShoppingBag size={30} className="text-ink-muted" />
      </div>
      <h3 className="mt-5 font-serif text-2xl">{t('cart.empty')}</h3>
      <p className="mt-2 text-sm text-ink-muted">{t('cart.emptyBody')}</p>
      {featured ? (
        <Link href={`/products/${featured.slug}`} onClick={onClose} className="btn-primary mt-6">
          {t('common.shopNow')}: {featured.title}
        </Link>
      ) : (
        <>
          <Link href="/collections/best-sellers" onClick={onClose} className="btn-primary mt-6">
            {t('cart.bestSellers')}
          </Link>
          <Link href="/collections/all" onClick={onClose} className="mt-3 text-sm text-ink-soft link-underline">
            {t('nav.shopAll')}
          </Link>
        </>
      )}
    </div>
  );
}
