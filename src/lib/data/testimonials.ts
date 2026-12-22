import { siteConfig } from '@/config/site';
import type { Testimonial } from '@/lib/types';

export const testimonials: Testimonial[] = [
  {
    id: 't1',
    quote:
      'The quality is genuinely exceptional. The Aria sweater has become the piece I reach for every single day — it just gets better with wear.',
    author: 'Eleanor V.',
    role: 'Verified Buyer · London',
    rating: 5,
  },
  {
    id: 't2',
    quote:
      'Beautiful packaging, fast shipping, and everything looks even better in person. This is how online shopping should feel.',
    author: 'Marcus T.',
    role: 'Verified Buyer · Berlin',
    rating: 5,
  },
  {
    id: 't3',
    quote:
      `I furnished half my living room with ${siteConfig.name} pieces. The ceramics and textiles have this quiet, timeless quality I couldn’t find anywhere else.`,
    author: 'Priya S.',
    role: 'Verified Buyer · Toronto',
    rating: 5,
  },
  {
    id: 't4',
    quote:
      'Customer service went above and beyond to help me with a sizing exchange. Effortless, warm, and genuinely human.',
    author: 'Sofie L.',
    role: 'Verified Buyer · Copenhagen',
    rating: 5,
  },
  {
    id: 't5',
    quote:
      'Finally a brand where “premium” isn’t just marketing. Thoughtful details everywhere, and it’s clear things are made to last.',
    author: 'James K.',
    role: 'Verified Buyer · Melbourne',
    rating: 5,
  },
];
