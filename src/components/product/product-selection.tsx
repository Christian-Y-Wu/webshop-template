'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Product } from '@/lib/types';

/* The chosen colour and size, shared by the gallery (which photo to show) and
   the buy box (what goes in the cart). A link such as ?color=Fog&size=M opens
   with that variant selected, which is what the Share button and the product
   feed hand out. */

interface Selection {
  color?: string;
  size?: string;
  setColor: (color: string) => void;
  setSize: (size: string) => void;
}

const SelectionContext = createContext<Selection | null>(null);

export function ProductSelectionProvider({ product, children }: { product: Product; children: React.ReactNode }) {
  const [color, setColorState] = useState(product.colors?.[0]?.name);
  const [size, setSizeState] = useState<string | undefined>();

  // After mount, not during render: these pages are prerendered without a
  // query string, and reading it earlier would mismatch the static HTML.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linkedColor = params.get('color');
    const linkedSize = params.get('size');
    if (linkedColor && product.colors?.some((c) => c.name === linkedColor)) setColorState(linkedColor);
    if (linkedSize && product.sizes?.includes(linkedSize)) setSizeState(linkedSize);
  }, [product]);

  const setColor = useCallback((c: string) => setColorState(c), []);
  const setSize = useCallback((s: string) => setSizeState(s), []);
  const value = useMemo(() => ({ color, size, setColor, setSize }), [color, size, setColor, setSize]);

  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function useProductSelection(): Selection {
  const ctx = useContext(SelectionContext);
  if (!ctx) throw new Error('useProductSelection must be used within <ProductSelectionProvider>');
  return ctx;
}
