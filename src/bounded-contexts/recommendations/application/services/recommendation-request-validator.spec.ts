import { RECOMMENDATION_CONFIG_DEV_V1 } from '../recommendation-config';
import { validateRecommendationRequest } from './recommendation-request-validator';

describe('recommendation request validation', () => {
  const request = {
    requestId: 'aaaaaaaa-0000-4000-8000-000000000001',
    topK: 5,
    filters: {
      categories: ['cafe', 'restaurant'],
      openingFilter: 'ANY' as const,
      radiusMeters: 10_000,
    },
  };
  it('canonicalizes categories and produces a stable payload hash', () => {
    expect(
      validateRecommendationRequest(
        request,
        'BBBBBBBB-0000-4000-8000-000000000002',
        RECOMMENDATION_CONFIG_DEV_V1,
      ),
    ).toMatchObject({
      meetupId: 'bbbbbbbb-0000-4000-8000-000000000002',
      requiredCategories: ['cafe', 'restaurant'],
      payloadHash:
        '54b0f1519bcd03e04bf39c9a5f28c3b51ffd90524dda2e65a2a3bcb089faf1cf',
    });
  });
  it('keeps the historical group payload hash and rejects mixed input', () => {
    const group = {
      ...request,
      categoryMode: 'group_preferences' as const,
      filters: { openingFilter: 'ANY' as const, radiusMeters: 10_000 },
    };
    expect(
      validateRecommendationRequest(
        group,
        'meetup',
        RECOMMENDATION_CONFIG_DEV_V1,
      ),
    ).toMatchObject({
      payloadHash:
        'ba21f5d01a756b9fd303c5a79771b209384b4d3db7f5e7171c23837e2b7426c4',
    });
    expect(() =>
      validateRecommendationRequest(
        { ...group, filters: request.filters },
        'meetup',
        RECOMMENDATION_CONFIG_DEV_V1,
      ),
    ).toThrow('Categories are required only in legacy mode');
  });

  it.each(['bar', 'cafe', 'movie_theater', 'park', 'restaurant'])(
    'keeps %s as an accepted legacy code',
    (code) => {
      expect(
        validateRecommendationRequest(
          { ...request, filters: { ...request.filters, categories: [code] } },
          'meetup',
          RECOMMENDATION_CONFIG_DEV_V1,
        ),
      ).toMatchObject({ requiredCategories: [code] });
    },
  );

  it('accepts scheduled opening as a versioned request policy', () => {
    expect(
      validateRecommendationRequest(
        {
          ...request,
          filters: {
            ...request.filters,
            openingFilter: 'OPEN_AT_SCHEDULED_TIME',
          },
        },
        'bbbbbbbb-0000-4000-8000-000000000002',
        RECOMMENDATION_CONFIG_DEV_V1,
      ),
    ).toMatchObject({ openingFilter: 'OPEN_AT_SCHEDULED_TIME' });
  });

  it.each([
    [undefined, undefined],
    [undefined, ['unmapped']],
    [undefined, ['bar', 'cafe', 'park', 'restaurant']],
    ['group_preferences', []],
  ] as const)('rejects an invalid category contract (%s, %j)', (categoryMode, categories) => {
    expect(() => validateRecommendationRequest(
      {
        ...request,
        categoryMode,
        filters: { ...request.filters, categories: categories ? [...categories] : undefined },
      },
      'meetup',
      RECOMMENDATION_CONFIG_DEV_V1,
    )).toThrow();
  });
  it.each([10_001, 50_000])('accepts a radius of %i meters', (radiusMeters) => {
    expect(
      validateRecommendationRequest(
        { ...request, filters: { ...request.filters, radiusMeters } },
        'meetup',
        RECOMMENDATION_CONFIG_DEV_V1,
      ),
    ).toMatchObject({ searchRadiusMeters: radiusMeters });
  });

  it.each([
    { ...request, topK: 6 },
    { ...request, filters: { ...request.filters, radiusMeters: 50_001 } },
    {
      ...request,
      filters: { ...request.filters, categories: ['cafe', 'cafe'] },
    },
  ])('rejects unapproved limits', (invalid) => {
    expect(() =>
      validateRecommendationRequest(
        invalid,
        'meetup',
        RECOMMENDATION_CONFIG_DEV_V1,
      ),
    ).toThrow();
  });
});
