import { filterCandidates } from './candidate-filter';

describe('candidate residual filter', () => {
  const center = { latitude: 10.776, longitude: 106.7 };
  it('deduplicates canonically and retains unknown opening/rating and avoid-compatible candidates', () => {
    const result = filterCandidates(
      [
        {
          provider: 'google',
          providerPlaceId: 'a',
          name: 'A',
          latitude: 10.776,
          longitude: 106.7,
          providerTypes: ['cafe'],
          primaryType: 'cafe',
          sourceCategory: 'cafe',
          sourcePage: 1,
        },
        {
          provider: 'google',
          providerPlaceId: 'a',
          name: 'A',
          latitude: 10.776,
          longitude: 106.7,
          providerTypes: ['restaurant'],
          sourceCategory: 'restaurant',
          sourcePage: 1,
        },
        {
          provider: 'google',
          providerPlaceId: 'closed',
          name: 'Closed',
          latitude: 10.776,
          longitude: 106.7,
          providerTypes: ['cafe'],
          sourceCategory: 'cafe',
          sourcePage: 1,
          businessStatus: 'CLOSED_PERMANENTLY',
        },
      ],
      center,
      1000,
      ['coffee', 'food'],
    );
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      canonicalCandidateKey: 'google:a',
      matchedRequiredCategories: ['coffee'],
      sourceCategories: ['cafe', 'restaurant'],
    });
  });
  it('includes the precise radius boundary and merges provenance across levels', () => {
    const candidate = {
      provider: 'google', providerPlaceId: 'buffered', name: 'Buffered',
      latitude: center.latitude + 0.01, longitude: center.longitude,
      providerTypes: ['cafe'], sourceCategory: 'coffee', sourcePage: 1,
    };
    const entries = [
      { ...candidate, sourceSearchRadiusMeters: 1000 },
      { ...candidate, sourceSearchRadiusMeters: 2000 },
    ];
    const [normalized] = filterCandidates(entries, center, 2000, ['coffee']);
    const boundary = normalized.distanceFromSearchCenterMeters;
    expect(filterCandidates(entries, center, boundary - 0.0001, ['coffee'])).toEqual([]);
    expect(filterCandidates(entries, center, boundary, ['coffee'])).toEqual([normalized]);
    expect(normalized.taxonomyEvidence?.queries.map((query) => query.searchRadiusMeters)).toEqual([1000, 2000]);
  });

  it('enforces exact backend radius', () => {
    expect(
      filterCandidates(
        [
          {
            provider: 'google',
            providerPlaceId: 'far',
            name: 'Far',
            latitude: 10.9,
            longitude: 106.7,
            providerTypes: ['cafe'],
            sourceCategory: 'cafe',
            sourcePage: 1,
          },
        ],
        center,
        1000,
        ['coffee'],
      ),
    ).toEqual([]);
  });
});
