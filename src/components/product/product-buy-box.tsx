'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Check, Heart, Lock, Mail, RefreshCw, Ruler, Scale, ShieldCheck, Truck } from 'lucide-react';
import { QuantityStepper } from '@/components/cart/quantity-stepper';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { Price, ProductPrice } from '@/components/ui/price';
import { StarRating } from '@/components/ui/star-rating';
import { PaymentIcons } from '@/components/ui/payment-icons';
import { ShareButton } from '@/components/ui/share-button';
import { useProductSelection } from '@/components/product/product-selection';
import { ColorPicker, SizePicker } from '@/components/product/product-options';
import { RestockForm } from '@/components/product/restock-form';
import { SizeGuide } from '@/components/product/size-guide';
import { useAddToCart } from '@/components/product/use-add-to-cart';
import { siteConfig } from '@/config/site';
import { analytics } from '@/lib/analytics';
import { priceFor } from '@/lib/data/products';
import { quoteShipping } from '@/lib/shipping';
import { cn, compactNumber, discountPercent, formatMoney } from '@/lib/utils';
import type { Product } from '@/lib/types';

/** Three to six days from today. Worked out in the browser: the page itself is
 *  built once and may be weeks old. */
function useDeliveryWindow(locale: string): string {
  const [window, setWindow] = useState('');
  useEffect(() => {
    const day = (offset: number) => {
      const date = new Date();
      date.setDate(date.getDate() + offset);
      return date.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric' });
    };
    setWindow(`${day(3)} – ${day(6)}`);
  }, [locale]);
  return window;
}

