import type { CartLine } from '@/lib/types';

/* ==========================================================================
   ORDER HISTORY — the orders placed from this browser.

   The template has no order database, so the account page shows what this
   browser actually bought instead of sample orders. The order is parked as
   "pending" before the redirect to the payment provider and only moves into
   the history once the success page has verified it.
   ========================================================================== */

export interface PastOrder {
  reference: string;
  placedAt: string;
  total: number;
  currency: string;
  lines: CartLine[];
  status: 'Paid' | 'Awaiting payment';
}

export type PendingOrder = Pick<PastOrder, 'total' | 'currency' | 'lines'>;

const HISTORY_KEY = 'aura:orders';
const PENDING_KEY = 'aura:pending-order';
const MAX_ORDERS = 30;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Private mode or a full disk: the order itself is unaffected. */
  }
}

export function readOrders(): PastOrder[] {
  const orders = read<PastOrder[]>(HISTORY_KEY, []);
  return Array.isArray(orders) ? orders : [];
}

export function parkOrder(order: PendingOrder) {
  write(PENDING_KEY, order);
}

export function recordOrder(order: PastOrder) {
  // Same reference again = a refreshed success page, or a pending payment
  // that has since cleared. Replace, never duplicate.
  const previous = readOrders();
  const existing = previous.find((o) => o.reference === order.reference);
  const next = existing
    ? previous.map((o) => (o === existing ? { ...o, status: order.status } : o))
    : [order, ...previous];
  write(HISTORY_KEY, next.slice(0, MAX_ORDERS));
}

/** Move the parked order into the history. False when it's already there. */
export function completeParkedOrder(reference: string, total: number | undefined, paid: boolean): boolean {
  const status = paid ? 'Paid' : 'Awaiting payment';
  const known = readOrders().find((o) => o.reference === reference);
  if (known) {
    recordOrder({ ...known, status });
    return false;
  }
  const pending = read<PendingOrder | null>(PENDING_KEY, null);
  if (pending) {
    recordOrder({
      ...pending,
      reference,
      total: total ?? pending.total,
      placedAt: new Date().toISOString(),
      status,
    });
    window.localStorage.removeItem(PENDING_KEY);
  }
  return true;
}
