'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { siteConfig, type CurrencyConfig } from '@/config/site';
import { analytics } from '@/lib/analytics';
import { lineId, MAX_PER_LINE, reconcile, roomFor } from '@/lib/cart';
import { imageFor, priceFor, productMapById } from '@/lib/data/products';
import { findDiscount } from '@/lib/discounts';
import { translate, type TranslationKey, type TranslationValues } from '@/lib/i18n/dictionaries';
import { computeTotals, type OrderTotals, type TotalsInput } from '@/lib/order-totals';
import type { CartLine, Product } from '@/lib/types';

/* ==========================================================================
   Store provider — cart, wishlist, compare, recently-viewed, currency & locale.
   Persists to localStorage, rehydrates on mount and follows changes made in
   another tab. A stored cart is brought up to date with the catalogue first
   (src/lib/cart.ts), so the cart never shows a price checkout won't honour.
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
  /** Items plus gift wrapping, before discounts, shipping and tax. */
  subtotal: number;
  /** The whole sum for this cart, with the code the shopper entered. */
  totals: OrderTotals;
  /** The lines as `computeTotals` wants them, collections included. */
  pricedLines: TotalsInput[];
  /** One code for the drawer, the cart page and checkout alike. */
  discountCode: string;
  setDiscountCode: (code: string) => void;
  /** True when a saved cart had to be changed: a new price, or sold out. */
  cartRefreshed: boolean;
  /** Adds up to what is in stock, and returns how many that was. */
  addLine: (input: AddLineInput) => number;
  /** How many this line can hold at most, given the stock. */
  maxQuantity: (id: string) => number;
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
  t: (key: TranslationKey, values?: TranslationValues) => string;
}

const StoreContext = createContext<StoreContextValue | null>(null);

const KEYS = {
  cart: 'aura:cart',
  wishlist: 'aura:wishlist',
  compare: 'aura:compare',
  recent: 'aura:recent',
  saved: 'aura:saved',
  code: 'aura:code',
  currency: 'aura:currency',
  locale: 'aura:locale',
};

function read(key: string): unknown {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode or a full disk: the cart still works for this visit.
  }
}

/** Ids of products that still exist — a stored list can name old ones. */
function readIds(key: string): string[] {
  const value = read(key);
  if (!Array.isArray(value)) return [];
  return value.filter((id): id is string => typeof id === 'string' && productMapById.has(id));
}

function readCurrency(): string {
  const code = read(KEYS.currency);
  return siteConfig.currencies.find((c) => c.code === code)?.code ?? siteConfig.defaultCurrency;
}

function readLocale(): string {
  const code = read(KEYS.locale);
  return siteConfig.languages.find((l) => l.code === code)?.code ?? siteConfig.defaultLanguage;
}

function readCode(): string {
  const code = read(KEYS.code);
  return typeof code === 'string' ? code.slice(0, 60) : '';
}

/** A link such as /?discount=WELCOME10 applies the code by itself. */
function linkedCode(): string | undefined {
  const code = new URLSearchParams(window.location.search).get('discount');
  return code ? findDiscount(code)?.code : undefined;
}

function usePersisted(ready: boolean, key: string, value: unknown) {
  useEffect(() => {
    if (ready) write(key, value);
  }, [ready, key, value]);
}

