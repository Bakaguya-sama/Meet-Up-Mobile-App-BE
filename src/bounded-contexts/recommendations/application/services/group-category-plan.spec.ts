import { classifyPlace, matchGroupPreferences } from './group-taxonomy';
import { planGroupCategories } from './group-category-plan';
import { filterCandidatesWithAudit } from './candidate-filter';

describe('E1a group taxonomy', () => {
  const tag = (tagCode: string, level = 'normal') => ({ tagCode, level });
  const member = (
    participantId: string,
    ...tags: ReturnType<typeof tag>[]
  ) => ({ participantId, tags });

  it('uses expanded evidence without treating generic types as a group', () => {
    expect(
      classifyPlace(
        ['point_of_interest', 'botanical_garden'],
        ['unknown'],
        'recognition',
      ).roots,
    ).toEqual(['park']);
    expect(
      classifyPlace(['botanical_garden'], ['movie_theater']).roots,
    ).toEqual(['movie']);
    expect(
      classifyPlace(['botanical_garden', 'amusement_park'], []).roots,
    ).toEqual([]);
    expect(
      classifyPlace(['establishment', 'point_of_interest'], []).roots,
    ).toEqual([]);
    expect(classifyPlace([], ['history_museum']).tags).toEqual([
      'culture',
      'culture_museum',
    ]);
  });

  it('keeps a supported child ahead of the optional park variant within the cap', () => {
    const selected = [
      member('one', tag('park', 'high'), tag('food_hot_pot', 'high')),
    ];
    const jobs = planGroupCategories(selected, 3, 4);
    expect(jobs.jobs.map((job) => job.includedType)).toEqual([
      'restaurant',
      'park',
      'hot_pot_restaurant',
      'seafood_restaurant',
    ]);
    expect(planGroupCategories(selected, 3, 3).omittedBranches).toBeGreaterThan(
      0,
    );
  });

  it('routes chosen children and restricts the explicit source to requested groups', () => {
    const members = [
      member(
        'one',
        tag('sports', 'high'),
        tag('sports_tennis', 'high'),
        tag('food_pizza', 'high'),
      ),
      member('two', tag('sports_swimming'), tag('live_music')),
    ];
    const explicit = planGroupCategories(members, 3, 4, ['coffee']);
    expect(explicit).toMatchObject({ groups: ['coffee'], fallback: false });
    expect(explicit.jobs.map((job) => job.includedType)).toEqual(['cafe']);
    const diverse = planGroupCategories(members, 3, 4);
    expect(diverse.groups).toEqual(['sports', 'food', 'live_music']);
    expect(diverse.jobs.map((job) => job.includedType)).toEqual([
      'sports_complex',
      'restaurant',
      'live_music_venue',
      'pizza_restaurant',
    ]);
    const pizza = classifyPlace(
      ['restaurant'],
      ['pizza_restaurant'],
      'diverse',
    );
    expect(
      matchGroupPreferences(pizza.tags, [
        tag('food'),
        tag('food_pizza', 'high'),
      ]),
    ).toEqual(['food_pizza']);
    const tennis = classifyPlace([], ['tennis_court']);
    expect(tennis.tags).toEqual(['sports', 'sports_tennis']);
  });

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
      omittedBranches: 8,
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
    ).toEqual(['cafe', 'tea_house', 'cat_cafe', 'coffee_shop']);
    expect(
      planGroupCategories([member('a', tag('dessert'))], 3, 4).jobs.map(
        (job) => job.includedType,
      ),
    ).toEqual([
      'dessert_shop',
      'cake_shop',
      'chocolate_shop',
      'ice_cream_shop',
    ]);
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
    const outcome = filterCandidatesWithAudit(input, center, 1000, ['food']);
    expect(
      filterCandidatesWithAudit([...input].reverse(), center, 1000, ['food']),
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
    );
    expect(notCoffee.filtered[0].reason).toBe('CATEGORY_MISMATCH');
  });
});
