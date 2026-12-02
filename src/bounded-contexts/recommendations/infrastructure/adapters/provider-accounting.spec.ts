import {
  ProviderAccounting,
  type ProviderBudgetPolicy,
} from '../../application/services/provider-accounting';
import { RouteBatchPlanner } from '../../application/services/route-batch-planner';
import { RouteMatrixService } from '../../application/services/route-matrix.service';
import { GooglePlacesAdapter, type PlacesFetch } from './google-places.adapter';
import { GoogleRoutesAdapter, type RoutesFetch } from './google-routes.adapter';

const policy: ProviderBudgetPolicy = {
  placesAttempts: 2,
  routesAttempts: 4,
  routeElements: 16,
  concurrency: 1,
  deadlineMs: 5_000,
};
const search = {
  query: 'cafe',
  latitude: 10.77,
  longitude: 106.69,
  radiusMeters: 1000,
};
const origins = [{ participantId: 'p', latitude: 10.77, longitude: 106.69 }];
const destinations = [
  { canonicalCandidateKey: 'a', latitude: 10.78, longitude: 106.69 },
  { canonicalCandidateKey: 'b', latitude: 10.79, longitude: 106.69 },
];
const okRoutes = (size: number) =>
  Response.json(
    Array.from({ length: size }, (_, destinationIndex) => ({
      originIndex: 0,
      destinationIndex,
      condition: 'ROUTE_EXISTS',
      duration: '120s',
      distanceMeters: 500,
    })),
  );

