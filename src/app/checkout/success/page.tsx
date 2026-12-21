import type { Metadata } from 'next';
import Link from 'next/link';
import { CheckCircle2, Clock, HelpCircle, XCircle } from 'lucide-react';
import { buildMetadata } from '@/lib/seo';
import { siteConfig } from '@/config/site';
import { formatMoney } from '@/lib/utils';
import { verifyPayment } from '@/lib/payments/verify';
import { CompleteOrder } from '@/components/cart/complete-order';

export const metadata: Metadata = buildMetadata({
  title: 'Your order',
  description: 'The status of your order.',
  path: '/checkout/success',
  noIndex: true,
});

type Param = string | string[] | undefined;

const COPY = {
  paid: { icon: CheckCircle2, tone: 'bg-success/10 text-success', title: 'Thank you — your order is confirmed' },
  pending: { icon: Clock, tone: 'bg-highlight/20 text-ink', title: 'Thank you — your payment is on its way' },
  failed: { icon: XCircle, tone: 'bg-sale/10 text-sale', title: 'Your payment didn’t go through' },
  unknown: { icon: HelpCircle, tone: 'bg-surface-muted text-ink-soft', title: 'We couldn’t look up that order' },
} as const;

export default async function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: Param; payment?: Param; order?: Param }>;
}) {
  const payment = await verifyPayment(await searchParams);
  const placed = payment.state === 'paid' || payment.state === 'pending';
  const currency = siteConfig.currencies.find((c) => c.code === siteConfig.defaultCurrency) ?? siteConfig.currencies[0];
  const { icon: Icon, tone, title } = COPY[payment.state];

  const body = {
    paid: payment.email
      ? `A receipt is on its way to ${payment.email}.`
      : `Questions about your order? Reach us at ${siteConfig.email}.`,
    pending: 'Your bank is still processing it. We’ll start on your order as soon as it clears; there’s nothing more you need to do.',
    failed: 'You haven’t been charged, and your cart is just as you left it. You can try again or choose another way to pay.',
    unknown: `If you completed a payment, it’s safe: check your email for the receipt, or write to ${siteConfig.email} and we’ll look into it.`,
  }[payment.state];

  return (
    <div className="container-page py-24 text-center">
      {/* Empties the cart, saves the order to this browser's history and
          records the `purchase` analytics event — but only for real orders. */}
      {placed && payment.id && (
        <CompleteOrder transactionId={payment.id} value={payment.total} paid={payment.state === 'paid'} />
      )}
      <div className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${tone}`}>
        <Icon size={32} />
      </div>
      <h1 className="mt-6 font-serif text-3xl">{title}</h1>
      <p className="mx-auto mt-3 max-w-md text-ink-soft">{body}</p>
      {placed && payment.total != null && (
        <p className="mt-6 font-serif text-2xl">{formatMoney(payment.total, currency)}</p>
      )}
      <Link href={payment.state === 'failed' ? '/checkout' : '/'} className="btn-primary mt-8">
        {payment.state === 'failed' ? 'Back to checkout' : 'Continue shopping'}
      </Link>
    </div>
  );
}
