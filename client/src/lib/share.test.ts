import { describe, expect, it } from 'vitest';

import { shareTarget } from './share';

describe('shareTarget', () => {
  it('keeps the shared catalogue page instead of dropping it', () => {
    expect(shareTarget({ q: 'reef', page: 3 })).toBe('/catalog?q=reef&page=3');
  });

  it('omits the page when it is the first one', () => {
    expect(shareTarget({ category: 'Mammal', page: 1 })).toBe('/catalog?category=Mammal');
  });

  it('opens the generator for a shared world', () => {
    expect(shareTarget({ world: { seed: 'emerald-drift', width: 32, height: 16 } })).toBe(
      '/generator?seed=emerald-drift&width=32&height=16',
    );
  });

  it('falls back to the catalogue for an empty payload', () => {
    expect(shareTarget({})).toBe('/catalog');
  });
});
