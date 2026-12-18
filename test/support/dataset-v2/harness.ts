import type {
  PlaceCandidate,
  PlaceSearchPort,
} from '../../../src/bounded-contexts/recommendations/application/ports/place-search.port';
import type { RecommendationRunStore } from '../../../src/bounded-contexts/recommendations/application/ports/recommendation-run-store.port';
import type { RouteMatrixPort } from '../../../src/bounded-contexts/recommendations/application/ports/route-matrix.port';
import type { WeatherContextPort } from '../../../src/bounded-contexts/recommendations/application/ports/weather-context.port';
import type { EffectiveMemberPreference } from '../../../src/bounded-contexts/recommendations/application/ports/meetup-preference.port';
import {
  RECOMMENDATION_CONFIG_DEV_V1,
  type RecommendationConfig,
  type RecommendationSearchPolicy,
} from '../../../src/bounded-contexts/recommendations/application/recommendation-config';
import { RecommendationRunFreshnessGuard } from '../../../src/bounded-contexts/recommendations/application/public/recommendation-run-freshness.guard';
import { CandidateGenerator } from '../../../src/bounded-contexts/recommendations/application/services/candidate-generator';
import { ExplanationBuilder } from '../../../src/bounded-contexts/recommendations/application/services/explanation-builder';
import { GroupRankerService } from '../../../src/bounded-contexts/recommendations/application/services/group-ranker.service';
import { MemberUtilityService } from '../../../src/bounded-contexts/recommendations/application/services/member-utility.service';
import { RecommendationContextBuilder } from '../../../src/bounded-contexts/recommendations/application/services/recommendation-context.builder';
import { RecommendationObservabilityService } from '../../../src/bounded-contexts/recommendations/application/services/recommendation-observability.service';
import { RouteBatchPlanner } from '../../../src/bounded-contexts/recommendations/application/services/route-batch-planner';
import { RouteMatrixService } from '../../../src/bounded-contexts/recommendations/application/services/route-matrix.service';
import { CreateRecommendationRunUseCase } from '../../../src/bounded-contexts/recommendations/application/use-cases/create-recommendation-run.use-case';
import { GetRecommendationRunUseCase } from '../../../src/bounded-contexts/recommendations/application/use-cases/get-recommendation-run.use-case';
import { ReplayRecommendationRunUseCase } from '../../../src/bounded-contexts/recommendations/application/use-cases/replay-recommendation-run.use-case';
import type { MeetupMembershipReader } from '../../../src/bounded-contexts/meetups/application/public/meetup-membership-reader';
import type { CreateRecommendationRunRequest } from '../../../src/bounded-contexts/recommendations/application/dto/recommendation-run.dto';
import type { RecommendationRunResult } from '../../../src/bounded-contexts/recommendations/domain/recommendation-run';
import type { PlacePriceRange } from '../../../src/bounded-contexts/recommendations/domain/place-price-range';
import { GoogleRoutesAdapter } from '../../../src/bounded-contexts/recommendations/infrastructure/adapters/google-routes.adapter';
import { GooglePlacesAdapter } from '../../../src/bounded-contexts/recommendations/infrastructure/adapters/google-places.adapter';
import { OpenMeteoWeatherAdapter } from '../../../src/bounded-contexts/recommendations/infrastructure/adapters/open-meteo-weather.adapter';
import type { ProviderBudgetPolicy } from '../../../src/bounded-contexts/recommendations/application/services/provider-accounting';

export const clock = '2026-12-18T20:00:00+07:00';
export const schedule = '2026-12-19T00:30:00+07:00';
export const center = { latitude: 10.776, longitude: 106.7 };
export const meetupId = 'bbbbbbbb-0000-4000-8000-000000000002';
export const actor = 'user-01';
export const requestId = 'aaaaaaaa-0000-4000-8000-000000000001';
export const makePlace = (
  id: string,
  type = 'cafe',
  latitude = center.latitude,
): PlaceCandidate => ({
  ...center,
  latitude,
  providerPlaceId: id,
  name: 'Fixture ' + id,
  categories: [type],
  primaryType: type,
});
export type Tag = EffectiveMemberPreference['tags'][number];
export const tag = (tagCode: string, level: Tag['level'] = 'high'): Tag => ({
  tagCode,
  level,
  source: 'meetup_input',
});

