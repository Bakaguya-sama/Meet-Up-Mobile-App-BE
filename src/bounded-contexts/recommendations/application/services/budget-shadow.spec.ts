import type {
  PlacePriceObservation,
  PlacePriceRange,
} from '../../domain/place-price-range';
import { parseGooglePlacePriceRange } from '../../infrastructure/adapters/google-place-price-range';
import {
  budgetSignal as compareBudget,
  resolvePerPersonLowerBound,
  measureBudgetShadow,
} from './budget-shadow';
import { GroupRankerService } from './group-ranker.service';
import { MemberUtilityService } from './member-utility.service';
import { RECOMMENDATION_CONFIG_DEV_V1 } from '../recommendation-config';
import type { EligibleCandidate } from './candidate-filter';

const money = (units: string, nanos = 0, currencyCode = 'VND') => ({
  units,
  nanos,
  currencyCode,
});
const parse = (startPrice: unknown, endPrice?: unknown) =>
  parseGooglePlacePriceRange({ startPrice, endPrice }, new Date(0));
const verified = (
  range: NonNullable<ReturnType<typeof parse>>,
  basis: 'PER_PERSON' | 'FREE_ADMISSION' | 'PER_HOUR' = 'PER_PERSON',
): PlacePriceRange => ({
  ...range,
  source: 'verified-place-price',
  basis,
});
const budgetSignal = (
  budget: number | null,
  observation: PlacePriceObservation | undefined,
) => compareBudget(budget, resolvePerPersonLowerBound(observation));
const scoped = (key: string): EligibleCandidate => ({
  canonicalCandidateKey: key,
  providerPlaceId: key,
  name: key,
  provider: 'google-places',
  latitude: 0,
  longitude: 0,
  providerTypes: ['restaurant'],
  sourceCategory: 'food',
  sourcePage: 1,
  distanceFromSearchCenterMeters: 0,
  matchedRequiredCategories: ['food'],
  sourceCategories: ['food'],
  sourcePages: [1],
  normalizedTags: ['food'],
  taxonomyEvidence: {
    category: 'food',
    primaryTypes: ['restaurant'],
    queries: [],
    exposure: 'UNKNOWN',
    foodApplicability: 'APPLICABLE',
  },
});

