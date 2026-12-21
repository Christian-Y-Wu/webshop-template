'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { siteConfig, type CurrencyConfig } from '@/config/site';
import { analytics } from '@/lib/analytics';
import { translate, type TranslationKey } from '@/lib/i18n/dictionaries';
import { checkDiscount, type DiscountCheck } from '@/lib/discounts';
import { computeTotals, type OrderTotals } from '@/lib/order-totals';
import { buildLine, maxQuantity, refreshLines, toPricedLines } from '@/lib/pricing';
import { getProductById } from '@/lib/data/products';
import type { CartLine, Product } from '@/lib/types';

/* ==========================================================================
   Store provider — cart, wishlist, compare, recently-viewed, currency & locale.
   Persists to localStorage and rehydrates on mount.
   ========================================================================== */

type AddLineInput = {
  product: Product;
  color?: string;
  size?: string;
  quantity?: number;
  giftWrap?: boolean;
};

interface StoreContextValue {
  hydrated: boolean;
  // Cart
  lines: CartLine[];
  cartCount: number;
  /** Goods + gift wrapping, before any discount. */
  subtotal: number;
  /** What the order costs right now, discount, shipping and tax included. */
  totals: OrderTotals;
  /** The code in use on the cart, drawer and checkout alike ('' = none). */
  discountCode: string;
  applyDiscountCode: (code: string) => DiscountCheck;
  removeDiscountCode: () => void;
  addLine: (input: AddLineInput) => void;
  updateQuantity: (id: string, quantity: number) => void;
  removeLine: (id: string) => void;
  toggleGiftWrap: (id: string, value: boolean) => void;
  clearCart: () => void;
  // Wishlist
  wishlist: string[];
  isWishlisted: (id: string) => boolean;
  toggleWishlist: (id: string) => void;
  // Compare
  compare: string[];
  isCompared: (id: string) => boolean;
  toggleCompare: (id: string) => void;
  // Recently viewed
  recentlyViewed: string[];
  addRecentlyViewed: (id: string) => void;
  // Saved for later
  savedForLater: CartLine[];
  saveForLater: (id: string) => void;
  moveToCart: (id: string) => void;
  // Currency & locale
  currency: CurrencyConfig;
  setCurrencyCode: (code: string) => void;
  locale: string;
  setLocale: (code: string) => void;
  t: (key: TranslationKey) => string;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const KEYS = {
  cart: 'aura:cart',
  discount: 'aura:discount',
  wishlist: 'aura:wishlist',
  compare: 'aura:compare',
  recent: 'aura:recent',
  saved: 'aura:saved',
  currency: 'aura:currency',
  locale: 'aura:locale',
};

function read<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [discountCode, setDiscountCode] = useState('');
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [compare, setCompare] = useState<string[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>([]);
  const [savedForLater, setSavedForLater] = useState<CartLine[]>([]);
  const [currencyCode, setCurrencyCode] = useState<string>(siteConfig.defaultCurrency);
  const [locale, setLocale] = useState<string>(siteConfig.defaultLanguage);

  // Rehydrate once on mount
  useEffect(() => {
    // Saved carts can be weeks old: bring prices, photos and stock up to date,
    // so the total on screen is the total the server will charge.
    const cart = refreshLines(read(KEYS.cart, []));
    setLines(cart);
    // A shared link such as /?discount=WELCOME10 applies the code by itself.
    const linked = new URLSearchParams(window.location.search).get('discount');
    const saved = read(KEYS.discount, '');
    const check = checkDiscount(linked || saved, Number.MAX_SAFE_INTEGER);
    setDiscountCode(check.ok ? check.discount.code : '');
    setWishlist(read(KEYS.wishlist, []));
    setCompare(read(KEYS.compare, []));
    setRecentlyViewed(read(KEYS.recent, []));
    setSavedForLater(refreshLines(read(KEYS.saved, [])));
    setCurrencyCode(read(KEYS.currency, siteConfig.defaultCurrency));
    setLocale(read(KEYS.locale, siteConfig.defaultLanguage));
    setHydrated(true);
  }, []);

  // Persist. Gated on the `hydrated` *state* (not a ref) so these can't fire
  // with stale pre-hydration values in the same commit as the rehydrate
  // effect above — a ref flips synchronously and would still read this
  // render's stale `lines` etc., overwriting localStorage with empty data
  // before the real values ever get applied (most visible with React
  // StrictMode's dev-mode double-invoked effects).
  useEffect(() => {
    if (hydrated) window.localStorage.setItem(KEYS.cart, JSON.stringify(lines));
  }, [hydrated, lines]);
  useEffect(() => {
    if (hydrated) window.localStorage.setItem(KEYS.discount, JSON.stringify(discountCode));
  }, [hydrated, discountCode]);
  useEffect(() => {
    if (hydrated) window.localStorage.setItem(KEYS.wishlist, JSON.stringify(wishlist));
  }, [hydrated, wishlist]);
  useEffect(() => {
    if (hydrated) window.localStorage.setItem(KEYS.compare, JSON.stringify(compare));
  }, [hydrated, compare]);
  useEffect(() => {
    if (hydrated) window.localStorage.setItem(KEYS.recent, JSON.stringify(recentlyViewed));
  }, [hydrated, recentlyViewed]);
  useEffect(() => {
    if (hydrated) window.localStorage.setItem(KEYS.saved, JSON.stringify(savedForLater));
  }, [hydrated, savedForLater]);
  useEffect(() => {
    if (hydrated) window.localStorage.setItem(KEYS.currency, JSON.stringify(currencyCode));
  }, [hydrated, currencyCode]);
  useEffect(() => {
    if (hydrated) window.localStorage.setItem(KEYS.locale, JSON.stringify(locale));
  }, [hydrated, locale]);

  // Keep <html lang> (and text direction, for RTL locales) in sync with the
  // visitor's language choice — screen readers and search engines read it.
  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.lang = locale;
    const lang = siteConfig.languages.find((l) => l.code === locale);
    document.documentElement.dir = lang?.dir ?? 'ltr';
  }, [hydrated, locale]);

  const addLine = (input: AddLineInput) => {
    const { product, color, size, quantity = 1, giftWrap = false } = input;
    // The cart is the one place that sees every add, from the product page,
    // quick view, rails and bundles alike — so the funnel event belongs here
    // rather than repeated in each of those components.
    analytics.addToCart(product, quantity);
    const line = buildLine(product, { color, size, quantity, giftWrap });
    const max = maxQuantity(product);
    setLines((prev) => {
      const existing = prev.find((l) => l.id === line.id);
      if (existing) {
        return prev.map((l) => (l.id === line.id ? { ...l, quantity: Math.min(max, l.quantity + quantity) } : l));
      }
      return [{ ...line, quantity: Math.min(max, quantity) }, ...prev];
    });
  };

  const updateQuantity = (id: string, quantity: number) => {
    if (quantity <= 0) return removeLine(id);
    setLines((prev) =>
      prev.map((l) => {
        if (l.id !== id) return l;
        const product = getProductById(l.productId);
        return { ...l, quantity: product ? Math.min(maxQuantity(product) || 1, quantity) : quantity };
      }),
    );
  };

  const removeLine = (id: string) => {
    // Read before updating, not inside the updater: React may invoke an
    // updater twice in StrictMode, which would double-count the event.
    const line = lines.find((l) => l.id === id);
    if (line) {
      analytics.removeFromCart(
        // `line.id` is the cart-line key (product + colour + size); the
        // product id is what an analytics report needs.
        { id: line.productId, slug: line.slug, title: line.title, price: line.price },
        line.quantity,
      );
    }
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const toggleGiftWrap = (id: string, value: boolean) =>
    setLines((prev) => prev.map((l) => (l.id === id ? { ...l, giftWrap: value } : l)));

  const clearCart = useCallback(() => {
    setLines([]);
    setDiscountCode('');
  }, []);

  const applyDiscountCode = (code: string): DiscountCheck => {
    const check = checkDiscount(code, subtotal);
    // A code that only misses its minimum is kept, so it starts working by
    // itself once the cart is big enough.
    if (check.ok || check.reason === 'minimum') setDiscountCode(check.discount.code);
    return check;
  };

  const toggleFrom = (setter: React.Dispatch<React.SetStateAction<string[]>>) => (id: string) =>
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev]));

  const addRecentlyViewed = (id: string) =>
    setRecentlyViewed((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 12));

  // Read first, then update both lists: nesting one setter inside another's
  // updater runs it twice in StrictMode.
  const saveForLater = (id: string) => {
    const line = lines.find((l) => l.id === id);
    if (!line) return;
    setSavedForLater((s) => (s.some((x) => x.id === id) ? s : [line, ...s]));
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const moveToCart = (id: string) => {
    const line = savedForLater.find((l) => l.id === id);
    if (!line) return;
    setLines((c) => (c.some((x) => x.id === id) ? c : [line, ...c]));
    setSavedForLater((prev) => prev.filter((l) => l.id !== id));
  };

  const currency = useMemo(
    () => siteConfig.currencies.find((c) => c.code === currencyCode) ?? siteConfig.currencies[0],
    [currencyCode],
  );

  const cartCount = useMemo(() => lines.reduce((sum, l) => sum + l.quantity, 0), [lines]);
  const totals = useMemo(() => computeTotals(toPricedLines(lines), discountCode), [lines, discountCode]);
  const { subtotal } = totals;

  const value: StoreContextValue = {
    hydrated,
    lines,
    cartCount,
    subtotal,
    totals,
    discountCode,
    applyDiscountCode,
    removeDiscountCode: () => setDiscountCode(''),
    addLine,
    updateQuantity,
    removeLine,
    toggleGiftWrap,
    clearCart,
    wishlist,
    isWishlisted: (id) => wishlist.includes(id),
    toggleWishlist: toggleFrom(setWishlist),
    compare,
    isCompared: (id) => compare.includes(id),
    toggleCompare: (id) =>
      setCompare((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev].slice(0, 4),
      ),
    recentlyViewed,
    addRecentlyViewed,
    savedForLater,
    saveForLater,
    moveToCart,
    currency,
    setCurrencyCode,
    locale,
    setLocale,
    t: (key) => translate(locale, key),
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within <StoreProvider>');
  return ctx;
}
