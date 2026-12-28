import { PARKING_OPTIONS } from '../../domain/place-amenities';
import type { PlacePriceRange } from '../../domain/place-price-range';
import { RECOMMENDATION_CONFIG_DEV_V1 } from '../recommendation-config';
import type { EligibleCandidate } from './candidate-filter';
import { GroupRankerService } from './group-ranker.service';
import { MemberUtilityService } from './member-utility.service';
import { rankWithPenalties } from './rank-with-penalties';

const now = new Date('2030-01-01T20:00:00Z');
const config = RECOMMENDATION_CONFIG_DEV_V1;
const utility = new MemberUtilityService(config);
const price: PlacePriceRange = {
  source: 'verified-place-price',
  basis: 'PER_PERSON',
  currency: 'VND',
  lowerNanos: 200_000_000_000_000n,
  upperNanos: null,
  observedAt: new Date(now.getTime() - 1),
  expiresAt: new Date(now.getTime() + 1),
};
const noParking = Object.fromEntries(
  PARKING_OPTIONS.map((option) => [option, false]),
);

function fixture() {
  const features = ['a', 'b'].map((key) => ({
    ...utility.score({
      participantId: 'member',
      canonicalCandidateKey: key,
      etaSeconds: 600,
      distanceMeters: 500,
      placeTags: [],
      preferences: [],
      rating0To5: null,
      userRatingCount: null,
    }),
    rankingUtility: key === 'a' ? 0.7 : 0.699,
  }));
  return {
    features,
    candidates: ['a', 'b'].map(
      (key) =>
        ({
          canonicalCandidateKey: key,
          latitude: 10.7,
          longitude: 106.7,
          taxonomyEvidence: { category: 'food', exposure: 'INDOOR' },
        }) as EligibleCandidate,
    ),
    members: [
      { participantId: 'member', travelMode: 'DRIVE', maxTravelSeconds: 600 },
    ],
    prices: new Map<string, PlacePriceRange>(),
    amenities: new Map<
      string,
      typeof noParking & { goodForGroups?: boolean | null }
    >(),
    budgets: new Map([['member', 100000]]),
    expectedAttendeeCount: 2,
    evaluatedAt: now,
    scheduledAt: now,
    ranker: new GroupRankerService(config),
    strategy: 'fair-pareto-v1' as const,
    topK: 2,
    seed: 'test',
  };
}

describe('rankWithPenalties', () => {
  it.each(['Travel Limit', 'Group Fit', 'Budget', 'Daylight', 'Parking'])(
    'uses %s in the selected ranking',
    (rule) => {
      const input = fixture();
      const candidate = input.candidates[0];
      const evidence = candidate.taxonomyEvidence!;
      if (rule === 'Travel Limit') input.features[0].etaSeconds = 660;
      if (rule === 'Group Fit')
        input.amenities.set('a', { goodForGroups: false });
      if (rule === 'Budget') input.prices.set('a', price);
      if (rule === 'Daylight') evidence.exposure = 'OUTDOOR';
      if (rule === 'Parking') {
        evidence.category = 'mall';
        input.amenities.set('a', noParking);
      }
      const result = rankWithPenalties(input);
      expect(result.baseline[0].canonicalCandidateKey).toBe('a');
      expect(result.ranking[0].canonicalCandidateKey).toBe('b');
      expect(result.features[0].rankingUtility).toBeLessThan(0.7);
      expect(input.features[0].rankingUtility).toBe(0.7);
    },
  );

  it('uses the whole baseline when the new winner exceeds the travel limit', () => {
    const input = fixture();
    input.features[1].etaSeconds = 601;
    input.prices.set('a', price);
    const result = rankWithPenalties(input);
    expect(result.ranking).toBe(result.baseline);
    expect(result.features).toBe(input.features);
  });

  it('adds personal and shared penalties and clamps utility at zero', () => {
    const input = fixture();
    input.expectedAttendeeCount = 10;
    input.features[0].etaSeconds = 1200;
    input.features[0].rankingUtility = 0.1;
    input.candidates[0].taxonomyEvidence!.exposure = 'OUTDOOR';
    input.amenities.set('a', { goodForGroups: false });
    input.prices.set('a', price);

    const result = rankWithPenalties(input);
    expect(result.features[0].rankingUtility).toBe(0);
    expect(result.features[1].rankingUtility).toBe(0.699);
  });

  it('leaves expired prices, conflicting group data and partial parking neutral', () => {
    const input = fixture();
    input.prices.set('a', { ...price, expiresAt: now });
    input.amenities.set('a', { goodForGroups: null });
    input.candidates[1].taxonomyEvidence!.category = 'mall';
    input.amenities.set('b', { freeParkingLot: false });
    const result = rankWithPenalties(input);
    expect(result.features).toBe(input.features);
    expect(result.ranking).toBe(result.baseline);
  });
});
