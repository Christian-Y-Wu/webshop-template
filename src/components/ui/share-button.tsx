'use client';

import { Share2 } from 'lucide-react';
import { useStore } from '@/components/providers/store-provider';
import { useUI } from '@/components/providers/ui-provider';
import { siteConfig } from '@/config/site';
import type { TranslationKey } from '@/lib/i18n/dictionaries';
import { shareLink } from '@/lib/share';
import { cn } from '@/lib/utils';

export function ShareButton({
  path,
  title,
  labelKey = 'share.button',
  iconOnly = false,
  className,
}: {
  /** A path on this site, or a function that builds one when pressed. */
  path: string | (() => string);
  title: string;
  labelKey?: TranslationKey;
  iconOnly?: boolean;
  className?: string;
}) {
  const { t } = useStore();
  const { toast } = useUI();
  if (!siteConfig.features.sharing) return null;

  async function share() {
    const result = await shareLink(typeof path === 'function' ? path() : path, title);
    if (result === 'copied') toast({ title: t('share.copied'), variant: 'success' });
    if (result === 'failed') toast({ title: t('share.failed') });
  }

  return (
    <button
      type="button"
      onClick={share}
      aria-label={iconOnly ? t(labelKey) : undefined}
      className={cn('inline-flex items-center gap-1.5 text-sm text-ink-muted hover:text-ink', className)}
    >
      <Share2 size={16} aria-hidden /> {!iconOnly && t(labelKey)}
    </button>
  );
}