export interface Fixture {
  tags?: Tag[][];
  members?: number;
  missingLocations?: number;
  mixed?: boolean;
  noSchedule?: boolean;
  config?: Partial<RecommendationConfig>;
  policy?: RecommendationSearchPolicy;
  routing?: 'TRAFFIC_AWARE' | 'TRAFFIC_UNAWARE';
  filters?: Partial<CreateRecommendationRunRequest['filters']>;
  topK?: number;
  places?: Record<string, PlaceCandidate[]>;
  pages?: Record<
    string,
    { candidates: PlaceCandidate[]; nextPageToken?: string }
  >;
  rain?: number;
  rainMm?: number;
  weatherError?: boolean;
  weatherTimeoutLatitudes?: number[];
  forecastUnavailable?: boolean;
  awareFailure?: boolean;
  routeFailure?: 'no-route' | 'missing';
  unreachableAtOriginalLocation?: string;
  shadow?: boolean;
  action?:
    'retry' | 'replay' | 'stale' | 'late' | 'in-flight' | 'retry-after-failure';
  failWrite?: boolean;
  routeHttp?: 'reversed' | 'retry' | 'partial';
  providerBudget?: ProviderBudgetPolicy;
  splitOrigins?: boolean;
  placesHttp?: 'success' | 'retry' | 'denied' | 'malformed';
  weatherHttp?: 'success' | 'malformed' | 'unavailable';
  budgetVnd?: number | null;
  travelLimitSeconds?: number | null;
  travelLimitsByMember?: Array<number | null>;
  etaByCandidate?: Record<string, number>;
  scheduledAt?: string;
  prices?: Record<
    string,
    {
      lowerVnd: number;
      upperVnd?: number;
      basis:
        | 'GOOGLE_UNKNOWN'
        | 'PER_PERSON'
        | 'FREE_ADMISSION'
        | 'PER_HOUR'
        | 'PER_GROUP'
        | 'PER_ROOM';
    }
  >;
}

export interface Event {
  sequence: number;
  stage: string;
  evidence: Record<string, unknown>;
}

function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

