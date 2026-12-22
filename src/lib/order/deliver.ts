import { siteConfig } from '@/config/site';
import { withoutLinks } from '@/lib/form-submission';
import { escapeHtml, notify, sendCustomerMail, type NotifyResult } from '@/lib/notify';
import { siteUrl } from '@/lib/site-url';
import { formatMoney } from '@/lib/utils';
import { fill, mailTexts } from './mail-texts';
import type { OrderStatus, OrderSummary } from './types';

/* ==========================================================================
   DELIVER AN ORDER — to the store, and to the customer.

   The store gets everything it needs to pack a parcel: items with colour and
   size, the address, the note, what was paid and where. The customer gets a
   confirmation in the language they shopped in.
   ========================================================================== */

const STATUS: Record<OrderStatus, string> = {
  paid: 'Paid',
  pending: 'Not paid yet — the payment is being processed',
  due: 'Not paid — the buyer has your payment instructions',
  external: 'Sent to your payment link — check there that it was paid',
};

const SUBJECT: Record<OrderStatus, string> = {
  paid: 'New order',
  pending: 'Order awaiting payment',
  due: 'New order, awaiting payment',
  external: 'New order, check the payment',
};

function money(s: OrderSummary, amount: number, locale?: string): string {
  return formatMoney(amount, { code: s.currency, rate: 1, locale });
}

export async function deliverOrder(
  summary: OrderSummary,
  { toCustomer = true }: { toCustomer?: boolean } = {},
): Promise<NotifyResult> {
  const m = (amount: number) => `${money(summary, amount)} ${summary.currency}`;
  const optional = (label: string, value: string | undefined) => (value ? [{ label, value }] : []);

  const result = await notify({
    kind: 'order',
    subject: `${SUBJECT[summary.status]} ${summary.reference} — ${m(summary.total)}`,
    replyTo: summary.email,
    details: summary,
    fields: [
      { label: 'Reference', value: summary.reference },
      { label: 'Payment', value: `${STATUS[summary.status]} (${summary.provider})` },
      ...summary.lines.map((line, i) => ({
        label: `Item ${i + 1}`,
        value: `${line.quantity}× ${line.title} — ${m(line.amount)}`,
      })),
      ...(summary.giftWrap > 0 ? [{ label: 'Gift wrapping', value: m(summary.giftWrap) }] : []),
      ...(summary.discount > 0
        ? [{ label: 'Discount', value: `${summary.discountCode ?? 'Code'} −${m(summary.discount)}` }]
        : []),
      { label: 'Shipping', value: m(summary.shipping) },
      ...(summary.tax > 0 ? [{ label: summary.taxIncluded ? 'Tax (included)' : 'Tax', value: m(summary.tax) }] : []),
      { label: 'Total', value: m(summary.total) },
      ...optional('Customer', summary.name),
      ...optional('Email', summary.email),
      ...optional('Phone', summary.phone),
      {
        label: 'Delivery',
        value:
          summary.method === 'pickup'
            ? 'Collects it in person'
            : summary.method === 'digital'
              ? 'Digital — send it by email'
              : (summary.address?.join('\n') ?? 'No address given'),
      },
      ...optional('Note', summary.note),
    ],
  });

  if (toCustomer && siteConfig.checkout.customerEmails && summary.email && summary.status !== 'external') {
    await sendCustomerMail({ to: summary.email, ...confirmation(summary) });
  }
  return result;
}

/** The customer's copy. Exported for the tests. */
export function confirmation(summary: OrderSummary): { subject: string; html: string; text: string } {
  const t = mailTexts(summary.locale);
  const m = (amount: number) => money(summary, amount, summary.locale);
  const { checkout, features, name: store } = siteConfig;

  const intro = summary.status === 'paid' ? t.orderPaid : summary.status === 'pending' ? t.orderPending : t.orderDue;

  const rows: [string, string][] = [
    ...summary.lines.map((l): [string, string] => [`${l.quantity} × ${l.title}`, m(l.amount)]),
    ...(summary.giftWrap > 0 ? [[t.giftWrap, m(summary.giftWrap)] as [string, string]] : []),
    ...(summary.discount > 0 ? [[t.discount, `−${m(summary.discount)}`] as [string, string]] : []),
    ...(summary.method === 'ship'
      ? [[t.shipping, summary.shipping > 0 ? m(summary.shipping) : t.free] as [string, string]]
      : []),
    ...(summary.tax > 0 && !summary.taxIncluded ? [[t.tax, m(summary.tax)] as [string, string]] : []),
    [t.total, m(summary.total)],
    ...(summary.tax > 0 && summary.taxIncluded ? [[t.taxIncluded, m(summary.tax)] as [string, string]] : []),
  ];

  // Nobody has paid for an unpaid order, so anyone could have typed what it
  // says: no web addresses from the form in a mail with the store's name on it.
  const typed = (line: string) => (summary.status === 'paid' ? line : withoutLinks(line));
  const where =
    summary.method === 'pickup'
      ? { label: t.pickup, lines: checkout.pickupInstructions.split('\n') }
      : summary.method === 'digital'
        ? { label: t.digital, lines: [] }
        : { label: t.deliverTo, lines: (summary.address ?? []).map(typed).filter(Boolean) };

  const howToPay = summary.status === 'due' ? checkout.instructions.trim() : '';
  const withdraw =
    features.withdrawalForm && summary.method !== 'digital' ? fill(t.withdraw, { url: `${siteUrl}/pages/withdraw` }) : '';

  const text = [
    intro,
    `${t.reference}: ${summary.reference}`,
    rows.map(([a, b]) => `${a}: ${b}`).join('\n'),
    [where.label, ...where.lines].join('\n'),
    howToPay && `${t.howToPay}\n${howToPay}`,
    t.questions,
    withdraw,
    store,
  ]
    .filter(Boolean)
    .join('\n\n');

  const p = (content: string, style = '') => `<p style="margin:0 0 18px;${style}">${content}</p>`;
  const multiline = (content: string) => escapeHtml(content).replace(/\n/g, '<br>');
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.6;color:#1a1816;max-width:560px">',
    p(escapeHtml(intro)),
    p(`${escapeHtml(t.reference)}: <strong>${escapeHtml(summary.reference)}</strong>`),
    '<table style="width:100%;border-collapse:collapse;margin:0 0 18px">',
    ...rows.map(([label, value]) => {
      const strong = label === t.total ? 'font-weight:600;border-top:1px solid #ddd;' : '';
      return `<tr><td style="padding:6px 12px 6px 0;${strong}">${escapeHtml(label)}</td><td style="padding:6px 0;text-align:right;white-space:nowrap;${strong}">${escapeHtml(value)}</td></tr>`;
    }),
    '</table>',
    p(`<strong>${escapeHtml(where.label)}</strong>${where.lines.length ? '<br>' : ''}${where.lines.map(escapeHtml).join('<br>')}`),
    howToPay ? p(`<strong>${escapeHtml(t.howToPay)}</strong><br>${multiline(howToPay)}`) : '',
    p(escapeHtml(t.questions)),
    withdraw ? p(escapeHtml(withdraw), 'font-size:13px;color:#666') : '',
    p(escapeHtml(store), 'color:#666'),
    '</div>',
  ].join('');

  return { subject: fill(t.orderSubject, { ref: summary.reference, store }), html, text };
}
