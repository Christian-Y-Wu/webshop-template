import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/* Every theme's small grey text and accent text, against every background it
   can stand on. 4.5:1 is WCAG AA. Changed a colour in globals.css and this
   fails? Darken it a little (or lighten it, in a dark theme). */

type Rgb = [number, number, number];
const css = readFileSync('src/app/globals.css', 'utf8');

function token(selector: string, name: string): Rgb | null {
  const start = css.indexOf(`\n${selector} {`);
  const block = css.slice(start, css.indexOf('}', start));
  const value = new RegExp(`--color-${name}: ([\\d ]+);`).exec(block)?.[1];
  return value ? (value.trim().split(/\s+/).map(Number) as Rgb) : null;
}

const channel = (v: number) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: Rgb) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
function ratio(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}
const mix = (color: Rgb, share: number, to: number) => color.map((v) => v * share + to * (1 - share)) as Rgb;

const THEMES = [':root', ...[...css.matchAll(/^(\[data-theme='\w+'\]) \{\n  --color-canvas/gm)].map((m) => m[1])];
const DARK = "[data-mode='dark']";

describe('contrast', () => {
  it.each([...THEMES, DARK])('%s: quiet text can be read', (theme) => {
    for (const background of ['canvas', 'surface', 'surface-muted'])
      expect(ratio(token(theme, 'ink-muted')!, token(theme, background)!)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(THEMES)('%s: accent text can be read, light and dark', (theme) => {
    const accent = token(theme, 'accent')!;
    const tint = Number(new RegExp(`${theme.replace(/[[\]]/g, '\\$&')} \\{ --text-tint: (\\d+)%`).exec(css)?.[1] ?? 93) / 100;
    const night = theme.includes('midnight');
    if (!night) expect(ratio(mix(accent, tint, 0), token(theme, 'canvas')!)).toBeGreaterThanOrEqual(4.5);
    // Noir turns its black accent white in dark mode.
    if (!theme.includes('noir')) {
      expect(ratio(mix(accent, 0.72, 255), token(night ? theme : DARK, 'canvas')!)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