describe('budget shadow', () => {
  it('compares VND exactly, including zero budgets and fractional boundaries', () => {
    const range = parse(money('150000'), money('250000'));
    expect(range).toMatchObject({
      currency: 'VND',
      source: 'google-places-text-search',
      observedAt: new Date(0),
    });
    expect(
      [0, 100000, 150000, 250000, 300000, null].map((value) =>
        budgetSignal(value, verified(range!)),
      ),
    ).toEqual([
      'POSSIBLY_OVER',
      'POSSIBLY_OVER',
      'NO_EVIDENCE_OVER',
      'NO_EVIDENCE_OVER',
      'NO_EVIDENCE_OVER',
      'UNKNOWN',
    ]);
    expect(
      budgetSignal(
        150000,
        verified(parse(money('150000', 1), money('150001'))!),
      ),
    ).toBe('POSSIBLY_OVER');
    expect(
      budgetSignal(
        150000,
        verified(parse(money('149999', 999999999), money('150001'))!),
      ),
    ).toBe('NO_EVIDENCE_OVER');
    expect(budgetSignal(2_147_483_648, verified(range!))).toBe('UNKNOWN');
  });

  it.each([
    [money('1', 0, 'USD'), money('3')],
    [money('2'), money('3', 0, 'USD')],
    [money('-2'), money('3')],
    [money('2', -1), money('3')],
    [money('2', 1_000_000_000), money('3')],
    [money('9223372036854775808'), undefined],
    [{ currencyCode: 'VND', units: 2 }, money('3')],
    [undefined, money('3')],
    [money('3'), money('2')],
    [money('2'), money('2')],
    [money('2'), null],
  ])('rejects malformed or incomparable ranges (%j, %j)', (lower, upper) => {
    expect(parse(lower, upper)).toBeNull();
  });

  it('requires an explicit unit even for restaurant ranges, and treats hourly prices as unknown', () => {
    const open = parse(money('150000'))!;
    expect(budgetSignal(0, open)).toBe('UNKNOWN');
    expect(budgetSignal(0, verified(open))).toBe('POSSIBLY_OVER');
    expect(budgetSignal(0, verified(open, 'PER_HOUR'))).toBe('UNKNOWN');
    expect(budgetSignal(0, verified(parse(money('1'), money('300000'))!))).toBe(
      'UNKNOWN',
    );
    const zero = parse({ currencyCode: 'VND' })!;
    expect(budgetSignal(0, zero)).toBe('UNKNOWN');
    expect(budgetSignal(0, verified(zero, 'FREE_ADMISSION'))).toBe(
      'NO_EVIDENCE_OVER',
    );
    expect(budgetSignal(0, verified(open, 'FREE_ADMISSION'))).toBe('UNKNOWN');
    expect(budgetSignal(0, undefined)).toBe('UNKNOWN');
    expect(budgetSignal(0, 'CONFLICT')).toBe('UNKNOWN');
  });

  const ranker = new GroupRankerService(RECOMMENDATION_CONFIG_DEV_V1);
  const utilities = new MemberUtilityService(RECOMMENDATION_CONFIG_DEV_V1);
  const candidates = [scoped('a'), scoped('b')];
  const features = candidates.flatMap(({ canonicalCandidateKey }) =>
    ['member1', 'member2'].map((participantId) =>
      utilities.score({
        participantId,
        canonicalCandidateKey,
        etaSeconds: canonicalCandidateKey === 'a' ? 300 : 301,
        distanceMeters: 100,
        placeTags: [],
        preferences: [],
        rating0To5: null,
        userRatingCount: null,
      }),
    ),
  );

  it.each(['min-sum', 'min-max', 'fair-pareto-v1'] as const)(
    'applies only a bounded personal adjustment, independent of member order (%s)',
    (strategy) => {
      const baseline = ranker.rank(features, strategy, 1, 'seed');
      expect(baseline[0].canonicalCandidateKey).toBe('a');
      const input = {
        features,
        candidates,
        ranker,
        baseline,
        strategy,
        topK: 1,
        seed: 'seed',
        budgets: new Map([
          ['member1', 100000],
          ['member2', 100000],
        ]),
        priceRanges: new Map([
          ['a', verified(parse(money('150000'), money('250000'))!)],
        ]),
      };
      const measured = measureBudgetShadow(input);
      expect(measured).toMatchObject({
        candidatesInScope: 2,
        pairsInScope: 4,
        pairsEvaluable: 2,
        possiblyOver: 2,
        topKPositionChanges: 1,
        baseline: { withoutUsableRange: 0 },
        shadow: { withoutUsableRange: 1 },
      });
      expect(
        measureBudgetShadow({ ...input, features: [...features].reverse() }),
      ).toEqual(measured);
      expect(
        features.every(
          (feature) => feature.rankingUtility === feature.memberUtility,
        ),
      ).toBe(true);
      const spy = jest.spyOn(ranker, 'rank');
      try {
        expect(
          measureBudgetShadow({ ...input, priceRanges: new Map() }),
        ).toMatchObject({
          pairsEvaluable: 0,
          possiblyOver: 0,
          topKPositionChanges: 0,
        });
        expect(spy).not.toHaveBeenCalled();
        const everythingOverBudget = measureBudgetShadow({
          ...input,
          priceRanges: new Map(
            candidates.map((candidate) => [
              candidate.canonicalCandidateKey,
              verified(parse(money('150000'), money('250000'))!),
            ]),
          ),
        });
        expect(everythingOverBudget).toMatchObject({
          pairsEvaluable: 4,
          possiblyOver: 4,
          topK: 1,
        });
        expect(
          spy.mock.calls[0][0].every(
            (value) => value.personalBudgetPenalty === 0.05,
          ),
        ).toBe(true);
      } finally {
        spy.mockRestore();
      }
    },
  );
});
