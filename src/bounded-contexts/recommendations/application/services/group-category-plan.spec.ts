import {
  classifyPlace,
  matchGroupPreferences,
  planGroupCategories,
} from './group-category-plan';
import { filterCandidatesWithAudit } from './candidate-filter';

describe('E1a group taxonomy', () => {
  const tag = (tagCode: string, level = 'normal') => ({ tagCode, level });
  const member = (
    participantId: string,
    ...tags: ReturnType<typeof tag>[]
  ) => ({ participantId, tags });

  it('counts distinct people, orders parents before children, and omits capped groups and branches', () => {
    const members = [
      member(
        'a',
        tag('food'),
        tag('food_noodles', 'high'),
        tag('food_hot_pot'),
        tag('movie', 'avoid'),
      ),
      member('b', tag('coffee', 'high'), tag('mall'), tag('food')),
      member('c', tag('coffee'), tag('movie', 'high')),
    ];
    const result = planGroupCategories(members, 3, 4);
    expect(result.groups).toEqual(['food', 'coffee', 'movie']);
    expect(result.jobs.map((job) => job.includedType)).toEqual([
      'restaurant',
      'cafe',
      'movie_theater',
      'noodle_shop',
    ]);
    expect(result).toMatchObject({
      omittedGroups: 1,
      omittedBranches: 2,
      fallback: false,
    });
    expect(planGroupCategories([...members].reverse(), 3, 4)).toEqual(result);
  });

  it('keeps the fallback bounded and supports fixture-only mappings', () => {
    expect(
      planGroupCategories([member('a', tag('park', 'avoid'))], 3, 1),
    ).toMatchObject({
      groups: ['food'],
      omittedGroups: 1,
      fallback: true,
    });
    expect(
      planGroupCategories([member('a', tag('coffee'))], 3, 4).jobs.map(
        (job) => job.includedType,
      ),
    ).toEqual(['cafe', 'coffee_shop']);
    expect(
      planGroupCategories([member('a', tag('dessert'))], 3, 4).jobs.map(
        (job) => job.includedType,
      ),
    ).toEqual(['dessert_shop', 'ice_cream_shop', 'bakery']);
    const checks = {
      movie_theater: 'movie',
      shopping_mall: 'mall',
      coffee_shop: 'coffee',
      museum: 'culture_museum',
      art_gallery: 'culture_gallery',
      bowling_alley: 'entertainment_bowling',
      karaoke: 'entertainment_karaoke',
      hot_pot_restaurant: 'food_hot_pot',
      family_restaurant: 'food_family',
      ice_cream_shop: 'dessert_ice_cream',
      bakery: 'dessert_bakery',
    };
    for (const [primary, match] of Object.entries(checks)) {
      expect(classifyPlace([], [primary]).tags).toContain(match);
    }
  });

  it('prefers evidence from actual primary type and preserves a specific avoid on tie', () => {
    const place = classifyPlace(
      ['restaurant', 'noodle_shop', 'hot_pot_restaurant', 'cafe'],
      ['noodle_shop'],
    );
    expect(place.roots).toEqual(['food']);
    expect(
      matchGroupPreferences(place.tags, [
        tag('food'),
        tag('food_noodles', 'high'),
        tag('food_hot_pot', 'avoid'),
        tag('coffee'),
      ]),
    ).toEqual(['food_hot_pot']);
    expect(
      matchGroupPreferences(place.tags, [
        tag('food', 'avoid'),
        tag('food_noodles', 'high'),
      ]),
    ).toEqual(['food_noodles']);
    expect(classifyPlace(['restaurant', 'cafe'], [])).toMatchObject({
      tags: [],
      exposure: 'UNKNOWN',
      foodApplicability: 'UNKNOWN',
    });
    expect(classifyPlace(['point_of_interest'], [])).toMatchObject({
      tags: [],
      exposure: 'UNKNOWN',
    });
  });

  it('deduplicates canonical places with stable provenance regardless of input order', () => {
    const center = { latitude: 10.7, longitude: 106.7 };
    const noodle = {
      ...center,
      name: 'Noodles',
      provider: 'google-places',
      providerPlaceId: 'one',
      providerTypes: ['restaurant'],
      primaryType: 'noodle_shop',
      sourceCategory: 'food',
      sourceBranch: 'restaurant',
      sourcePage: 1,
    };
    const input = [
      noodle,
      {
        ...noodle,
        providerTypes: ['noodle_shop', 'restaurant'],
        sourceBranch: 'noodle_shop',
        sourcePage: 2,
      },
    ];
    const outcome = filterCandidatesWithAudit(
      input,
      center,
      1000,
      ['food'],
      true,
    );
    expect(
      filterCandidatesWithAudit(
        [...input].reverse(),
        center,
        1000,
        ['food'],
        true,
      ),
    ).toEqual(outcome);
    expect(outcome.eligible[0]).toMatchObject({
      normalizedTags: ['food', 'food_noodles'],
      taxonomyEvidence: {
        queries: [
          { group: 'food', branch: 'noodle_shop', page: 2 },
          { group: 'food', branch: 'restaurant', page: 1 },
        ],
      },
    });
    const notCoffee = filterCandidatesWithAudit(
      [{ ...noodle, sourceCategory: 'coffee' }],
      center,
      1000,
      ['coffee'],
      true,
    );
    expect(notCoffee.filtered[0].reason).toBe('CATEGORY_MISMATCH');
  });
});