describe('E0 accounting through the Google HTTP adapters', () => {
  it('records both Places attempts when 429 is followed by success', async () => {
    const http: jest.MockedFunction<PlacesFetch> = jest
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ places: [] }));
    const accounting = new ProviderAccounting(policy);
    await new GooglePlacesAdapter('fixture', http).searchPage(
      search,
      accounting,
    );
    expect(accounting.snapshot()).toMatchObject({
      attempts: { places: 2, routes: 0 },
      retries: 1,
      outcomes: { rate_limited: 1, success: 1 },
    });
  });

  it('classifies an unusable Places payload as an invalid response before retrying', async () => {
    const http: jest.MockedFunction<PlacesFetch> = jest
      .fn()
      .mockResolvedValueOnce(Response.json(null))
      .mockResolvedValueOnce(Response.json({ places: [] }));
    const accounting = new ProviderAccounting();
    await new GooglePlacesAdapter('fixture', http).searchPage(
      search,
      accounting,
    );
    expect(accounting.snapshot()).toMatchObject({
      attempts: { places: 2 },
      outcomes: { invalid_response: 1, success: 1 },
    });
  });

  it('charges both matrices when a timed-out Routes request is retried', async () => {
    const http: jest.MockedFunction<RoutesFetch> = jest
      .fn()
      .mockImplementationOnce(
        (_, init) =>
          new Promise((_, reject) => {
            init.signal!.addEventListener(
              'abort',
              () => reject(init.signal!.reason),
              { once: true },
            );
          }),
      )
      .mockResolvedValueOnce(okRoutes(2));
    const accounting = new ProviderAccounting(policy);
    const service = new RouteMatrixService(
      new GoogleRoutesAdapter('fixture', http, 2, 10),
      new RouteBatchPlanner(2),
    );
    await expect(
      service.calculate(origins, destinations, 2, accounting),
    ).resolves.toMatchObject({ batchCount: 1, elementCount: 2, effectiveK: 2 });
    expect(accounting.snapshot()).toMatchObject({
      logical: { routes: 1 },
      attempts: { routes: 2 },
      routeElements: 4,
      retries: 1,
      outcomes: { timeout: 1, success: 1 },
    });
  });

  it('counts an entire second traffic matrix and excludes results from the first', async () => {
    const http: jest.MockedFunction<RoutesFetch> = jest
      .fn()
      .mockResolvedValueOnce(
        Response.json([
          {
            originIndex: 0,
            destinationIndex: 0,
            condition: 'ROUTE_EXISTS',
            duration: '999s',
            distanceMeters: 500,
          },
        ]),
      )
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(okRoutes(1))
      .mockResolvedValueOnce(okRoutes(1));
    const accounting = new ProviderAccounting(policy);
    const service = new RouteMatrixService(
      new GoogleRoutesAdapter('fixture', http, 1),
      new RouteBatchPlanner(1),
      'TRAFFIC_AWARE',
    );
    const result = await service.calculate(
      origins,
      destinations,
      2,
      accounting,
    );
    expect(result.effectiveRoutingPreference).toBe('TRAFFIC_UNAWARE');
    expect(
      result.candidates.flatMap((candidate) =>
        candidate.routes.map((route) => route.etaSeconds),
      ),
    ).toEqual([120, 120]);
    expect(accounting.snapshot()).toMatchObject({
      logical: { routes: 4 },
      attempts: { routes: 4 },
      routeElements: 4,
      trafficFallbacks: 1,
      outcomes: { server_error: 1, success: 3 },
    });
  });

  it('stops between batches at the total element cap without charging the blocked batch', async () => {
    const http: jest.MockedFunction<RoutesFetch> = jest
      .fn()
      .mockResolvedValueOnce(okRoutes(1));
    const accounting = new ProviderAccounting({ ...policy, routeElements: 1 });
    const service = new RouteMatrixService(
      new GoogleRoutesAdapter('fixture', http),
      new RouteBatchPlanner(1),
      'TRAFFIC_AWARE',
    );
    await expect(
      service.calculate(origins, destinations, 2, accounting),
    ).rejects.toMatchObject({ code: 'ROUTE_MATRIX_UNAVAILABLE' });
    expect(http).toHaveBeenCalledTimes(1);
    expect(accounting.snapshot()).toMatchObject({
      logical: { routes: 2 },
      attempts: { routes: 1 },
      routeElements: 1,
      trafficFallbacks: 0,
      blocked: { element_limit: 1 },
    });
  });

  it('does not dispatch a Places retry after hitting its cap', async () => {
    const http: jest.MockedFunction<PlacesFetch> = jest
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    const accounting = new ProviderAccounting({ ...policy, placesAttempts: 1 });
    await expect(
      new GooglePlacesAdapter('fixture', http).searchPage(search, accounting),
    ).rejects.toMatchObject({ reason: 'attempt_limit' });
    expect(http).toHaveBeenCalledTimes(1);
    expect(accounting.snapshot()).toMatchObject({
      attempts: { places: 1 },
      retries: 0,
      blocked: { attempt_limit: 1 },
    });
  });

  it('rechecks the shared deadline after backoff before dispatching a retry', async () => {
    jest.useFakeTimers();
    try {
      let now = 0;
      const http: jest.MockedFunction<PlacesFetch> = jest
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 429 }));
      const accounting = new ProviderAccounting(
        { ...policy, deadlineMs: 200 },
        () => now,
      );
      const pending = new GooglePlacesAdapter('fixture', http).searchPage(
        search,
        accounting,
      );
      const rejected = expect(pending).rejects.toMatchObject({
        reason: 'deadline',
      });
      await jest.advanceTimersByTimeAsync(1);
      now = 201;
      await jest.advanceTimersByTimeAsync(150);
      await rejected;
      expect(http).toHaveBeenCalledTimes(1);
      expect(accounting.snapshot().blocked).toEqual({ deadline: 1 });
    } finally {
      jest.useRealTimers();
    }
  });

  it('shares reservations between concurrent callers and isolates another run', async () => {
    let releaseHttp!: (value: Response) => void;
    const http: jest.MockedFunction<PlacesFetch> = jest
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            releaseHttp = resolve;
          }),
      )
      .mockResolvedValueOnce(Response.json({ places: [] }));
    const adapter = new GooglePlacesAdapter('fixture', http);
    const first = new ProviderAccounting(policy);
    const second = new ProviderAccounting(policy);
    const pending = adapter.searchPage(search, first);
    await expect(adapter.searchPage(search, first)).rejects.toMatchObject({
      reason: 'concurrency_limit',
    });
    await adapter.searchPage(search, second);
    releaseHttp(Response.json({ places: [] }));
    await pending;
    expect(first.snapshot()).toMatchObject({
      attempts: { places: 1 },
      blocked: { concurrency_limit: 1 },
    });
    expect(second.snapshot()).toMatchObject({
      attempts: { places: 1 },
      blocked: {},
    });
  });
});
