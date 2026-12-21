import { siteConfig } from '@/config/site';
import { formatAmount } from '@/lib/money';
import { notify, type NotifyResult } from '@/lib/notify';

/* The email/webhook that tells the shop owner "you have an order". Every
   provider ends up here, so an order looks the same whoever took the money. */

export interface OrderNotice {
  reference: string;
  /** How it was paid, e.g. "Stripe" or "Bank transfer (not paid yet)". */
  payment: string;
  total: string;
  items: string[];
  email?: string;
  phone?: string;
  shipTo?: string;
  note?: string;
  /** Extra money rows (subtotal, discount, shipping, tax). */
  breakdown?: { label: string; value: string }[];
}

export const money = (amount: number, currency = siteConfig.defaultCurrency) =>
  `${formatAmount(amount, currency)} ${currency.toUpperCase()}`;

export function notifyOrder(order: OrderNotice): Promise<NotifyResult> {
  return notify({
    kind: 'order',
    subject: `New order ${order.reference} — ${order.total}`,
    replyTo: order.email || undefined,
    fields: [
      { label: 'Reference', value: order.reference },
      { label: 'Payment', value: order.payment },
      { label: 'Customer', value: order.email || 'not provided' },
      ...(order.phone ? [{ label: 'Phone', value: order.phone }] : []),
      { label: 'Ship to', value: order.shipTo || 'nothing to ship' },
      ...order.items.map((value, i) => ({ label: `Item ${i + 1}`, value })),
      ...(order.note ? [{ label: 'Note', value: order.note }] : []),
      ...(order.breakdown ?? []),
      { label: 'Total', value: order.total },
    ],
  });
}
