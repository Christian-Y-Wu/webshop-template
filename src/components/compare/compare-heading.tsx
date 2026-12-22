'use client';

import { useStore } from '@/components/providers/store-provider';

export function CompareHeading() {
  const { t } = useStore();
  return (
    <header className="mb-10">
      <h1 className="font-serif text-3xl lg:text-4xl">{t('compare.title')}</h1>
      <p className="mt-2 text-ink-soft">{t('compare.intro')}</p>
    </header>
  );
}
