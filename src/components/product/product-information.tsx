'use client';

import Link from 'next/link';
import { useStore } from '@/components/providers/store-provider';
import { Accordion, type AccordionItem } from '@/components/ui/accordion';
import { siteConfig } from '@/config/site';
import { quoteShipping } from '@/lib/shipping';
import type { Product } from '@/lib/types';
import { formatMoney } from '@/lib/utils';

export function ProductInformation({ product }: { product: Product }) {
  const { currency, t } = useStore();
  const items: AccordionItem[] = [];

  if (product.specs?.length) {
    items.push({
      title: t('product.specifications'),
      content: (
        <dl className="grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
          {product.specs.map((s) => (
            <div key={s.label} className="flex justify-between gap-4 border-b border-line/60 py-2">
              <dt className="text-ink-muted">{s.label}</dt>
              <dd className="text-right font-medium text-ink">{s.value}</dd>
            </div>
          ))}
        </dl>
      ),
    });
  }

  if (product.materials || product.care) {
    items.push({
      title: t('product.materials'),
      content: (
        <div className="space-y-3">
          {product.materials && (
            <p>
              <span className="font-medium text-ink">{t('compare.materials')}: </span>
              {product.materials}
            </p>
          )}
          {product.care && (
            <p>
              <span className="font-medium text-ink">{t('product.careLabel')}: </span>
              {product.care}
            </p>
          )}
        </div>
      ),
    });
  }

  if (product.ingredients) {
    items.push({ title: t('product.ingredients'), content: <p>{product.ingredients}</p> });
  }

  // Only what the store's own settings say. Promises about couriers and days
  // belong on the shipping page, where the owner writes them.
  const freeOver = quoteShipping(0).freeOver;
  items.push({
    title: t('product.shipping'),
    content: (
      <div className="space-y-2">
        {product.digital ? (
          <p>{t('checkout.digital')}</p>
        ) : (
          <>
            {freeOver && <p>{t('product.freeOver', { amount: formatMoney(freeOver, currency) })}.</p>}
            <p>{t('product.returns', { n: siteConfig.trust.guaranteeDays })}.</p>
          </>
        )}
        {product.shippingNote && <p>{product.shippingNote}</p>}
        <p className="flex flex-wrap gap-x-5 gap-y-1 pt-1">
          <Link href="/pages/shipping" className="font-medium text-ink link-underline">
            {t('product.shippingPolicy')}
          </Link>
          <Link href="/pages/returns" className="font-medium text-ink link-underline">
            {t('product.returnsPolicy')}
          </Link>
        </p>
      </div>
    ),
  });

  return (
    <div>
      <div className="max-w-prose">
        <h2 className="font-serif text-2xl">{t('product.about')}</h2>
        <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-ink-soft">{product.description}</p>
        {product.tagline && (
          <p className="mt-4 border-l-2 border-accent pl-4 font-serif text-lg italic text-ink">
            “{product.tagline}”
          </p>
        )}
      </div>
      <div className="mt-8">
        <Accordion items={items} defaultOpen={0} />
      </div>
    </div>
  );
}