export async function runFixture(
  fixture: Fixture,
  overrides?: {
    places: PlaceSearchPort;
    routes: RouteMatrixPort;
    weather: WeatherContextPort;
    now: () => Date;
  },
) {
  const events: Event[] = [];
  const emit = (stage: string, evidence: object) =>
    events.push({
      sequence: events.length + 1,
      stage,
      evidence: structuredClone(evidence) as Event['evidence'],
    });
  const calls = { places: 0, routes: 0, weather: 0, elements: 0 };
  const now = overrides?.now ?? (() => new Date(clock));
  let scheduledAt = overrides
    ? new Date(now().getTime() + 3_600_000)
    : new Date(fixture.scheduledAt ?? schedule);
  const config = {
    ...RECOMMENDATION_CONFIG_DEV_V1,
    providerCallBudget: 1,
    ...fixture.config,
  };
  const request: CreateRecommendationRunRequest = {
    requestId,
    categoryMode: 'group_preferences',
    topK: fixture.topK ?? 2,
    filters: { openingFilter: 'ANY', radiusMeters: 2000, ...fixture.filters },
  };
  const acceptedMembers = Array.from(
    { length: fixture.members ?? 2 },
    (_, index) => ({
      userId: 'user-' + String(index + 1).padStart(2, '0'),
      participantId: 'p-' + String(index + 1).padStart(2, '0'),
    }),
  );
  const preferences = {
    getEffectivePreferences: async () =>
      acceptedMembers.map(
        ({ participantId }, index): EffectiveMemberPreference => ({
          participantId,
          budgetVnd:
            fixture.budgetVnd !== undefined
              ? fixture.budgetVnd
              : fixture.shadow
                ? 100_000
                : null,
          maxTravelSeconds: fixture.travelLimitsByMember
            ? fixture.travelLimitsByMember[index]
            : fixture.travelLimitSeconds !== undefined
              ? fixture.travelLimitSeconds
              : fixture.shadow
                ? 200
                : null,
          travelMode: fixture.mixed && index % 2 ? 'TWO_WHEELER' : 'DRIVE',
          tags: fixture.tags?.[index % fixture.tags.length] ?? [tag('coffee')],
        }),
      ),
  };
  const contexts = new RecommendationContextBuilder(
    {
      getCandidateSearchContext: async () => ({
        meetupId,
        scheduledAt: fixture.noSchedule ? null! : scheduledAt,
        acceptedMembers,
        acceptedMemberUserIds: acceptedMembers.map(({ userId }) => userId),
        placeType: 'cafe',
        searchRadiusMeters: request.filters.radiusMeters,
      }),
    },
    {
      getActiveLocations: async () =>
        acceptedMembers
          .slice(
            0,
            Math.max(
              0,
              acceptedMembers.length - (fixture.missingLocations ?? 0),
            ),
          )
          .map(({ userId }, index) => ({
            userId,
            ...center,
            latitude: fixture.splitOrigins
              ? center.latitude + (index % 2 ? 0.001 : -0.001)
              : center.latitude,
          })),
    },
    preferences,
    now,
  );
  const runs = new Map<string, RecommendationRunResult>();
  const paused = gate();
  const resume = gate();
  const pauseRoutes =
    fixture.action === 'late' || fixture.action === 'in-flight';
  const store: RecommendationRunStore = {
    async findByRequest(id, key) {
      return (
        [...runs.values()].find(
          (run) => run.meetupId === id && run.requestId === key,
        ) ?? null
      );
    },
    async findById(id, key) {
      const run = runs.get(key);
      return run?.meetupId === id ? run : null;
    },
    async create(run) {
      const snapshot = {
        ...run,
        candidates: [],
        places: [],
        memberFeatures: [],
      };
      runs.set(run.id, snapshot);
      emit('store-create', { runId: run.id });
      return snapshot;
    },
    async complete(id, completion, completedAt) {
      if (fixture.failWrite)
        throw new Error('fixture: completion write failed');
      const snapshot = {
        ...runs.get(id)!,
        ...completion,
        completedAt,
        status: 'COMPLETED' as const,
      };
      runs.set(id, snapshot);
      emit('store-complete', {
        runId: id,
        fullRank: snapshot.places.map(({ canonicalCandidateKey, rank }) => ({
          canonicalCandidateKey,
          rank,
        })),
        candidates: snapshot.candidates,
      });
      return snapshot;
    },
    async fail(id, failureCode, completedAt) {
      runs.set(id, {
        ...runs.get(id)!,
        status: 'FAILED',
        failureCode,
        completedAt,
      });
      emit('store-fail', { runId: id, failureCode });
    },
  };
  let placesHttpAttempt = 0;
  const placesAdapter = fixture.placesHttp
    ? new GooglePlacesAdapter(
        'fixture-key',
        async (_url, init) => {
          const body = JSON.parse(String(init.body)) as {
            includedType: string;
            locationBias: { circle: { radius: number } };
            pageToken?: string;
          };
          const radius = body.locationBias.circle.radius;
          const attempt = ++placesHttpAttempt;
          const status =
            fixture.placesHttp === 'retry' && attempt === 1
              ? 503
              : fixture.placesHttp === 'denied'
                ? 403
                : 200;
          emit('places-http', {
            attempt,
            status,
            body,
            fieldMask: new Headers(init.headers).get('X-Goog-FieldMask'),
          });
          if (status !== 200) return new Response('{}', { status });
          if (fixture.placesHttp === 'malformed')
            return new Response('not JSON', { status });
          const page =
            fixture.pages?.[
              [body.includedType, radius, body.pageToken ?? 'first'].join(':')
            ];
          const candidates = page?.candidates ??
            fixture.places?.[body.includedType] ?? [makePlace('a')];
          return Response.json({
            places: candidates.map((candidate) => ({
              id: candidate.providerPlaceId,
              displayName: { text: candidate.name },
              primaryType: candidate.primaryType,
              types: candidate.categories,
              location: {
                latitude: candidate.latitude,
                longitude: candidate.longitude,
              },
              rating: candidate.rating,
              userRatingCount: candidate.userRatingCount,
              businessStatus: candidate.businessStatus,
            })),
            nextPageToken: page?.nextPageToken,
          });
        },
        2,
        200,
        undefined,
        now,
      )
    : undefined;
  const places: PlaceSearchPort = {
    async search(input) {
      return (await this.searchPage(input)).candidates;
    },
    async searchPage(input, accounting) {
      const attempt = ++calls.places;
      const key = [
        input.includedType,
        input.radiusMeters,
        input.pageToken ?? 'first',
      ].join(':');
      const configured = fixture.pages?.[key];
      const candidates = fixture.places ?? { cafe: [makePlace('a')] };
      const adapter = overrides?.places ?? placesAdapter;
      if (
        !overrides &&
        !configured &&
        (fixture.pages || !Object.hasOwn(candidates, input.includedType ?? ''))
      ) {
        emit('places-unexpected', { input, key });
        throw new Error('Unexpected Places fixture request: ' + key);
      }
      const source = adapter
        ? await adapter.searchPage(input, accounting)
        : (configured ?? { candidates: candidates[input.includedType!] });
      const page = {
        ...source,
        candidates: source.candidates.map((candidate) => {
          const price = fixture.prices?.[candidate.providerPlaceId];
          if (!price) return candidate;
          const range = {
            currency: 'VND' as const,
            lowerNanos: BigInt(price.lowerVnd) * 1_000_000_000n,
            upperNanos:
              price.upperVnd === undefined
                ? null
                : BigInt(price.upperVnd) * 1_000_000_000n,
            observedAt: now(),
          };
          const priceRange: PlacePriceRange =
            price.basis === 'GOOGLE_UNKNOWN'
              ? { ...range, source: 'google-places-text-search' }
              : {
                  ...range,
                  source: 'verified-place-price',
                  basis: price.basis,
                };
          return { ...candidate, priceRange };
        }),
      };
      emit('places', {
        attempt,
        input,
        nextPageToken: page.nextPageToken,
        occurrences: page.candidates.map(
          ({ priceRange, ...candidate }, index) => ({
            occurrenceId: attempt + ':' + index,
            canonicalCandidateKey:
              (candidate.provider ?? 'google-places') +
              ':' +
              candidate.providerPlaceId,
            hasPriceRange: priceRange !== undefined && priceRange !== null,
            ...candidate,
          }),
        ),
      });
      return page;
    },
  };
  let routeHttpAttempt = 0;
  const fixtureAdapter = fixture.routeHttp
    ? new GoogleRoutesAdapter('fixture-key', async (_url, init) => {
        const body = JSON.parse(String(init.body)) as {
          origins: unknown[];
          destinations: unknown[];
        };
        const attempt = ++routeHttpAttempt;
        const elements = body.origins.length * body.destinations.length;
        const status =
          fixture.routeHttp === 'retry' && attempt === 1 ? 429 : 200;
        emit('routes-http', { attempt, status, elements });
        if (status === 429) return new Response('{}', { status });
        const entries = body.origins
          .flatMap((_, originIndex) =>
            body.destinations.map((__, destinationIndex) => ({
              originIndex,
              destinationIndex,
              condition: 'ROUTE_EXISTS',
              duration: 300 + originIndex * 10 + destinationIndex + 's',
              staticDuration: '300s',
              distanceMeters: 1200,
            })),
          )
          .reverse();
        if (fixture.routeHttp === 'partial') entries.pop();
        return new Response(JSON.stringify(entries), { status });
      })
    : undefined;
  const routes: RouteMatrixPort = {
    async calculateBatch(batch, accounting) {
      const attempt = ++calls.routes;
      calls.elements += batch.origins.length * batch.destinations.length;
      emit('routes-request', { attempt, batch });
      if (pauseRoutes && attempt === 1) {
        paused.open();
        await resume.promise;
      }
      if (
        fixture.awareFailure &&
        attempt > 1 &&
        batch.routingPreference === 'TRAFFIC_AWARE'
      ) {
        emit('routes-error', { attempt, code: 'ROUTE_MATRIX_UNAVAILABLE' });
        throw new Error('fixture: aware batch failed');
      }
      const paired = batch.origins.flatMap((origin) =>
        batch.destinations.map((destination) => ({
          participantId: origin.participantId,
          canonicalCandidateKey: destination.canonicalCandidateKey,
        })),
      );
      const original = batch.destinations.find(
        ({ canonicalCandidateKey, latitude }) =>
          canonicalCandidateKey === fixture.unreachableAtOriginalLocation &&
          latitude === center.latitude,
      );
      const dropIndex =
        fixture.routeFailure && paired.length
          ? 0
          : original
            ? paired.findIndex(
                (pair) =>
                  pair.canonicalCandidateKey === original.canonicalCandidateKey,
              )
            : -1;
      const [dropped] = dropIndex >= 0 ? paired.splice(dropIndex, 1) : [];
      const adapter = overrides?.routes ?? fixtureAdapter;
      const result = adapter
        ? await adapter.calculateBatch(batch, accounting)
        : {
            features: paired.map((pair) => ({
              ...pair,
              etaSeconds:
                fixture.etaByCandidate?.[pair.canonicalCandidateKey] ??
                (batch.routingPreference === 'TRAFFIC_AWARE' ? 420 : 300),
              distanceMeters: 1200,
              staticDurationSeconds: 300,
              status: 'OK' as const,
            })),
            failures:
              dropped && fixture.routeFailure !== 'missing'
                ? [
                    {
                      ...dropped,
                      status: 'NO_ROUTE' as const,
                      providerCode: 'ROUTE_NOT_FOUND',
                    },
                  ]
                : [],
          };
      emit('routes', {
        attempt,
        routingPreference: batch.routingPreference,
        ...result,
      });
      return result;
    },
  };
  const forecast = () =>
    fixture.forecastUnavailable
      ? { availability: 'UNAVAILABLE' as const, provider: 'fixture' }
      : {
          availability: 'AVAILABLE' as const,
          provider: 'fixture',
          precipitationProbability: fixture.rain ?? 80,
          precipitationMm: fixture.rainMm ?? 2,
        };
  const weatherAdapter = fixture.weatherHttp
    ? new OpenMeteoWeatherAdapter(
        async (url) => {
          const request = new URL(String(url));
          const locations = request.searchParams
            .get('latitude')!
            .split(',').length;
          const status = fixture.weatherHttp === 'unavailable' ? 503 : 200;
          emit('weather-http', { locations, status });
          if (status !== 200) return new Response('{}', { status });
          if (fixture.weatherHttp === 'malformed') return Response.json({});
          const hourly = {
            // Open-Meteo reports precipitation for the hour ending at its timestamp.
            time: [(Math.floor(scheduledAt.getTime() / 3_600_000) + 1) * 3600],
            precipitation_probability: [fixture.rain ?? 80],
            precipitation: [fixture.rainMm ?? 2],
          };
          return Response.json(
            locations === 1
              ? { hourly }
              : Array.from({ length: locations }, () => ({ hourly })),
          );
        },
        () => now().getTime(),
      )
    : undefined;
  const weather: WeatherContextPort = {
    async forecast(input) {
      calls.weather++;
      emit('weather-request', { input });
      if (
        fixture.weatherError ||
        fixture.weatherTimeoutLatitudes?.includes(input.latitude)
      )
        throw new Error('fixture: forecast timeout');
      const adapter = overrides?.weather ?? weatherAdapter;
      const result = adapter ? await adapter.forecast(input) : forecast();
      emit('weather', { result });
      return result;
    },
    async forecastBatch(locations, at, signal, onDispatch) {
      calls.weather++;
      emit('weather-batch', { locations, scheduledAt: at });
      if (fixture.weatherError) throw new Error('fixture: forecast timeout');
      onDispatch?.();
      const adapter = overrides?.weather ?? weatherAdapter;
      const result = adapter
        ? await adapter.forecastBatch!(locations, at, signal)
        : locations.map(forecast);
      emit('weather-batch-result', {
        availability: result.map((entry) => entry.availability),
      });
      return result;
    },
  };
  const ranker = new GroupRankerService(config);
  const memberships = {
    findAcceptedParticipantId: async (_id: string, user: string) =>
      acceptedMembers.find(({ userId }) => userId === user)?.participantId ??
      null,
  } as MeetupMembershipReader;
  const freshness = new RecommendationRunFreshnessGuard(
    store,
    { getScheduledAt: async () => scheduledAt },
    preferences,
  );
  const create = new CreateRecommendationRunUseCase(
    store,
    contexts,
    new CandidateGenerator(places, config, emit),
    config,
    now,
    new RouteMatrixService(
      routes,
      new RouteBatchPlanner(config.routeElementLimit),
      fixture.routing,
    ),
    new MemberUtilityService(config),
    ranker,
    undefined,
    undefined,
    freshness,
    undefined,
    fixture.routing,
    weather,
    memberships,
    undefined,
    undefined,
    undefined,
    fixture.providerBudget,
    fixture.shadow,
    fixture.policy ?? 'average-fixed',
    fixture.shadow,
    undefined,
    emit,
  );
  const get = new GetRecommendationRunUseCase(store, freshness, memberships);
  let failure: string | null = null;
  emit('start', { request, config, clock: now(), scheduledAt });
  try {
    const pending = create.execute(actor, meetupId, request);
    if (pauseRoutes) {
      const reached = await Promise.race([
        paused.promise.then(() => true),
        pending.then(() => false),
      ]);
      if (reached) {
        try {
          if (fixture.action === 'late') {
            scheduledAt = new Date(scheduledAt.getTime() + 3600_000);
            emit('schedule-changed', { scheduledAt });
          } else {
            try {
              await create.execute(actor, meetupId, request);
              emit('in-flight-retry', { code: null });
            } catch (error) {
              emit('in-flight-retry', { code: errorCode(error) });
            }
          }
        } finally {
          resume.open();
        }
      }
    }
    const created = await pending;
    if (fixture.action === 'retry') {
      const second = await create.execute(actor, meetupId, request);
      emit('retry', { sameRun: second.id === created.id, executions: calls });
    }
    if (fixture.action === 'replay') {
      const replay = new ReplayRecommendationRunUseCase(
        store,
        memberships,
        ranker,
        new ExplanationBuilder(),
        config,
        new RecommendationObservabilityService(),
      );
      const result = await replay.execute(actor, meetupId, created.id);
      emit('replay', result);
    }
    if (fixture.action === 'stale')
      scheduledAt = new Date(scheduledAt.getTime() + 3600_000);
    const read = await get.execute('user-02', meetupId, created.id);
    emit('read', { viewer: 'p-02', runId: created.id, read });
  } catch (error) {
    failure = errorCode(error);
    if (fixture.action === 'retry-after-failure') {
      try {
        await create.execute(actor, meetupId, request);
      } catch (retryError) {
        emit('failure-retry', { code: errorCode(retryError) });
      }
    }
  }
  const run = [...runs.values()].at(-1);
  emit('finish', {
    failure,
    calls,
    runId: run?.id ?? null,
    status: run?.status ?? null,
  });
  return { events, failure, calls, run };
}

function errorCode(error: unknown): string {
  return error && typeof error === 'object' && 'code' in error
    ? String(error.code)
    : error instanceof Error
      ? error.message
      : String(error);
}
