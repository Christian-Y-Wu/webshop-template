import type { AnnouncementItem } from '@/config/site';

/**
 * `{freeShipping}` in an announcement becomes the store's own free-shipping
 * limit, in the shopper's currency — so the bar can't promise another amount
 * than the checkout honours. No limit to name? Then there is no such offer,
 * and the message is left out.
 */
export function fillAnnouncements(items: AnnouncementItem[], freeShipping: string | null): AnnouncementItem[] {
  return items
    .filter((item) => freeShipping !== null || !item.text.includes('{freeShipping}'))
    .map((item) => ({ ...item, text: item.text.replaceAll('{freeShipping}', freeShipping ?? '') }));
}
