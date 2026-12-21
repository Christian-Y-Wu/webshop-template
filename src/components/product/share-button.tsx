'use client';

import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { useUI } from '@/components/providers/ui-provider';

/** Share the exact variant: the native share sheet on phones, a copied link
 *  everywhere else. */
export function ShareButton({ title, color, size }: { title: string; color?: string; size?: string }) {
  const { toast } = useUI();
  const [copied, setCopied] = useState(false);

  async function share() {
    const url = new URL(window.location.origin + window.location.pathname);
    if (color) url.searchParams.set('color', color);
    if (size) url.searchParams.set('size', size);

    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      // Rejects when the visitor closes the sheet, which isn't an error.
      await navigator.share({ title, url: url.href }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({ title: 'Link copied', description: title, variant: 'success' });
    } catch {
      toast({ title: 'Couldn’t copy the link', description: 'Copy it from the address bar instead.' });
    }
  }

  return (
    <button type="button" onClick={share} className="btn-outline shrink-0 px-4 py-3" aria-label="Share this product">
      {copied ? <Check size={16} /> : <Share2 size={16} />}
    </button>
  );
}
