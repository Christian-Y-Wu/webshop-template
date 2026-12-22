import type { DeliveryMethod } from '@/lib/shipping';
import type { OrderTotals } from '@/lib/order-totals';
import type { CustomerDetails } from './address';
import type { PricedLine } from './price-cart';

/** Everything a payment provider and an order email need to know. */
export interface Order {
  /** Human-readable and unguessable: "261221-K7QX2M". */
  reference: string;
  lines: PricedLine[];
  totals: OrderTotals;
  currency: string;
  method: DeliveryMethod;
  customer: CustomerDetails;
  /** Paid with a wallet: the provider collects who and where, not our form. */
  express?: boolean;
  /** The language the buyer shopped in, for the confirmation email. */
  locale: string;
  /** Scheme + host of the store, for building return URLs. */
  origin: string;
}

/**
 * paid     money received
 * pending  the provider is still processing it (bank debits, some transfers)
 * due      nothing taken yet: invoice, or pay on collection
 * external sent to a payment link; only that provider knows whether it was paid
 */
export type OrderStatus = 'paid' | 'pending' | 'due' | 'external';

/** An order as it reads in an email — also after a trip through a provider. */
export interface OrderSummary {
  reference: string;
  provider: string;
  status: OrderStatus;
  currency: string;
  lines: { title: string; quantity: number; amount: number }[];
  giftWrap: number;
  discount: number;
  discountCode?: string;
  shipping: number;
  tax: number;
  taxIncluded: boolean;
  total: number;
  method: DeliveryMethod;
  email?: string;
  name?: string;
  phone?: string;
  note?: string;
  address?: string[];
  locale: string;
}
