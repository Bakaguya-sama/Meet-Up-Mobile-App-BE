import type {
  PlaceCandidate,
  PlaceSearchInput,
  PlaceSearchPort,
} from '../ports/place-search.port';
import { RECOMMENDATION_CONFIG_DEV_V1 } from '../recommendation-config';
import { planGroupCategories } from './group-category-plan';
import { CandidateGenerator } from './candidate-generator';

class ScriptedPlaceBoundary implements PlaceSearchPort {
  readonly calls: PlaceSearchInput[] = [];

  constructor(
    private readonly pages: Array<
      | {
          candidates: PlaceCandidate[];
          nextPageToken?: string;
        }
      | Error
    >,
  ) {}

  async search(input: PlaceSearchInput) {
    return (await this.searchPage(input)).candidates;
  }

  searchPage(input: PlaceSearchInput) {
    this.calls.push(input);
    const page = this.pages.shift() ?? { candidates: [] };
    return page instanceof Error ? Promise.reject(page) : Promise.resolve(page);
  }
}

const candidate = (id: string, categories: string[]) => ({
  providerPlaceId: id,
  name: id,
  categories,
  latitude: 10.7,
  longitude: 106.7,
});

describe('CandidateGenerator pagination', () => {
  it('retrieves deterministic round-robin pages with page tokens and openNow', async () => {
    const boundary = new ScriptedPlaceBoundary([
      { candidates: [candidate('bar-1', ['bar'])], nextPageToken: 'bar-2' },
      { candidates: [candidate('cafe-1', ['cafe'])], nextPageToken: 'cafe-2' },
      { candidates: [candidate('bar-2', ['bar'])] },
      { candidates: [candidate('cafe-2', ['cafe'])] },
    ]);
    const generator = new CandidateGenerator(boundary, {
      ...RECOMMENDATION_CONFIG_DEV_V1,
      candidateTargetCount: 10,
      providerCallBudget: 4,
    });

    const result = await generator.generate({
      jobs: planGroupCategories([], 3, 4, ['bar', 'coffee']).jobs,
      openingFilter: 'OPEN_AT_REQUEST_TIME',
      center: { latitude: 10.7, longitude: 106.7 },
      radiusMeters: 1000,
    });

    expect(
      result.candidates.map((item) => `${item.sourceCategory}:${item.sourcePage}`),
    ).toEqual(['bar:1', 'coffee:1', 'bar:2', 'coffee:2']);
    expect(boundary.calls.map((call) => call.pageToken ?? null)).toEqual([
      null,
      null,
      'bar-2',
      'cafe-2',
    ]);
    expect(boundary.calls.every((call) => call.openNow === true)).toBe(true);
  });

  it('returns an empty final page without extra calls', async () => {
    const boundary = new ScriptedPlaceBoundary([{ candidates: [] }]);
    const generator = new CandidateGenerator(
      boundary,
      RECOMMENDATION_CONFIG_DEV_V1,
    );
    await expect(
      generator.generate({
        jobs: planGroupCategories([], 3, 4, ['coffee']).jobs,
        openingFilter: 'ANY',
        center: { latitude: 10.7, longitude: 106.7 },
        radiusMeters: 1000,
      }),
    ).resolves.toEqual({ candidates: [], priceRanges: new Map(), pagesUsed: 1 });
    expect(boundary.calls).toHaveLength(1);
    expect(boundary.calls[0]).not.toHaveProperty('openNow');
  });

  it('propagates a provider error from a later page', async () => {
    const boundary = new ScriptedPlaceBoundary([
      { candidates: [candidate('cafe-1', ['cafe'])], nextPageToken: 'next' },
      new Error('HTTP boundary failed'),
    ]);
    const generator = new CandidateGenerator(boundary, {
      ...RECOMMENDATION_CONFIG_DEV_V1,
      candidateTargetCount: 10,
    });
    await expect(
      generator.generate({
        jobs: planGroupCategories([], 3, 4, ['coffee']).jobs,
        openingFilter: 'ANY',
        center: { latitude: 10.7, longitude: 106.7 },
        radiusMeters: 1000,
      }),
    ).rejects.toThrow('HTTP boundary failed');
  });

  it('keeps price evidence separate from candidates and neutralizes conflicting duplicate prices', async () => {
    const priceRange = {
      currency: 'VND' as const, lowerNanos: 100000000000000n, upperNanos: 200000000000000n,
      source: 'google-places-text-search' as const, observedAt: new Date(0),
    };
    const place = candidate('food-1', ['restaurant']);
    const boundary = new ScriptedPlaceBoundary([
      { candidates: [{ ...place, priceRange }], nextPageToken: 'food-2' },
      { candidates: [candidate('coffee-1', ['cafe'])] },
      { candidates: [
        { ...place, priceRange: { ...priceRange, lowerNanos: priceRange.lowerNanos + 1n } },
        { ...candidate('food-2', ['restaurant']), priceRange },
      ] },
    ]);
    const outcome = await new CandidateGenerator(boundary, RECOMMENDATION_CONFIG_DEV_V1).generate({
      jobs: planGroupCategories([], 3, 4, ['food', 'coffee']).jobs,
      openingFilter: 'ANY',
      center: { latitude: 10.7, longitude: 106.7 },
      radiusMeters: 1000,
      collectPriceRange: true,
    });
    expect(boundary.calls.map((call) => [call.includePriceRange, call.pageToken])).toEqual([
      [true, undefined], [true, undefined], [true, 'food-2'],
    ]);
    expect(outcome.priceRanges.get('google-places:food-1')).toBe('CONFLICT');
    expect(outcome.priceRanges.get('google-places:food-2')).toEqual(priceRange);
    expect(outcome.candidates.every((value) => !('priceRange' in value))).toBe(true);
  });

  it('requests scheduled opening data without using openNow', async () => {
    const boundary = new ScriptedPlaceBoundary([
      { candidates: [candidate('cafe-1', ['cafe'])] },
    ]);
    const generator = new CandidateGenerator(
      boundary,
      RECOMMENDATION_CONFIG_DEV_V1,
    );

    await generator.generate({
      jobs: planGroupCategories([], 3, 4, ['coffee']).jobs,
      openingFilter: 'OPEN_AT_SCHEDULED_TIME',
      center: { latitude: 10.7, longitude: 106.7 },
      radiusMeters: 1000,
    });

    expect(boundary.calls[0]).toMatchObject({
      includeScheduledOpeningFields: true,
    });
    expect(boundary.calls[0]).not.toHaveProperty('openNow');
  });
});