export function ProductBuyBox({ product }: { product: Product }) {
  const { addLine, lines, toggleWishlist, isWishlisted, compare, toggleCompare, isCompared, addRecentlyViewed, currency, locale, t } =
    useStore();
  const { toast } = useUI();
  const addToCart = useAddToCart();
  const router = useRouter();

  const { color, size, setColor, setSize } = useProductSelection();
  const [qty, setQty] = useState(1);
  const [sizeError, setSizeError] = useState(false);
  const [sizeGuideOpen, setSizeGuideOpen] = useState(false);
  const delivery = useDeliveryWindow(locale);

  useEffect(() => {
    addRecentlyViewed(product.id);
    analytics.viewItem(product);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  const { features, checkout, trust } = siteConfig;
  const soldOut = product.stock <= 0;
  const lowStock = !soldOut && product.stock <= (product.lowStockThreshold ?? 6);
  const needsSize = Boolean(product.sizes?.length);
  const wishlisted = isWishlisted(product.id);
  const compared = isCompared(product.id);
  const price = priceFor(product, size);
  const compareAt = price === product.price ? product.compareAtPrice : null;
  const off = discountPercent(price, compareAt);
  const freeOver = quoteShipping(0).freeOver;
  const hasRating = features.reviews && product.rating.count > 0;

  function ready() {
    if (soldOut) return false;
    if (needsSize && !size) {
      setSizeError(true);
      return false;
    }
    return true;
  }

  function buyNow() {
    if (!ready()) return;
    // Already in the cart, all of it: still go and pay for it.
    const added = addLine({ product, color, size, quantity: qty });
    if (added > 0 || lines.some((l) => l.productId === product.id)) router.push('/checkout');
  }

  return (
    <div className="lg:pl-4">
      {/* Brand + title */}
      {product.brand && <p className="eyebrow">{product.brand}</p>}
      <h1 className="mt-2 font-serif text-[clamp(1.9rem,3vw,2.75rem)] leading-tight">{product.title}</h1>
      {product.subtitle && <p className="mt-1.5 text-ink-soft">{product.subtitle}</p>}

      {/* Rating — nothing at all until somebody has given one */}
      {hasRating && (
        <div className="mt-3 flex items-center gap-3">
          <StarRating rating={product.rating.rating} size={16} />
          <a href="#reviews" className="text-sm text-ink-soft hover:text-ink">
            {product.rating.rating} ·{' '}
            {product.rating.count === 1
              ? t('product.reviewCountOne')
              : t('product.reviewCount', { n: compactNumber(product.rating.count) })}
          </a>
        </div>
      )}

      {/* Price */}
      <div className="mt-5 flex items-center gap-3">
        {needsSize && !size ? (
          <ProductPrice product={product} size="lg" />
        ) : (
          <Price amount={price} compareAt={compareAt} size="lg" />
        )}
        {off > 0 && <span className="badge bg-sale text-white">{t('product.save', { n: off })}</span>}
      </div>
      {off > 0 && product.lowestPrice30d != null && (
        <p className="mt-1 text-xs text-ink-muted">
          {t('product.lowest30', { amount: formatMoney(product.lowestPrice30d, currency) })}
        </p>
      )}
      <p className="mt-1 text-xs text-ink-muted">
        {t(checkout.pricesIncludeTax ? 'product.taxIncluded' : 'product.taxAdded')}
      </p>

      {product.colors && product.colors.length > 0 && (
        <div className="mt-7">
          <ColorPicker colors={product.colors} value={color} onChange={setColor} />
        </div>
      )}

      {product.sizes && product.sizes.length > 0 && (
        <div className="mt-7">
          <SizePicker
            sizes={product.sizes}
            value={size}
            error={sizeError}
            onChange={(s) => {
              setSize(s);
              setSizeError(false);
            }}
            action={
              // Chest and waist measurements say nothing about a gift card.
              features.sizeGuide && !product.digital && (
                <button
                  type="button"
                  onClick={() => setSizeGuideOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs text-ink-soft hover:text-ink"
                >
                  <Ruler size={14} aria-hidden /> {t('product.sizeGuide')}
                </button>
              )
            }
          />
        </div>
      )}

      {/* Stock indicator */}
      <div className="mt-6">
        {soldOut ? (
          <p className="inline-flex items-center gap-2 text-sm text-ink-muted">
            <span className="h-2 w-2 rounded-full bg-ink-muted" aria-hidden /> {t('product.outOfStock')}
          </p>
        ) : lowStock && features.lowStockUrgency ? (
          <p className="inline-flex items-center gap-2 text-sm font-medium text-sale">
            <span className="h-2 w-2 animate-pulse rounded-full bg-sale" aria-hidden />{' '}
            {t('product.onlyLeft', { n: product.stock })}
          </p>
        ) : (
          <p className="inline-flex items-center gap-2 text-sm text-success">
            <Check size={15} aria-hidden /> {t(product.digital ? 'common.inStock' : 'product.readyToShip')}
          </p>
        )}
      </div>

      {/* Quantity + actions */}
      <div className="mt-6 flex flex-col gap-3">
        {soldOut ? (
          <RestockForm product={product} color={color} size={size} />
        ) : (
          <>
            <div className="flex gap-3">
              <QuantityStepper value={qty} max={Math.min(product.stock, 99)} onChange={setQty} className="px-1.5" />
              <button
                type="button"
                onClick={() => ready() && addToCart({ product, color, size, quantity: qty })}
                className="btn-primary flex-1"
              >
                {t('common.addToCart')}
                {(!needsSize || size) && (
                  <span className="tabular-nums opacity-70">· {formatMoney(price * qty, currency)}</span>
                )}
              </button>
            </div>
            {checkout.expressCheckout && (
              <button type="button" onClick={buyNow} className="btn-accent w-full">
                <Lock size={15} aria-hidden /> {t('common.buyNow')}
              </button>
            )}
          </>
        )}

        <div className="flex gap-3">
          {features.wishlist && (
            <button
              type="button"
              aria-pressed={wishlisted}
              onClick={() => {
                toggleWishlist(product.id);
                if (!wishlisted) {
                  toast({ title: t('product.savedToWishlist'), description: product.title, variant: 'wishlist' });
                }
              }}
              className={cn('btn-outline flex-1 px-4 py-3', wishlisted && 'border-accent text-accent')}
            >
              <Heart size={16} className={cn(wishlisted && 'fill-accent')} aria-hidden />
              {t(wishlisted ? 'product.saved' : 'nav.wishlist')}
            </button>
          )}
          {features.compare && (
            <button
              type="button"
              aria-pressed={compared}
              onClick={() => toggleCompare(product.id)}
              className={cn('btn-outline flex-1 px-4 py-3', compared && 'border-accent text-accent')}
            >
              <Scale size={16} aria-hidden />
              {t(compared ? 'compare.on' : 'compare.title')}
            </button>
          )}
          <ShareButton
            path={() => {
              // The one they are looking at, not the first in the list.
              const chosen = new URLSearchParams();
              if (color && color !== product.colors?.[0]?.name) chosen.set('color', color);
              if (size) chosen.set('size', size);
              return `/products/${product.slug}${chosen.size ? `?${chosen}` : ''}`;
            }}
            title={product.title}
            // On its own it has room to say what it is.
            iconOnly={features.wishlist || features.compare}
            className={cn('btn-outline px-4 py-3 text-ink', features.wishlist || features.compare ? 'shrink-0' : 'flex-1')}
          />
        </div>
        {compared && compare.length > 1 && (
          <Link href="/compare" className="self-center text-sm text-ink-soft link-underline">
            {t('compare.now', { n: compare.length })}
          </Link>
        )}
      </div>

      {/* Delivery + guarantees */}
      <div className="mt-7 space-y-3 rounded-card border border-line bg-surface p-5">
        {product.digital ? (
          <Assurance icon={Mail} title={t('checkout.digital')} />
        ) : (
          <>
            {features.deliveryEstimate && (
              <Assurance
                icon={Truck}
                title={`${t('product.deliveryEstimate')} ${delivery}`}
                body={freeOver ? t('product.freeOver', { amount: formatMoney(freeOver, currency) }) : undefined}
              />
            )}
            <Assurance
              icon={RefreshCw}
              title={t('product.returns', { n: trust.guaranteeDays })}
              body={t('product.returnsBody')}
            />
            <Assurance icon={ShieldCheck} title={t('product.guarantee')} body={t('product.guaranteeBody')} />
          </>
        )}
      </div>

      <PaymentIcons methods={siteConfig.payments} className="mt-5" />

      {features.sizeGuide && <SizeGuide open={sizeGuideOpen} onClose={() => setSizeGuideOpen(false)} />}
    </div>
  );
}

function Assurance({ icon: Icon, title, body }: { icon: typeof Truck; title: string; body?: string }) {
  return (
    <div className="flex items-start gap-3">
      <Icon size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden />
      <div className="text-sm">
        <p className="font-medium text-ink">{title}</p>
        {body && <p className="text-ink-muted">{body}</p>}
      </div>
    </div>
  );
}
