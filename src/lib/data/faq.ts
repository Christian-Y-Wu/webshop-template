import { siteConfig } from '@/config/site';
import { quoteShipping, shippableCountries } from '@/lib/shipping';
import type { FaqItem } from '@/lib/types';
import { baseCurrency, formatMoney } from '@/lib/utils';

/* Amounts, countries and days come from your settings, so an answer here (and
   the shop assistant, which reads them) can't promise something else. */
const { freeOver, price: rate } = quoteShipping(0.01);
const money = (amount: number) => formatMoney(amount, baseCurrency);
const days = siteConfig.trust.guaranteeDays;
const zones = siteConfig.checkout.shippingZones;

export const faqs: FaqItem[] = [
  {
    category: 'Shipping',
    question: 'How long does shipping take?',
    answer:
      'Orders are dispatched within 1–2 business days. Standard delivery takes 3–5 business days domestically and 5–10 business days internationally.',
  },
  {
    category: 'Shipping',
    question: 'Do you ship internationally?',
    answer:
      zones.length > 0
        ? `We ship to ${shippableCountries().length} countries. The checkout lists them, with the price for each. Outside our own customs area, duties may be charged on arrival.`
        : 'Yes, with tracked delivery. Outside our own customs area, duties may be charged on arrival.',
  },
  {
    category: 'Shipping',
    question: 'Is shipping really free?',
    answer:
      freeOver
        ? `Yes, on orders over ${money(freeOver)}. Below that, delivery${zones.length > 1 ? ' starts at' : ' costs'} ${money(rate)}, and the checkout shows it before you pay.`
        : `Delivery${zones.length > 1 ? ' starts at' : ' costs'} ${money(rate)}. The checkout shows it before you pay.`,
  },
  {
    category: 'Returns',
    question: 'What is your return policy?',
    answer:
      `We offer free, easy returns within ${days} days of delivery. Items should be unworn with tags attached. Write to us with your order number and we’ll email you a prepaid label.`,
  },
  {
    category: 'Returns',
    question: 'How do exchanges work?',
    answer:
      `Exchanges are free within ${days} days. Tell us what you’d like instead and we’ll reserve your new size or colour right away so it doesn’t sell out.`,
  },
  {
    category: 'Product',
    question: 'How do I find my size?',
    answer:
      'Each product page includes a detailed size guide with measurements and fit notes from real customers. If you’re between sizes, our team is happy to advise — just reach out.',
  },
  {
    category: 'Product',
    question: 'How should I care for my pieces?',
    answer:
      'Care instructions are listed on every product page. In general, washing cold and air-drying will keep natural fibres looking their best for years.',
  },
  {
    category: 'Orders',
    question: 'Can I change or cancel my order?',
    answer:
      'We move fast, but if you contact us within one hour of ordering we can usually make changes. After that, your order may already be on its way — but returns are always free.',
  },
  {
    category: 'Orders',
    question: 'How can I track my order?',
    answer:
      'You’ll receive a tracking link by email as soon as your order ships. Can’t find it? Write to us with your order number.',
  },
  {
    category: 'Payment',
    question: 'What payment methods do you accept?',
    answer:
      'We accept all major credit cards, PayPal, Apple Pay, Google Pay, Shop Pay and Klarna. All payments are encrypted and processed securely.',
  },
];

export const faqCategories = Array.from(new Set(faqs.map((f) => f.category ?? 'General')));
