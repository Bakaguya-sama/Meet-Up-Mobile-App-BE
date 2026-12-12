import type { RecommendationRunStore } from '../ports/recommendation-run-store.port';
import { CandidateGenerator } from '../services/candidate-generator';
import { RecommendationContextBuilder } from '../services/recommendation-context.builder';
import { CreateRecommendationRunUseCase } from './create-recommendation-run.use-case';
import { RouteMatrixService } from '../services/route-matrix.service';
import { RouteBatchPlanner } from '../services/route-batch-planner';
import { MemberUtilityService } from '../services/member-utility.service';
import { GroupRankerService } from '../services/group-ranker.service';
import { RECOMMENDATION_CONFIG_DEV_V1 } from '../recommendation-config';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import type { ExecutionContext } from '@nestjs/common';
import request from 'supertest';
import { configureApp } from '../../../../configure-app';
import { AccessTokenGuard } from '../../../../presentation/http/guards/access-token.guard';
import { RolesGuard } from '../../../../presentation/http/guards/roles.guard';
import { RecommendationsController } from '../../presentation/http/recommendations.controller';
import type { WeatherContextPort } from '../ports/weather-context.port';
import type { RouteMatrixPort } from '../ports/route-matrix.port';
import { OpenMeteoWeatherAdapter } from '../../infrastructure/adapters/open-meteo-weather.adapter';
const input = {
  requestId: 'aaaaaaaa-0000-4000-8000-000000000001',
  topK: 2,
  filters: {
    categories: ['cafe'],
    openingFilter: 'ANY' as const,
    radiusMeters: 1000,
  },
};
const meetupId = 'bbbbbbbb-0000-4000-8000-000000000002';

function createFixture(weather?: WeatherContextPort) {
  const runs = new Map<
    string,
    NonNullable<Awaited<ReturnType<RecommendationRunStore['findByRequest']>>>
  >();
  const store: RecommendationRunStore = {
    findByRequest: (_, requestId) =>
      Promise.resolve(runs.get(requestId) ?? null),
    findById: (_, runId) =>
      Promise.resolve(
        [...runs.values()].find(({ id }) => id === runId) ?? null,
      ),
    create: (run) => {
      const stored = { ...run, candidates: [], memberFeatures: [], places: [] };
      runs.set(run.requestId, stored);
      return Promise.resolve(stored);
    },
    complete: (runId, completion, completedAt) => {
      const stored = [...runs.values()].find(({ id }) => id === runId);
      if (!stored) throw new Error('run fixture not initialized');
      const completed = {
        ...stored,
        ...completion,
        id: runId,
        status: 'COMPLETED' as const,
        completedAt,
      };
      runs.set(stored.requestId, completed);
      return Promise.resolve(completed);
    },
    fail: () => Promise.resolve(),
  };
  const contexts = {
    build: () =>
      Promise.resolve({
        meetupId,
        requestedAt: '2026-10-27T00:00:00.000Z',
        scheduledAt: '2026-10-28T00:00:00.000Z',
        members: [
          {
            participantId: 'p1',
            latitude: 10.7,
            longitude: 106.7,
            preferences: [],
          },
          {
            participantId: 'p2',
            latitude: 10.71,
            longitude: 106.7,
            preferences: [],
          },
        ],
        searchCenter: { latitude: 10.7, longitude: 106.7 },
      }),
  } as unknown as RecommendationContextBuilder;
  const candidates = {
    generate: () =>
      Promise.resolve({
        priceRanges: new Map(),
        candidates: [
          {
            provider: 'google-places',
            providerPlaceId: 'place-1',
            name: 'Cafe',
            latitude: 10.7,
            longitude: 106.7,
            providerTypes: ['cafe'],
            sourceCategory: 'cafe',
            sourcePage: 1,
          },
          {
            provider: 'google-places',
            providerPlaceId: 'place-park',
            name: 'Park',
            latitude: 10.7,
            longitude: 106.701,
            providerTypes: ['park'],
            sourceCategory: 'park',
            sourcePage: 1,
          },
        ],
      }),
  } as unknown as CandidateGenerator;
  const calculateBatch = jest.fn(
    (batch: Parameters<RouteMatrixPort['calculateBatch']>[0]) =>
      Promise.resolve({
        features: batch.origins.flatMap((origin) =>
          batch.destinations.map((destination) => ({
            participantId: origin.participantId,
            canonicalCandidateKey: destination.canonicalCandidateKey,
            etaSeconds: 300,
            distanceMeters: 1000,
            status: 'OK' as const,
          })),
        ),
        failures: [],
      }),
  );
  const useCase = new CreateRecommendationRunUseCase(
    store,
    contexts,
    candidates,
    undefined,
    () => new Date('2026-10-27T00:00:00Z'),
    new RouteMatrixService({ calculateBatch }, new RouteBatchPlanner()),
    new MemberUtilityService(RECOMMENDATION_CONFIG_DEV_V1),
    new GroupRankerService(RECOMMENDATION_CONFIG_DEV_V1),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    weather,
  );
  return { useCase, runs, calculateBatch };
}

