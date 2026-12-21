/**
 * `{freeShipping}` in an announcement becomes the store's own free-shipping
 * threshold, in the shopper's currency — so the bar can't promise another
 * amount than the checkout honours.
 */
export function fillAnnouncement(text: string, freeShipping: string): string {
  return text.replaceAll('{freeShipping}', freeShipping);
}
