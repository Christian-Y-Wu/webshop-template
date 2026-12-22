import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { OrderResult } from '@/components/cart/order-result';
import { checkPayment, type PaymentCheck } from '@/lib/payments';
import { PAYMENT_COOKIE, readPaymentCookie } from '@/lib/payments/return-cookie';
import { buildMetadata } from '@/lib/seo';

/* ==========================================================================
   /checkout/success — where every provider sends the buyer afterwards.

   Being here proves nothing: the address can be typed. The payment is looked
   up at the provider, and the page says what the provider says.
   ========================================================================== */

export const metadata: Metadata = buildMetadata({
  title: 'Your order',
  description: 'The status of your order.',
  path: '/checkout/success',
  noIndex: true,
});

type PageProps = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function findPayment(params: Record<string, string | string[] | undefined>): Promise<PaymentCheck> {
  const id = (name: string) => {
    const value = params[name];
    // Ids go into a provider's API address: letters, digits, _ and - only.
    return typeof value === 'string' && /^[A-Za-z0-9_-]{6,120}$/.test(value) ? value : undefined;
  };

  const session = id('session_id');
  if (session) return checkPayment('stripe', session);
  const order = id('order');
  if (params.provider === 'paypal' && order) return checkPayment('paypal', order);

  const waiting = readPaymentCookie((await cookies()).get(PAYMENT_COOKIE)?.value);
  return waiting ? checkPayment(waiting.provider, waiting.id) : { state: 'unknown' };
}

/** j•••@example.com — enough to recognise your own, useless to anyone else. */
function maskEmail(email?: string): string | undefined {
  const at = email?.lastIndexOf('@') ?? -1;
  return email && at > 0 ? `${email[0]}•••${email.slice(at)}` : undefined;
}

export default async function CheckoutSuccessPage({ searchParams }: PageProps) {
  const payment = await findPayment(await searchParams);
  return (
    <OrderResult
      state={payment.state}
      id={payment.id}
      reference={payment.reference}
      total={payment.total}
      email={maskEmail(payment.email)}
    />
  );
}
