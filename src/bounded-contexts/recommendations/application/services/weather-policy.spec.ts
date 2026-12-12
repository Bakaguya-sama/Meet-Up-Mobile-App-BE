import { applyWeatherPolicy } from './weather-policy';
import type { EligibleCandidate } from './candidate-filter';
import type { WeatherForecast } from '../ports/weather-context.port';

const candidates: EligibleCandidate[] = [
  {
    canonicalCandidateKey: 'outdoor',
    provider: 'google',
    providerPlaceId: '1',
    name: 'Park',
    latitude: 10,
    longitude: 106,
    providerTypes: ['park'],
    sourceCategory: 'park',
    sourcePage: 1,
    sourceCategories: ['park'],
    sourcePages: [1],
    normalizedTags: [],
    distanceFromSearchCenterMeters: 0,
    matchedRequiredCategories: ['park'],
  },
  {
    canonicalCandidateKey: 'indoor',
    provider: 'google',
    providerPlaceId: '2',
    name: 'Cafe',
    latitude: 10,
    longitude: 106,
    providerTypes: ['cafe'],
    sourceCategory: 'cafe',
    sourcePage: 1,
    sourceCategories: ['cafe'],
    sourcePages: [1],
    normalizedTags: [],
    distanceFromSearchCenterMeters: 0,
    matchedRequiredCategories: ['cafe'],
  },
];

const available = (probability: number, mm: number): WeatherForecast => ({
  availability: 'AVAILABLE',
  provider: 'fake',
  precipitationProbability: probability,
  precipitationMm: mm,
});

describe('applyWeatherPolicy', () => {
  const date = new Date('2026-11-10T10:00:00.000Z');
  it('does not call a provider when OFF', async () => {
    const provider = { forecast: jest.fn() };
    const outcome = await applyWeatherPolicy(candidates, date, 'OFF', provider);
    expect(provider.forecast).not.toHaveBeenCalled();
    expect(outcome.candidates).toHaveLength(2);
  });
  it.each([
    { probability: 80, mm: 1, severity: 0.4, excluded: true },
    { probability: 30, mm: 5, severity: 0.3, excluded: true },
    { probability: 30, mm: 4.99, severity: 0.3, excluded: false },
    { probability: 80, mm: 0.99, severity: 0.396, excluded: false },
  ])(
    'scores $probability% and $mm mm before deciding eligibility',
    async (sample) => {
      const forecast = jest
        .fn()
        .mockResolvedValue(available(sample.probability, sample.mm));
      const outcome = await applyWeatherPolicy(
        candidates,
        date,
        'FILTER_OUTDOOR',
        { forecast },
      );
      expect(
        outcome.candidates.map(
          ({ canonicalCandidateKey }) => canonicalCandidateKey,
        ),
      ).toEqual(sample.excluded ? ['indoor'] : ['outdoor', 'indoor']);
      const outdoor = sample.excluded
        ? outcome.filtered[0].candidate
        : outcome.candidates[0];
      expect(outdoor.weatherEvidence?.severity).toBeCloseTo(sample.severity);
      expect(forecast).toHaveBeenCalledTimes(1);
    },
  );

  it('relaxes an empty result using the same forecast', async () => {
    const forecast = jest.fn().mockResolvedValue(available(80, 1));
    const relaxed = await applyWeatherPolicy(
      [candidates[0]],
      date,
      'FILTER_OUTDOOR',
      { forecast },
    );
    expect(relaxed.effectivePolicy).toBe('WARN_ONLY');
    expect(relaxed.warnings).toContain('WEATHER_FILTER_RELAXED');
    expect(relaxed.filtered).toEqual([]);
    expect(relaxed.candidates[0].weatherEvidence?.severity).toBe(0.4);
    expect(forecast).toHaveBeenCalledTimes(1);
  });
  it.each(['UNAVAILABLE', 'OUT_OF_RANGE'] as const)(
    'retains candidates with %s evidence',
    async (availability) => {
      const outcome = await applyWeatherPolicy(
        candidates,
        date,
        'FILTER_OUTDOOR',
        {
          forecast: () => Promise.resolve({ availability, provider: 'fake' }),
        },
      );
      expect(outcome.candidates).toHaveLength(2);
      expect(outcome.warnings).toContain('WEATHER_DATA_UNAVAILABLE');
    },
  );
  it('keeps unknown exposure without requesting a forecast', async () => {
    const unknown = [{ ...candidates[0], providerTypes: ['unknown_type'] }];
    const forecast = jest.fn().mockResolvedValue(available(99, 10));
    const outcome = await applyWeatherPolicy(unknown, date, 'FILTER_OUTDOOR', {
      forecast,
    });
    expect(outcome.candidates).toHaveLength(1);
    expect(forecast).not.toHaveBeenCalled();
  });

  it.each([
    { precipitationProbability: undefined, precipitationMm: 5 },
    { precipitationProbability: 80, precipitationMm: undefined },
    { precipitationProbability: 101, precipitationMm: 5 },
    { precipitationProbability: 80, precipitationMm: -1 },
    { precipitationProbability: NaN, precipitationMm: 5 },
    { precipitationProbability: 80, precipitationMm: Infinity },
  ])(
    'keeps an outdoor candidate with invalid measurements %o',
    async (measurements) => {
      const forecast = jest
        .fn()
        .mockResolvedValue({ ...available(80, 5), ...measurements });
      const outcome = await applyWeatherPolicy(
        candidates,
        date,
        'FILTER_OUTDOOR',
        { forecast },
      );
      expect(outcome.candidates).toHaveLength(2);
      expect(outcome.candidates[0].weatherEvidence).toEqual({
        availability: 'UNAVAILABLE',
        provider: 'fake',
      });
      expect(outcome.warnings).toContain('WEATHER_DATA_UNAVAILABLE');
    },
  );

  it('keeps candidates after provider failure', async () => {
    const forecast = jest.fn().mockRejectedValue(new Error('forecast timeout'));
    const outcome = await applyWeatherPolicy(
      candidates,
      date,
      'FILTER_OUTDOOR',
      { forecast },
    );
    expect(outcome.candidates).toHaveLength(2);
    expect(outcome.warnings).toContain('WEATHER_DATA_UNAVAILABLE');
  });
});
