'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, X } from 'lucide-react';
import { QuantityStepper } from '@/components/cart/quantity-stepper';
import { ColorPicker, SizePicker } from '@/components/product/product-options';
import { RestockForm } from '@/components/product/restock-form';
import { useAddToCart } from '@/components/product/use-add-to-cart';
import { useUI } from '@/components/providers/ui-provider';
import { useStore } from '@/components/providers/store-provider';
import { MediaImage } from '@/components/ui/media-image';
import { Badge } from '@/components/ui/badge';
import { Price, ProductPrice } from '@/components/ui/price';
import { StarRating } from '@/components/ui/star-rating';
import { siteConfig } from '@/config/site';
import { priceFor } from '@/lib/data/products';
import { useFocusTrap } from '@/lib/use-focus-trap';
import { cn, compactNumber } from '@/lib/utils';

export function QuickView() {
  const { quickView, closeQuickView } = useUI();
  const { t } = useStore();
  const addToCart = useAddToCart();
  const product = quickView;
  const trapRef = useFocusTrap<HTMLDivElement>(Boolean(product), closeQuickView);

  const [color, setColor] = useState<string | undefined>();
  const [size, setSize] = useState<string | undefined>();
  const [qty, setQty] = useState(1);
  const [activeImage, setActiveImage] = useState(0);

  useEffect(() => {
    if (product) {
      setColor(product.colors?.[0]?.name);
      setSize(product.sizes?.length === 1 ? product.sizes[0] : undefined);
      setQty(1);
      setActiveImage(0);
    }
  }, [product]);

  if (!product) return null;
  const needsSize = Boolean(product.sizes?.length);
  const soldOut = product.stock <= 0;
  const canAdd = !soldOut && (!needsSize || Boolean(size));

  function handleAdd() {
    if (!product || !canAdd) return;
    closeQuickView();
    addToCart({ product, color, size, quantity: qty });
  }

  return (
    <AnimatePresence>
      {product && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeQuickView}
            className="fixed inset-0 z-[var(--z-modal)] bg-ink/50 backdrop-blur-sm"
          />
          <div className="fixed inset-0 z-[var(--z-modal)] flex items-end justify-center p-0 sm:items-center sm:p-6">
            <motion.div
              initial={{ opacity: 0, y: 40, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 40, scale: 0.98 }}
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              className="relative grid max-h-[92vh] w-full max-w-3xl grid-cols-1 overflow-hidden rounded-t-3xl bg-canvas sm:grid-cols-2 sm:rounded-3xl"
              role="dialog"
              aria-modal="true"
              aria-label={`${t('product.quickView')}: ${product.title}`}
              ref={trapRef}
              tabIndex={-1}
            >
              <button
                onClick={closeQuickView}
                className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full bg-surface/80 text-ink shadow-soft backdrop-blur hover:bg-surface"
                aria-label={t('common.close')}
              >
                <X size={18} />
              </button>

              {/* Gallery */}
              <div className="relative">
                <div className="relative aspect-square sm:aspect-auto sm:h-full">
                  <MediaImage
                    seed={product.images[activeImage].seed}
                    src={product.images[activeImage].src}
                    alt={product.images[activeImage].alt}
                  />
                  <div className="absolute left-3 top-3 flex flex-col items-start gap-1.5">
                    {product.badges?.slice(0, 2).map((b) => (
                      <Badge key={b.label} tone={b.tone}>
                        {b.label}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
                  {product.images.map((img, i) => (
                    <button
                      key={img.seed}
                      onClick={() => setActiveImage(i)}
                      aria-label={`Image ${i + 1}`}
                      className={cn(
                        'h-1.5 rounded-full transition-all',
                        activeImage === i ? 'w-5 bg-ink' : 'w-1.5 bg-ink/30',
                      )}
                    />
                  ))}
                </div>
              </div>

              {/* Details */}
              <div className="flex flex-col overflow-y-auto p-6">
                {siteConfig.features.reviews && product.rating.count > 0 && (
                  <div className="flex items-center gap-2 text-xs text-ink-muted">
                    <StarRating rating={product.rating.rating} size={13} />
                    <span>
                      {product.rating.rating} ·{' '}
                      {t('product.reviewCount', { n: compactNumber(product.rating.count) })}
                    </span>
                  </div>
                )}
                <h2 className="mt-2 font-serif text-2xl leading-tight">{product.title}</h2>
                {product.subtitle && <p className="mt-1 text-sm text-ink-muted">{product.subtitle}</p>}
                <div className="mt-3">
                  {size ? (
                    <Price
                      amount={priceFor(product, size)}
                      compareAt={priceFor(product, size) === product.price ? product.compareAtPrice : null}
                      size="lg"
                    />
                  ) : (
                    <ProductPrice product={product} size="lg" />
                  )}
                </div>
                <p className="mt-4 text-sm leading-relaxed text-ink-soft line-clamp-3">{product.description}</p>

                {product.colors && product.colors.length > 0 && (
                  <div className="mt-5">
                    <ColorPicker colors={product.colors} value={color} onChange={setColor} />
                  </div>
                )}
                {product.sizes && product.sizes.length > 0 && (
                  <div className="mt-5">
                    <SizePicker sizes={product.sizes} value={size} onChange={setSize} />
                  </div>
                )}

                {/* Qty + add */}
                <div className="mt-auto pt-6">
                  {soldOut ? (
                    <RestockForm product={product} color={color} size={size} />
                  ) : (
                    <div className="flex gap-3">
                      <QuantityStepper value={qty} max={Math.min(product.stock, 99)} onChange={setQty} />
                      <button type="button" onClick={handleAdd} disabled={!canAdd} className="btn-accent flex-1 px-4">
                        {t(canAdd ? 'common.addToCart' : 'product.chooseSize')}
                        {canAdd && <Check size={16} aria-hidden />}
                      </button>
                    </div>
                  )}
                  <Link
                    href={`/products/${product.slug}`}
                    onClick={closeQuickView}
                    className="mt-3 block text-center text-sm text-ink-soft link-underline"
                  >
                    {t('common.viewDetails')}
                  </Link>
                </div>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}
