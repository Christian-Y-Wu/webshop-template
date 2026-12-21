import { describe, expect, it } from 'vitest';
import { fillAnnouncement } from './announcement';

describe('fillAnnouncement', () => {
  it('fills in the threshold and leaves other text alone', () => {
    expect(fillAnnouncement('Free shipping over {freeShipping}', '499 kr.')).toBe('Free shipping over 499 kr.');
    expect(fillAnnouncement('30-day returns', '499 kr.')).toBe('30-day returns');
  });
});
