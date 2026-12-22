import { describe, expect, it } from 'vitest';
import { dictionaries, translate } from '@/lib/i18n/dictionaries';

const holes = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

describe('translations', () => {
  const en = dictionaries.en as Record<string, string>;

  it.each(Object.keys(dictionaries))('%s has every text, with the same blanks to fill', (locale) => {
    const texts = dictionaries[locale as keyof typeof dictionaries] as Record<string, string>;
    expect(Object.keys(texts).sort()).toEqual(Object.keys(en).sort());
    for (const [key, text] of Object.entries(en)) {
      expect(texts[key]?.trim(), key).toBeTruthy();
      expect(holes(texts[key]), key).toEqual(holes(text));
    }
  });

  it('fills in the blanks', () => {
    expect(translate('en', 'cart.count', { n: 3 })).toContain('3');
    expect(translate('en', 'cart.count', { n: 3 })).not.toContain('{');
  });
});
