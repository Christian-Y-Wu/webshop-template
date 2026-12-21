import type { Review } from '@/lib/types';
import { demoProductIds } from '@/lib/data/products';
import customReviewsJson from './custom-reviews.json';

/* ==========================================================================
   REVIEWS

   YOUR reviews live in `custom-reviews.json`. A review written on a product
   page is sent to you (email or webhook, see src/lib/notify.ts) with a JSON
   block at the end: paste that block into the file to publish it.

   The pool below is placeholder text for the DEMO products only. It is never
   shown on a product of your own — invented customers are illegal in the EU,
   the UK and the US, and shoppers can tell.
   ========================================================================== */

export const customReviews = customReviewsJson as unknown as Review[];

const REVIEW_POOL: Omit<Review, 'id' | 'productId'>[] = [
  {
    author: 'Eleanor V.',
    location: 'London, UK',
    rating: 5,
    title: 'Exceeded my expectations',
    body: 'The quality is genuinely exceptional. The fabric feels substantial and the fit is spot on. I’ve already ordered a second in another colour.',
    date: '2026-06-18',
    verified: true,
    helpful: 42,
    hasImage: true,
    fit: 'True to size',
  },
  {
    author: 'Marcus T.',
    location: 'Berlin, DE',
    rating: 5,
    title: 'Beautifully made',
    body: 'Arrived in gorgeous packaging within two days. Every detail feels considered — you can tell it’s built to last.',
    date: '2026-06-11',
    verified: true,
    helpful: 28,
  },
  {
    author: 'Priya S.',
    location: 'Toronto, CA',
    rating: 4,
    title: 'Lovely, runs slightly large',
    body: 'Really happy with this. The colour is true to the photos. I’d size down if you’re between sizes, but otherwise perfect.',
    date: '2026-06-04',
    verified: true,
    helpful: 19,
    hasImage: true,
    fit: 'Runs large',
  },
  {
    author: 'Sofie L.',
    location: 'Copenhagen, DK',
    rating: 5,
    title: 'My new favourite',
    body: 'I wear this constantly. It’s become the first thing I reach for. Comfortable, elegant, and holds up beautifully after washing.',
    date: '2026-05-29',
    verified: true,
    helpful: 35,
    hasVideo: true,
    fit: 'True to size',
  },
  {
    author: 'James K.',
    location: 'Melbourne, AU',
    rating: 5,
    title: 'Worth every penny',
    body: 'Premium quality without the inflated price. Shipping was fast even to Australia and the return policy gave me peace of mind.',
    date: '2026-05-20',
    verified: true,
    helpful: 22,
  },
  {
    author: 'Amara N.',
    location: 'New York, US',
    rating: 4,
    title: 'Great, minor note',
    body: 'Excellent overall. Took a day or two to soften up but now it’s perfect. Would recommend to a friend.',
    date: '2026-05-12',
    verified: true,
    helpful: 11,
    fit: 'True to size',
  },
];

export function getReviews(productId: string): Review[] {
  const own = customReviews.filter((r) => r.productId === productId);
  if (!demoProductIds.has(productId)) return own;
  return [...own, ...REVIEW_POOL.map((r, i) => ({ ...r, id: `${productId}-r${i}`, productId }))];
}

export interface RatingRow {
  stars: number;
  count: number;
  percent: number;
}

/** Ratings distribution (5→1 stars) for the histogram. */
export function ratingBreakdown(productId: string, average: number, total: number): RatingRow[] {
  if (!demoProductIds.has(productId)) {
    // Real product: count the reviews that are actually there.
    const reviews = getReviews(productId);
    return [5, 4, 3, 2, 1].map((stars) => {
      const count = reviews.filter((r) => Math.round(r.rating) === stars).length;
      return { stars, count, percent: reviews.length ? Math.round((count / reviews.length) * 100) : 0 };
    });
  }
  const weights = average >= 4.7 ? [0.82, 0.13, 0.03, 0.01, 0.01] : [0.62, 0.22, 0.1, 0.04, 0.02];
  return weights.map((w, i) => ({
    stars: 5 - i,
    count: Math.round(total * w),
    percent: Math.round(w * 100),
  }));
}