/** Four fit side by side on a laptop; more is a spreadsheet. */
const MAX_COMPARE = 4;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [wishlist, setWishlist] = useState<string[]>([]);
  const [compare, setCompare] = useState<string[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<string[]>([]);
  const [savedForLater, setSavedForLater] = useState<CartLine[]>([]);
  const [discountCode, setDiscountCode] = useState('');
  const [cartRefreshed, setCartRefreshed] = useState(false);
  const [currencyCode, setCurrencyCode] = useState<string>(siteConfig.defaultCurrency);
  const [locale, setLocale] = useState<string>(siteConfig.defaultLanguage);

  // Rehydrate once on mount
  useEffect(() => {
    const cart = reconcile(read(KEYS.cart));
    setLines(cart.lines);
    setCartRefreshed(cart.changed);
    setWishlist(readIds(KEYS.wishlist));
    setCompare(readIds(KEYS.compare).slice(0, MAX_COMPARE));
    setRecentlyViewed(readIds(KEYS.recent));
    setSavedForLater(reconcile(read(KEYS.saved)).lines);
    setDiscountCode(linkedCode() ?? readCode());
    setCurrencyCode(readCurrency());
    setLocale(readLocale());
    setHydrated(true);
  }, []);

  // The same store open in two tabs: take over what the other one saved.
  // `storage` only fires in the OTHER tabs, and only when a value changed, so
  // writing it back below doesn't bounce.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEYS.cart || e.key === null) setLines(reconcile(read(KEYS.cart)).lines);
      if (e.key === KEYS.saved || e.key === null) setSavedForLater(reconcile(read(KEYS.saved)).lines);
      if (e.key === KEYS.wishlist || e.key === null) setWishlist(readIds(KEYS.wishlist));
      if (e.key === KEYS.compare || e.key === null) setCompare(readIds(KEYS.compare));
      if (e.key === KEYS.code || e.key === null) setDiscountCode(readCode());
      if (e.key === KEYS.currency) setCurrencyCode(readCurrency());
      if (e.key === KEYS.locale) setLocale(readLocale());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Persist. Gated on the `hydrated` *state* (not a ref) so these can't fire
  // with stale pre-hydration values in the same commit as the rehydrate
  // effect above — a ref flips synchronously and would still read this
  // render's stale `lines` etc., overwriting localStorage with empty data
  // before the real values ever get applied (most visible with React
  // StrictMode's dev-mode double-invoked effects).
  usePersisted(hydrated, KEYS.cart, lines);
  usePersisted(hydrated, KEYS.wishlist, wishlist);
  usePersisted(hydrated, KEYS.compare, compare);
  usePersisted(hydrated, KEYS.recent, recentlyViewed);
  usePersisted(hydrated, KEYS.saved, savedForLater);
  usePersisted(hydrated, KEYS.code, discountCode);
  usePersisted(hydrated, KEYS.currency, currencyCode);
  usePersisted(hydrated, KEYS.locale, locale);

  // Keep <html lang> (and text direction, for RTL locales) in sync with the
  // visitor's language choice — screen readers and search engines read it.
  useEffect(() => {
    if (!hydrated) return;
    document.documentElement.lang = locale;
    const lang = siteConfig.languages.find((l) => l.code === locale);
    document.documentElement.dir = lang?.dir ?? 'ltr';
  }, [hydrated, locale]);

  const addLine = (input: AddLineInput): number => {
    const { product, size, giftWrap = false } = input;
    const color = input.color ?? product.colors?.[0]?.name;
    const id = lineId(product.id, color, size);
    const wanted = Math.max(1, Math.floor(input.quantity ?? 1));
    const added = Math.min(wanted, roomFor(lines, product.id));
    if (added <= 0) return 0;
    const price = priceFor(product, size);
    // The cart is the one place that sees every add, from the product page,
    // quick view, rails and bundles alike — so the funnel event belongs here
    // rather than repeated in each of those components.
    analytics.addToCart({ ...product, price }, added);
    setLines((prev) => {
      // Counted again on the current list: two adds can land in one render.
      const quantity = Math.min(wanted, roomFor(prev, product.id));
      if (quantity <= 0) return prev;
      if (prev.some((l) => l.id === id)) {
        return prev.map((l) => (l.id === id ? { ...l, price, quantity: l.quantity + quantity } : l));
      }
      const newLine: CartLine = {
        id,
        productId: product.id,
        title: product.title,
        slug: product.slug,
        price,
        compareAtPrice: product.compareAtPrice,
        image: imageFor(product, color),
        color,
        size,
        quantity,
        giftWrap: giftWrap && !product.digital,
        digital: product.digital,
      };
      return [newLine, ...prev];
    });
    return added;
  };

  const maxQuantity = (id: string) => {
    const line = lines.find((l) => l.id === id);
    return line ? roomFor(lines, line.productId, id) : MAX_PER_LINE;
  };

  const updateQuantity = (id: string, quantity: number) => {
    if (quantity <= 0) return removeLine(id);
    setLines((prev) =>
      prev.map((l) =>
        l.id === id ? { ...l, quantity: Math.max(1, Math.min(quantity, roomFor(prev, l.productId, id))) } : l,
      ),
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
    setLines((prev) => prev.map((l) => (l.id === id && !l.digital ? { ...l, giftWrap: value } : l)));

  const clearCart = () => {
    setLines([]);
    // A code belongs to the order it was used on.
    setDiscountCode('');
    setCartRefreshed(false);
  };

  const toggleFrom = (setter: React.Dispatch<React.SetStateAction<string[]>>) => (id: string) =>
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev]));

  const addRecentlyViewed = (id: string) =>
    setRecentlyViewed((prev) => [id, ...prev.filter((x) => x !== id)].slice(0, 12));

  const saveForLater = (id: string) => {
    const line = lines.find((l) => l.id === id);
    if (!line) return;
    setSavedForLater((prev) => [line, ...prev.filter((l) => l.id !== id)]);
    setLines((prev) => prev.filter((l) => l.id !== id));
  };

  const moveToCart = (id: string) => {
    const line = savedForLater.find((l) => l.id === id);
    if (!line) return;
    setLines((prev) => {
      const room = roomFor(prev, line.productId);
      if (room === 0) return prev;
      const quantity = Math.min(line.quantity, room);
      return prev.some((l) => l.id === id)
        ? prev.map((l) => (l.id === id ? { ...l, quantity: l.quantity + quantity } : l))
        : [{ ...line, quantity }, ...prev];
    });
    setSavedForLater((prev) => prev.filter((l) => l.id !== id));
  };

  const currency = useMemo(
    () => siteConfig.currencies.find((c) => c.code === currencyCode) ?? siteConfig.currencies[0],
    [currencyCode],
  );

  const cartCount = useMemo(() => lines.reduce((sum, l) => sum + l.quantity, 0), [lines]);
  const pricedLines: (CartLine & TotalsInput)[] = useMemo(
    () => lines.map((l) => ({ ...l, collections: productMapById.get(l.productId)?.collections })),
    [lines],
  );
  // Exactly the formula the server runs before charging anything.
  const totals = useMemo(
    () =>
      computeTotals(pricedLines, discountCode || undefined, {
        method: pricedLines.length > 0 && pricedLines.every((l) => l.digital) ? 'digital' : 'ship',
      }),
    [pricedLines, discountCode],
  );

  const value: StoreContextValue = {
    hydrated,
    lines,
    cartCount,
    subtotal: totals.subtotal,
    totals,
    pricedLines,
    discountCode,
    setDiscountCode: (code) => setDiscountCode(code.trim().slice(0, 60)),
    cartRefreshed,
    addLine,
    maxQuantity,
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
        prev.includes(id) ? prev.filter((x) => x !== id) : [id, ...prev].slice(0, MAX_COMPARE),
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
    t: (key, values) => translate(locale, key, values),
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within <StoreProvider>');
  return ctx;
}
