import {
  calculateBudgetPenalty,
  calculateGroupFitPenalty,
  calculateTravelPenalty,
} from './ranking-penalties';
import type { PlacePriceRange } from './place-price-range';

describe('ranking penalties', () => {
  it.each([1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 15, 20, 26])(
    'scales Group Fit for %i accepted people',
    (count) => {
      expect(calculateGroupFitPenalty(count, false)).toBeCloseTo(
        0.025 * Math.min(1, Math.max(0, count - 1) / 9),
      );
    },
  );

  it.each([
    [600, null, 0],
    [600, 0, 0],
    [600, -1, 0],
    [NaN, 600, 0],
    [599, 600, 0],
    [600, 600, 0],
    [700, 600, 0.0125],
    [900, 600, 0.0375],
    [1200, 600, 0.075],
    [1800, 600, 0.075],
  ])('evaluates ETA %i against %s seconds', (eta, limit, expected) => {
    expect(calculateTravelPenalty(eta, limit)).toBeCloseTo(expected);
  });

  it('requires fresh verified per-person price with a known lower bound', () => {
    const now = new Date('2030-01-01T00:00:00Z');
    const observedAt = new Date(now.getTime() - 1);
    const expiresAt = new Date(now.getTime() + 1);
    const range = {
      currency: 'VND',
      lowerNanos: 200_000_000_000_000n,
      upperNanos: null,
      observedAt,
    } as const;
    const verified = {
      ...range,
      source: 'verified-place-price',
      basis: 'PER_PERSON',
      expiresAt,
    } satisfies PlacePriceRange;
    expect(calculateBudgetPenalty(100000, verified, now)).toBe(0.025);
    expect(calculateBudgetPenalty(200000, verified, now)).toBe(0);
    expect(calculateBudgetPenalty(300000, verified, now)).toBe(0);
    expect(calculateBudgetPenalty(null, verified, now)).toBe(0);
    expect(calculateBudgetPenalty(100000, 'CONFLICT', now)).toBe(0);
    expect(calculateBudgetPenalty(100000, verified, expiresAt)).toBe(0);
    expect(
      calculateBudgetPenalty(100000, { ...verified, basis: 'PER_GROUP' }, now),
    ).toBe(0);
    expect(
      calculateBudgetPenalty(
        100000,
        {
          ...range,
          source: 'google-places-text-search',
        },
        now,
      ),
    ).toBe(0);
  });
});