describe('recommendation run orchestration', () => {
  it('completes once, returns the stored run on retry, and rejects payload reuse', async () => {
    const { useCase } = createFixture();
    const created = await useCase.execute('actor', meetupId, input);
    expect(created).toMatchObject({
      requestedAt: new Date('2026-10-27T00:00:00.000Z'),
      scheduledAtSnapshot: new Date('2026-10-28T00:00:00.000Z'),
      contextStatus: 'CURRENT_CONTEXT',
    });
    expect(
      created.results[0].memberEtas.map((feature) => feature.etaSeconds),
    ).toEqual([300, 300]);
    await expect(
      useCase.execute('actor', created.meetupId, input),
    ).resolves.toEqual(created);
    await expect(
      useCase.execute('actor', created.meetupId, { ...input, topK: 3 }),
    ).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
  });

  it('applies the HTTP weather contract with Open-Meteo evidence before routing', async () => {
    const dispatch = jest.fn(
      async () =>
        new Response(
          JSON.stringify({
            hourly: {
              time: [Date.parse('2026-10-28T01:00:00Z') / 1000],
              precipitation_probability: [80],
              precipitation: [1],
            },
          }),
        ),
    );
    const { useCase, runs, calculateBatch } = createFixture(
      new OpenMeteoWeatherAdapter(dispatch, () =>
        Date.parse('2026-10-27T00:00:00Z'),
      ),
    );
    const module = await Test.createTestingModule({
      controllers: [RecommendationsController],
      providers: [
        { provide: CreateRecommendationRunUseCase, useValue: useCase },
        {
          provide: ConfigService,
          useValue: { getOrThrow: () => 'api/v1', get: () => false },
        },
      ],
    })
      .useMocker(() => ({}))
      .overrideGuard(AccessTokenGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          context.switchToHttp().getRequest<{ user: { id: string } }>().user = {
            id: 'actor',
          };
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
    const app = module.createNestApplication();
    configureApp(app);
    try {
      await app.init();
      const start = (weatherPolicy: unknown, key: string) =>
        request(app.getHttpServer())
          .post('/api/v1/meetups/' + meetupId + '/recommendation-runs')
          .set('Idempotency-Key', key)
          .send({
            topK: 2,
            filters: {
              ...input.filters,
              categories: ['cafe', 'park'],
              weatherPolicy,
            },
          });
      const key = (suffix: number) =>
        'aaaaaaaa-0000-4000-8000-00000000000' + suffix;
      await start(null, key(1)).expect(400);
      await start('INVALID', key(1)).expect(400);
      const off = await start('OFF', key(1)).expect(200);
      expect(off.body.weatherPolicyEffective).toBe('OFF');
      expect(dispatch).not.toHaveBeenCalled();
      const warn = await start(undefined, key(2)).expect(200);
      expect(warn.body).toMatchObject({
        weatherPolicyRequested: 'WARN_ONLY',
        weatherPolicyEffective: 'WARN_ONLY',
      });
      expect(runs.get(key(2))?.payloadHash).toBe(
        '8e5afc4f6f288207d166cf6983a0e6d797370a21c954f2c4e1bca4824b431a4c',
      );
      const ids = (result: {
        results: Array<{ candidate: { providerPlaceId: string } }>;
      }) => result.results.map(({ candidate }) => candidate.providerPlaceId);
      expect(ids(warn.body)).toEqual(ids(off.body));
      expect(warn.body.results).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            weatherWarning: expect.objectContaining({ code: 'POSSIBLE_RAIN' }),
          }),
        ]),
      );
      const filtered = await start('FILTER_OUTDOOR', key(3)).expect(200);
      expect(filtered.body).toMatchObject({
        weatherPolicyRequested: 'FILTER_OUTDOOR',
        weatherPolicyEffective: 'FILTER_OUTDOOR',
      });
      expect(ids(filtered.body)).toEqual(['place-1']);
      expect(calculateBatch.mock.calls.at(-1)?.[0].destinations).toHaveLength(
        1,
      );
      expect(runs.get(key(3))).toMatchObject({
        weatherPolicyVersion: 'weather-policy-v2',
        candidates: expect.arrayContaining([
          expect.objectContaining({
            providerPlaceId: 'place-park',
            filterReason: 'WEATHER_UNSUITABLE',
            weatherEvidence: expect.objectContaining({ severity: 0.4 }),
          }),
        ]),
      });
      expect((await start('FILTER_OUTDOOR', key(3)).expect(200)).body).toEqual(
        filtered.body,
      );
      await start('OFF', key(3)).expect(409);
      expect(dispatch).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });
});
