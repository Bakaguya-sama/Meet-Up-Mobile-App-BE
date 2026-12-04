import { OpenMeteoWeatherAdapter } from './open-meteo-weather.adapter';
import { forecastDisplayedPlaces } from '../../application/services/displayed-place-weather';
import type { EligibleCandidate } from '../../application/services/candidate-filter';

describe('Open-Meteo warning integration', () => {
  const place = { latitude: 10.77, longitude: 106.69 };
  const scheduledAt = new Date('2026-12-05T18:30:00+07:00');
  const end = Date.parse('2026-12-05T12:00:00Z') / 1000;
  const hourly = {
    time: [end - 3600, end, end + 3600],
    precipitation_probability: [0, 65, 20],
    precipitation: [0, 0, 0.2],
  };
  const now = () => Date.parse('2026-12-04T21:00:00+07:00');
  function setup(payload: unknown = { hourly }, status = 200) {
    const dispatch = jest.fn(
      async (_url: URL) => new Response(JSON.stringify(payload), { status }),
    );
    return {
      dispatch,
      adapter: new OpenMeteoWeatherAdapter(
        dispatch as unknown as typeof fetch,
        now,
      ),
    };
  }

  it('uses the following timestamp and keeps probability distinct from precipitation and severity', async () => {
    const { adapter, dispatch } = setup();
    const [evidence] = await adapter.forecastBatch(
      [place],
      scheduledAt,
      new AbortController().signal,
    );
    expect(dispatch.mock.calls[0][0].searchParams.get('timeformat')).toBe(
      'unixtime',
    );
    expect(evidence).toMatchObject({
      availability: 'AVAILABLE',
      precipitationProbability: 65,
      precipitationMm: 0,
      rainWarning: 'POSSIBLE_RAIN',
      forecastWindow: {
        startsAt: '2026-12-05T11:00:00.000Z',
        endsAt: '2026-12-05T12:00:00.000Z',
      },
    });
    expect(evidence.severity).toBeUndefined();
    const boundary = await adapter.forecast({
      ...place,
      scheduledAt: new Date('2026-12-05T12:00:00Z'),
    });
    expect(boundary.precipitationProbability).toBe(20);
    expect(boundary.rainWarning).toBeUndefined();
  });

  it('handles local midnight and missing values without inventing a forecast', async () => {
    const midnight = new Date('2026-12-05T23:45:00+07:00');
    const end = Date.parse('2026-12-06T00:00:00+07:00') / 1000;
    const { adapter } = setup({
      hourly: {
        time: [end],
        precipitation_probability: [0],
        precipitation: [0],
      },
    });
    expect(
      await adapter.forecast({ ...place, scheduledAt: midnight }),
    ).toMatchObject({
      availability: 'AVAILABLE',
      forecastWindow: { endsAt: '2026-12-05T17:00:00.000Z' },
    });
    const missing = setup({
      hourly: { ...hourly, precipitation_probability: [0, null, 20] },
    });
    expect(
      (await missing.adapter.forecast({ ...place, scheduledAt })).availability,
    ).toBe('UNAVAILABLE');
  });

  it('skips out-of-range and indoor data and handles quota failure within one attempt', async () => {
    const { adapter, dispatch } = setup({}, 429);
    const candidate = {
      ...place,
      providerTypes: ['park'],
      canonicalCandidateKey: 'park',
    } as EligibleCandidate;
    const indoor = { ...candidate, providerTypes: ['shopping_mall'] };
    expect(
      (await forecastDisplayedPlaces([indoor], scheduledAt, adapter, 100))
        .measurement.attempts,
    ).toBe(0);
    expect(
      (await forecastDisplayedPlaces([candidate], scheduledAt, adapter, 0))
        .measurement,
    ).toMatchObject({ attempts: 0, unavailable: 1 });
    expect(
      (
        await forecastDisplayedPlaces(
          [candidate],
          new Date('2027-01-10T00:00:00Z'),
          adapter,
          100,
        )
      ).measurement,
    ).toMatchObject({ attempts: 0, outOfRange: 1 });
    expect(
      (await forecastDisplayedPlaces([candidate], scheduledAt, adapter, 100))
        .measurement,
    ).toMatchObject({ attempts: 1, unavailable: 1 });
    expect(dispatch).toHaveBeenCalledTimes(1);
  });

  it('bounds a stalled provider with an abort signal', async () => {
    const dispatch = jest.fn(
      (_url: URL, init: RequestInit) =>
        new Promise<Response>((_, reject) =>
          init.signal!.addEventListener(
            'abort',
            () => reject(init.signal!.reason),
            { once: true },
          ),
        ),
    );
    const adapter = new OpenMeteoWeatherAdapter(
      dispatch as unknown as typeof fetch,
      now,
    );
    const candidate = {
      ...place,
      providerTypes: ['park'],
      canonicalCandidateKey: 'park',
    } as EligibleCandidate;
    const outcome = await forecastDisplayedPlaces(
      [candidate],
      scheduledAt,
      adapter,
      10,
    );
    expect(outcome.measurement).toMatchObject({ attempts: 1, unavailable: 1 });
  });
});
