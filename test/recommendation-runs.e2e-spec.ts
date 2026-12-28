import { PLACE_DIRECTORY } from '../src/bounded-contexts/meetups/application/ports/place-directory.port';
import { GooglePlaceDirectoryAdapter } from '../src/bounded-contexts/meetups/infrastructure/adapters/google-place-directory.adapter';
import { MeetupScheduleReader } from '../src/bounded-contexts/meetups/application/public/meetup-schedule-reader';
import { OpenMeteoWeatherAdapter } from '../src/bounded-contexts/recommendations/infrastructure/adapters/open-meteo-weather.adapter';
import type { WeatherPolicy } from '../src/bounded-contexts/recommendations/domain/recommendation-run';
import { StartNewMeetupCollectionUseCase } from '../src/bounded-contexts/meetups/application/use-cases/start-new-meetup-collection.use-case';
import { CreateMeetupUseCase } from '../src/bounded-contexts/meetups/application/use-cases/create-meetup.use-case';
import { INVITEE_ELIGIBILITY, type InviteeEligibilityPort } from '../src/bounded-contexts/meetups/application/ports/invitee-eligibility.port';
import { CreateRecommendationRunUseCase } from '../src/bounded-contexts/recommendations/application/use-cases/create-recommendation-run.use-case';
import type { RecommendationSearchPolicy } from '../src/bounded-contexts/recommendations/application/recommendation-config';
import type { ProviderBudgetPolicy } from '../src/bounded-contexts/recommendations/application/services/provider-accounting';
import { RecommendationObservabilityService } from '../src/bounded-contexts/recommendations/application/services/recommendation-observability.service';
import { readFile } from 'node:fs/promises';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { PreferenceCollectionRounds1792330000000 } from '../src/infrastructure/database/migrations/1792330000000-preference-collection-rounds';
import { PREFERENCE_SUGGESTION_PROVIDER } from '../src/bounded-contexts/meetups/application/ports/preference-suggestion.port';
import {
  PREFERENCE_DRAFT_STORE,
  type PreferenceDraftStore,
} from '../src/bounded-contexts/meetups/application/ports/preference-draft-store.port';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { Module, type INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { json, urlencoded } from 'express';
import { DataSource } from 'typeorm';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PLACE_SEARCH } from '../src/bounded-contexts/recommendations/application/ports/place-search.port';
import { ROUTE_MATRIX } from '../src/bounded-contexts/recommendations/application/ports/route-matrix.port';
import { GooglePlacesAdapter } from '../src/bounded-contexts/recommendations/infrastructure/adapters/google-places.adapter';
import { GoogleRoutesAdapter } from '../src/bounded-contexts/recommendations/infrastructure/adapters/google-routes.adapter';
import { RecommendationsModule } from '../src/bounded-contexts/recommendations/recommendations.module';
import { configureApp } from '../src/configure-app';
import { configuration } from '../src/infrastructure/config/configuration';
import { validateEnvironment } from '../src/infrastructure/config/environment.validation';
import { DatabaseModule } from '../src/infrastructure/database/typeorm/database.module';
import { RedisModule } from '../src/infrastructure/redis/redis.module';
import { RedisService } from '../src/infrastructure/redis/redis.service';
import { RecommendationRunFreshnessGuard } from '../src/bounded-contexts/recommendations/application/public/recommendation-run-freshness.guard';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { GetRecommendationRunUseCase } from '../src/bounded-contexts/recommendations/application/use-cases/get-recommendation-run.use-case';
import { ReplayRecommendationRunUseCase } from '../src/bounded-contexts/recommendations/application/use-cases/replay-recommendation-run.use-case';
import { GroupRankerService } from '../src/bounded-contexts/recommendations/application/services/group-ranker.service';
import { CastMeetupVoteUseCase } from '../src/bounded-contexts/meetups/application/use-cases/cast-meetup-vote.use-case';
import { FinalizeMeetupUseCase } from '../src/bounded-contexts/meetups/application/use-cases/finalize-meetup.use-case';
import { VoteWinnerDomainService } from '../src/bounded-contexts/meetups/domain/services/vote-winner.domain-service';
import { TypeOrmMeetupVotingUnitOfWork } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/typeorm-meetup-voting-unit-of-work';
import { TypeOrmRecommendationVotingReader } from '../src/bounded-contexts/recommendations/infrastructure/adapters/typeorm-recommendation-voting-reader';
import { RecommendationRunEntity } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/entities/recommendation-run.typeorm-entity';
import { RecommendationPlaceEntity } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/entities/recommendation-place.typeorm-entity';

jest.setTimeout(30_000);

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateEnvironment,
    }),
    DatabaseModule,
    RedisModule,
    RecommendationsModule,
  ],
})
class RecommendationE2eModule {}

interface RecommendationRunHttpBody {
  id: string;
  meetupId: string;
  requestId: string;
  status: string;
  effectiveK: number;
  warnings: string[];
  routeBatchCount: number;
  routeElementCount: number;
  contextStatus: 'CURRENT_CONTEXT' | 'STALE_CONTEXT';
  requestedAt: string;
  scheduledAtSnapshot: string;
  openingFilter: string;
  algorithmVersion: string;
  configVersion: string;
  featureSchemaVersion: string;
  results: Array<{
    rank: number;
    avgEtaSeconds: number;
    maxEtaSeconds: number;
    scheduledOpeningStatus: 'OPEN' | 'UNKNOWN' | null;
    candidate: { providerPlaceId: string; canonicalCandidateKey: string };
    memberEtas: Array<{
      participantId: string;
      etaSeconds: number;
    }>;
    viewerFeature: {
      participantId: string;
      matchedTags: Array<{ tagCode: string }>;
      travelUtility: number;
      preferenceUtility: number;
      placeQualityUtility: number;
      memberUtility: number;
    } | null;
    explanation: {
      summaryCode: string;
      facts: Array<{ key: string; value: string | number; source: string }>;
    };
  }>;
}

describe('Recommendation run HTTP + PostgreSQL + Redis + Google HTTP boundary', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let redis: RedisService;
  let google: Server;
  let googleEndpoint: string;
  let googleMode:
    | 'success'
    | 'empty'
    | 'failure'
    | 'routeFailure'
    | 'noRoute'
    | 'scheduleChange'
    | 'scheduledOpen'
    | 'scheduledClosed'
    | 'scheduledUnknown'
    | 'multiple'
    | 'e1Taxonomy'
    | 'parkLegacy'
    | 'adaptiveSearch'
    | 'e4'
    | 'budgetMixed'
    | 'budgetShadow'
    | 'parkGain'
    | 'parkDuplicate' = 'success';
  let beforePlaceVerification: (() => Promise<void>) | undefined;
  const directPlaceFetch = jest.fn(async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(input));
    const fields = new Headers(init?.headers).get('X-Goog-FieldMask');
    if (url.pathname.endsWith(':searchText')) {
      const { textQuery, pageToken } = JSON.parse(String(init?.body)) as { textQuery: string; pageToken?: string };
      if (textQuery === 'empty') return Response.json({});
      if (textQuery === 'error') return new Response(null, { status: 503 });
      if (textQuery === 'timeout') {
        return new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
        });
      }
      const places = pageToken ? [{ id: 'test-place-b', displayName: { text: 'Second' } }] : [
        { id: 'test-place-a', displayName: { text: 'First' }, formattedAddress: 'Address A' },
        { id: 'test-place-b', displayName: { text: 'Second' } },
      ];
      return Response.json({ places, ...(!pageToken && { nextPageToken: 'second-page' }) });
    }
    const id = url.pathname.split('/').at(-1);
    if (id === 'missing-place') return new Response(null, { status: 404 });
    if (id === 'blocked-place') await beforePlaceVerification?.();
    if (fields === 'id,businessStatus') return Response.json({ id });
    return Response.json({
      id,
      displayName: { text: 'Place details' },
      ...(id === 'test-place-a' && { rating: 4.4, userRatingCount: 320 }),
      regularOpeningHours: { weekdayDescriptions: ['Monday: 8:00 AM ? 9:00 PM'] },
      googleMapsUri: 'https://www.google.com/maps/search/?api=1&query=place',
      attributions: [{ provider: 'Test provider' }],
    });
  });
  let routeRequestCount = 0;
  const e4Routes: Array<{ travelMode: string; origins: unknown[]; destinations: unknown[] }> = [];
  let radiusFixture: 'near' | 'split' | 'outlier' | 'twoSteps' | 'noRoute' | 'allNoRoute' | 'routesCap' | 'missingRoute' | 'rateLimited' | 'deadline' = 'split';
  let beforeRouteResponse: (() => Promise<void>) | undefined;
  const placeRequestBodies: Array<Record<string, unknown>> = [];
  const placeFieldMasks: string[] = [];
  const actorId = randomUUID();
  const memberId = randomUUID();
  const outsiderId = randomUUID();
  const meetupId = randomUUID();
  const actorSessionId = randomUUID();
  const memberSessionId = randomUUID();
  const outsiderSessionId = randomUUID();
  const actorParticipantId = `10000000${randomUUID().slice(8)}`;
  const memberParticipantId = `20000000${randomUUID().slice(8)}`;
  const accessSecret = process.env.JWT_ACCESS_SECRET!;

  beforeAll(async () => {
    google = createServer((incoming, response) => {
      let body = '';
      incoming.on('data', (chunk: Buffer) => {
        body += chunk.toString('utf8');
      });
      incoming.on('end', async () => {
        const isRoute = incoming.url?.includes('computeRouteMatrix') ?? false;
        if (
          googleMode === 'failure' ||
          (googleMode === 'routeFailure' && isRoute)
        ) {
          response.writeHead(503, { 'Content-Type': 'application/json' });
          response.end(JSON.stringify({ error: 'unavailable' }));
          return;
        }
        if (googleMode === 'adaptiveSearch' && radiusFixture === 'deadline' && !isRoute) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
        const parsed = JSON.parse(body) as {
          pageToken?: string;
          includedType?: string;
          locationBias?: { circle: { center: { longitude: number }; radius: number } };
        };
        if (googleMode === 'adaptiveSearch' && radiusFixture === 'rateLimited' && !isRoute) {
          placeRequestBodies.push(parsed);
          response.writeHead(429);
          response.end('{}');
          return;
        }
        response.writeHead(200, { 'Content-Type': 'application/json' });
        if (isRoute) {
          routeRequestCount += 1;
          await beforeRouteResponse?.();
          if (googleMode === 'adaptiveSearch') {
            type Waypoint = { waypoint?: { location?: { latLng?: { longitude: number } } } };
            const { origins, destinations } = JSON.parse(body) as { origins: Waypoint[]; destinations: Waypoint[] };
            response.end(JSON.stringify(radiusFixture === 'missingRoute' ? [] :
              origins.flatMap((origin, originIndex) => destinations.map((destination, destinationIndex) => {
                const longitude = destination.waypoint?.location?.latLng?.longitude ?? 0;
                const distance = Math.round(109000 * Math.abs(longitude - (origin.waypoint?.location?.latLng?.longitude ?? 0)));
                const blocked = radiusFixture === 'allNoRoute' ||
                  ((radiusFixture === 'noRoute' || radiusFixture === 'routesCap') && longitude < 106.724 && originIndex === 1);
                return blocked
                  ? { originIndex, destinationIndex, condition: 'ROUTE_NOT_FOUND', status: { code: 5 } }
                  : { originIndex, destinationIndex, condition: 'ROUTE_EXISTS', distanceMeters: distance, duration: (180 + Math.round(distance / 8)) + 's' };
              }))
            ));
            return;
          }
          const routeInput = JSON.parse(body) as {
            travelMode: string,
            origins: unknown[];
            destinations: unknown[];
          };
          if (googleMode === 'e4') e4Routes.push(routeInput);
          response.end(
            JSON.stringify(
              routeInput.origins.flatMap((_, originIndex) =>
                routeInput.destinations.map((__, destinationIndex) => ({
                  originIndex,
                  destinationIndex,
                  condition:
                    googleMode === 'noRoute'
                      ? 'ROUTE_NOT_FOUND'
                      : 'ROUTE_EXISTS',
                  ...(googleMode === 'noRoute'
                    ? { status: { code: 5 } }
                    : {
                        distanceMeters: 1000 + originIndex,
                        duration: `${
                          googleMode.startsWith('scheduled')
                            ? 1500
                            : googleMode === 'e4'
                              ? (routeInput.travelMode === 'DRIVE' ? 480 : 300) + originIndex
                              : 300 + originIndex
                        }s`,
                      }),
                })),
              ),
            ),
          );
          return;
        }
        placeRequestBodies.push(parsed);
        placeFieldMasks.push(
          typeof incoming.headers['x-goog-fieldmask'] === 'string'
            ? incoming.headers['x-goog-fieldmask']
            : '',
        );
        if (googleMode === 'adaptiveSearch') {
          const { center, radius } = parsed.locationBias!.circle;
          const type = parsed.includedType;
          const rows: Array<[string, string, number]> = [];
          if (type === 'cafe' || type === 'coffee_shop') {
            if (radiusFixture === 'near') rows.push(['near-cafe', 'cafe', 106.705]);
            if (radiusFixture === 'split') {
              if (center.longitude < 106.72) rows.push(['west-cafe', 'cafe', 106.705]);
              else rows.push(['buffered-cafe', 'cafe', 106.754], ['outside-cafe', 'cafe', 106.780]);
            }
            if (radiusFixture === 'outlier' && center.longitude > 106.71)
              rows.push(['central-cafe', 'cafe', 106.727]);
            if (radiusFixture === 'twoSteps') rows.push(['four-km-cafe', 'cafe', 106.762]);
            if (['noRoute', 'allNoRoute', 'routesCap', 'missingRoute'].includes(radiusFixture))
              rows.push(['near-cafe', 'cafe', 106.721], ['buffered-cafe', 'cafe', 106.754]);
          }
          if (radiusFixture === 'twoSteps' && type === 'restaurant' && radius === 3000)
            rows.push(['far-restaurant', 'restaurant', 106.79]);
          response.end(JSON.stringify({
            places: rows.map(([id, primaryType, longitude]) => ({
              id, primaryType, types: [primaryType], displayName: { text: id },
              location: { latitude: 10.7, longitude }, businessStatus: 'OPERATIONAL',
            })),
            ...(radiusFixture === 'twoSteps' && radius === 2000 && type === 'cafe'
              ? { nextPageToken: 'initial-only' } : {}),
          }));
          return;
        }
        if (googleMode === 'scheduleChange') {
          const places = [
            { id: 'closes-at-20', closeHour: 20 },
            { id: 'closes-at-23', closeHour: 23 },
          ].map(({ id, closeHour }) => ({
            id, displayName: { text: id }, primaryType: 'cafe', types: ['cafe'],
            location: { latitude: 10.701, longitude: 106.701 },
            businessStatus: 'OPERATIONAL', utcOffsetMinutes: 420,
            regularOpeningHours: { periods: Array.from({ length: 7 }, (_, day) => ({
              open: { day, hour: 10, minute: 0 },
              close: { day, hour: closeHour, minute: 0 },
            })) },
          }));
          response.end(JSON.stringify({ places }));
          return;
        }
        if (googleMode === 'e4') {
          const rows = parsed.includedType === 'restaurant'
            ? ['poor', 'group', 'unknown']
            : parsed.includedType === 'park' ? ['park-one', 'park-two'] : [];
          response.end(JSON.stringify({ places: rows.map((id, index) => ({
            id,
            types: [parsed.includedType],
            primaryType: parsed.includedType,
            displayName: { text: id },
            location: { latitude: 10.702, longitude: 106.702 + index / 10000 },
            businessStatus: 'OPERATIONAL',
            ...(id === 'group' ? { goodForGroups: true, reservable: true } : {}),
            ...(id === 'poor' ? { goodForGroups: false } : {}),
          })) }));
          return;
        }
        if (googleMode === 'budgetMixed') {
          const venues: Record<string, [string, string | null]> = {
            restaurant: ['restaurant', '150000'],
            movie_theater: ['movie_theater', '100000'],
            park: ['park', null],
            museum: ['museum', '40000'],
            sports_complex: ['sports_complex', '200000'],
          };
          const venue = venues[parsed.includedType ?? ''];
          response.end(JSON.stringify({ places: venue ? [{
            id: venue[0], primaryType: venue[0], types: [venue[0]],
            displayName: { text: venue[0] }, businessStatus: 'OPERATIONAL',
            location: { latitude: 10.701, longitude: 106.701 },
            ...(venue[1] !== null && placeFieldMasks.at(-1)?.includes('places.priceRange')
              ? { priceRange: { startPrice: { currencyCode: 'VND', units: venue[1] } } }
              : {}),
          }] : [] }));
          return;
        }
        if (googleMode === 'budgetShadow') {
          const hasPriceMask = placeFieldMasks.at(-1)?.includes('places.priceRange');
          const rows = parsed.pageToken
            ? [{ id: 'value', rating: 4.9, lower: '50000' }, { id: 'missing', rating: 3 }]
            : [{ id: 'expensive', rating: 5, lower: '150000' }];
          response.end(JSON.stringify({
            places: rows.map(({ id, rating, lower }) => ({
              id, rating, userRatingCount: 100,
              displayName: { text: id }, primaryType: 'restaurant', types: ['restaurant'],
              location: { latitude: 10.701, longitude: 106.701 },
              businessStatus: 'OPERATIONAL',
              ...(hasPriceMask && lower ? { priceRange: {
                startPrice: { currencyCode: 'VND', units: lower },
                endPrice: { currencyCode: 'VND', units: '250000' },
              } } : {}),
            })),
            ...(parsed.pageToken ? {} : { nextPageToken: 'budget-page-2' }),
          }));
          return;
        }
        if (['e1Taxonomy', 'parkLegacy', 'parkGain', 'parkDuplicate'].includes(googleMode)) {
          const places: Record<string, Array<[string, string, string[]]>> = {
            restaurant: [
              ['noodle-1', 'noodle_shop', ['noodle_shop', 'restaurant']],
              ['family-1', 'family_restaurant', ['family_restaurant', 'restaurant']],
            ],
            noodle_shop: [
              ['noodle-1', 'noodle_shop', ['restaurant', 'noodle_shop']],
              ['noodle-2', 'ramen_restaurant', ['restaurant', 'ramen_restaurant']],
            ],
            hot_pot_restaurant: [['hotpot-1', 'hot_pot_restaurant', ['restaurant', 'hot_pot_restaurant']]],
            cafe: [['coffee-1', 'coffee_shop', ['coffee_shop', 'cafe']]],
            movie_theater: [['movie-1', 'movie_theater', ['movie_theater']]],
            park: [
              ['park-1', 'park', ['park']],
              ['garden-1', 'botanical_garden', ['botanical_garden', 'point_of_interest']],
              ...(googleMode === 'parkLegacy' ? [
                ['wrong-group', 'cafe', ['cafe']], ['unknown-place', 'point_of_interest', ['point_of_interest']],
              ] as Array<[string, string, string[]]> : []),
            ],
            botanical_garden: [['garden-1', 'botanical_garden', ['botanical_garden']]],
            city_park: googleMode === 'parkGain'
              ? [['city-1', 'city_park', ['city_park']]]
              : [['park-1', 'park', ['park', 'city_park']]],
            pizza_restaurant: [['pizza-1', 'pizza_restaurant', ['pizza_restaurant', 'restaurant']]],
            sports_complex: [['sports-1', 'sports_complex', ['sports_complex']]],
            tennis_court: [['tennis-1', 'tennis_court', ['tennis_court']]],
            shopping_mall: [['mall-1', 'shopping_mall', ['shopping_mall']]],
          };
          response.end(JSON.stringify({ places: (places[parsed.includedType ?? ''] ?? [])
            .map(([id, primaryType, types], index) => ({
              id, displayName: { text: id }, primaryType, types,
              location: { latitude: 10.701 + index * 0.0001, longitude: 106.701 },
              businessStatus: 'OPERATIONAL',
            })) }));
          return;
        }
        response.end(
          JSON.stringify({
            places:
              googleMode === 'empty'
                ? []
                : (googleMode === 'multiple'
                    ? ['cafe-3', 'cafe-1', 'cafe-2']
                    : ['cafe-1']
                  ).map((id) => ({
                    id,
                    displayName: { text: `Cafe ${id}` },
                    types: ['cafe'],
                    location: {
                      latitude: 10.7 + Number(id.at(-1)) * 0.0001,
                      longitude: 106.7,
                    },
                    businessStatus: 'OPERATIONAL',
                    ...(googleMode === 'scheduledUnknown'
                      ? {}
                      : googleMode === 'scheduledClosed'
                        ? {
                            utcOffsetMinutes: 0,
                            regularOpeningHours: {
                              periods: [
                                {
                                  open: { day: 0, hour: 1, minute: 0 },
                                  close: { day: 0, hour: 2, minute: 0 },
                                },
                              ],
                            },
                          }
                        : googleMode === 'scheduledOpen'
                          ? {
                              utcOffsetMinutes: 0,
                              regularOpeningHours: {
                                periods: [
                                  {
                                    open: { day: 0, hour: 0, minute: 0 },
                                  },
                                ],
                              },
                            }
                          : { currentOpeningHours: { openNow: true } }),
                  })),
            ...(parsed.pageToken ? {} : {}),
          }),
        );
      });
    });
    await new Promise<void>((resolve) =>
      google.listen(0, '127.0.0.1', resolve),
    );
    const address = google.address();
    if (!address || typeof address === 'string')
      throw new Error('HTTP boundary');
    googleEndpoint = `http://127.0.0.1:${address.port}/v1/places:searchText`;

    const previousEnabled = process.env.MEETUP_PREFERENCE_AI_ENABLED;
    const previousExplanation = process.env.AI_EXPLANATION_ENABLED;
    process.env.AI_EXPLANATION_ENABLED = 'false';
    process.env.MEETUP_PREFERENCE_AI_ENABLED = 'true';
    const fixture = await Test.createTestingModule({
      imports: [RecommendationE2eModule],
    })
      .overrideProvider(PREFERENCE_SUGGESTION_PROVIDER)
      .useValue({
        suggest: async (input: { message?: string; audio?: unknown; tags: Array<{ id: number; parentActivityTagId?: number }> }) => ({
          preferences: input.audio
            ? [{ activityTagId: 2, operation: 'set', level: 'high', evidence: 'cà phê' }]
            : input.message?.startsWith('Đi tối đa') || input.message?.startsWith('Mình đi ô tô')
            ? []
            : input.message === 'Muốn ăn mì và xem phim'
            ? [
                { activityTagId: 20, operation: 'set', level: 'high', evidence: 'mì' },
                { activityTagId: 3, operation: 'set', level: 'normal', evidence: 'xem phim' },
              ]
            : input.message === 'Đổi sang lẩu, bỏ mì'
              ? [
                  { activityTagId: 20, operation: 'remove', level: null, evidence: 'bỏ mì' },
                  { activityTagId: 21, operation: 'set', level: 'high', evidence: 'lẩu' },
                ]
              : [{ activityTagId: 5, operation: 'set', level: 'high', evidence: 'cong vien' }],
          budget: { action: 'keep', amountVnd: null, evidence: '' },
          ...(input.message?.startsWith('Mình đi ô tô') ? {
            travelMode: { action: 'set', mode: 'DRIVE', evidence: input.message },
          } : {}),
          clarification: 'none',
          transcript: input.audio ? 'Tôi rất thích đi cà phê' : null,
          ...(input.message?.startsWith('Đi tối đa') ? {
            travelLimit: { action: 'set', seconds: 1800, evidence: input.message },
          } : {}),
        }),
      })
      .overrideProvider(PLACE_DIRECTORY)
      .useValue(new GooglePlaceDirectoryAdapter('fixture-key', (input, init) => {
        if (String(input).endsWith('/blocked-place')) return directPlaceFetch(input, { ...init, signal: undefined });
        return directPlaceFetch(input, init);
      }, 250))
      .overrideProvider(PLACE_SEARCH)
      .useFactory({
        factory: () =>
          new GooglePlacesAdapter('test-key', fetch, 2, 1_000, googleEndpoint),
      })
      .overrideProvider(ROUTE_MATRIX)
      .useFactory({
        factory: () =>
          new GoogleRoutesAdapter(
            'test-key',
            fetch,
            2,
            1_000,
            googleEndpoint.replace(
              '/v1/places:searchText',
              '/distanceMatrix/v2:computeRouteMatrix',
            ),
          ),
      })
      .compile();
    if (previousEnabled === undefined)
      delete process.env.MEETUP_PREFERENCE_AI_ENABLED;
    else process.env.MEETUP_PREFERENCE_AI_ENABLED = previousEnabled;
    if (previousExplanation === undefined)
      delete process.env.AI_EXPLANATION_ENABLED;
    else process.env.AI_EXPLANATION_ENABLED = previousExplanation;
    app = fixture.createNestApplication({ bodyParser: false });
    app.use(json({ limit: '4mb' }));
    app.use(urlencoded({ limit: '4mb', extended: true }));
    configureApp(app);
    await app.init();
    db = app.get(DataSource);
    redis = app.get(RedisService);
    await seed();
  });

  afterAll(async () => {
    await redis?.del(`meetup-location:${meetupId}:${actorId}`);
    await redis?.del(`meetup-location:${meetupId}:${memberId}`);
    await db?.query('DELETE FROM votes WHERE meetup_id = $1', [meetupId]);
    await db?.query(
      `UPDATE meetup_sessions
       SET chosen_recommendation_place_id = NULL,
           chosen_run_id = NULL,
           chosen_by_id = NULL,
           chosen_at = NULL
       WHERE id = $1`,
      [meetupId],
    );
    await db?.query('DELETE FROM recommendation_runs WHERE meetup_id = $1', [
      meetupId,
    ]);
    await db?.query(
      `DELETE FROM chat_conversation_members
       WHERE conversation_id IN (
         SELECT id FROM chat_conversations WHERE meetup_id = $1
       )`,
      [meetupId],
    );
    await db?.query('DELETE FROM chat_conversations WHERE meetup_id = $1', [
      meetupId,
    ]);
    await db?.query('DELETE FROM meetup_sessions WHERE id = $1', [meetupId]);
    await db?.query(
      'DELETE FROM user_sessions WHERE user_account_id IN ($1, $2, $3)',
      [actorId, memberId, outsiderId],
    );
    await db?.query('DELETE FROM user_accounts WHERE id IN ($1, $2, $3)', [
      actorId,
      memberId,
      outsiderId,
    ]);
    await app?.close();
    if (google) {
      await new Promise<void>((resolve, reject) =>
        google.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });

  async function seed() {
    await db.query(
      `INSERT INTO user_accounts (id, email, display_name, created_at, updated_at) VALUES ($1, $2, 'Actor', NOW(), NOW()), ($3, $4, 'Member', NOW(), NOW()), ($5, $6, 'Outsider', NOW(), NOW())`,
      [
        actorId,
        `${actorId}@test.invalid`,
        memberId,
        `${memberId}@test.invalid`,
        outsiderId,
        `${outsiderId}@test.invalid`,
      ],
    );
    await db.query(
      `INSERT INTO user_sessions (id, user_account_id, refresh_token_hash, refresh_token_family_id, expires_at, created_at) VALUES ($1, $2, $3, $4, NOW() + interval '1 day', NOW())`,
      [actorSessionId, actorId, randomUUID(), randomUUID()],
    );
    await db.query(
      `INSERT INTO user_sessions (id, user_account_id, refresh_token_hash, refresh_token_family_id, expires_at, created_at) VALUES ($1, $2, $3, $4, NOW() + interval '1 day', NOW())`,
      [memberSessionId, memberId, randomUUID(), randomUUID()],
    );
    await db.query(
      `INSERT INTO user_sessions (id, user_account_id, refresh_token_hash, refresh_token_family_id, expires_at, created_at) VALUES ($1, $2, $3, $4, NOW() + interval '1 day', NOW())`,
      [outsiderSessionId, outsiderId, randomUUID(), randomUUID()],
    );
    await db.query(
      `INSERT INTO privacy_settings (id, user_id, sharing_mode, is_location_sharing_enabled, use_approximate_location, nearby_feature_enabled, selected_friend_ids, updated_at) VALUES ($1, $2, 'meetup_only', true, false, false, '{}', NOW() - interval '1 minute'), ($3, $4, 'meetup_only', true, true, false, '{}', NOW() - interval '1 minute')`,
      [randomUUID(), actorId, randomUUID(), memberId],
    );
    await db.query(
      `INSERT INTO meetup_sessions (id, organizer_id, title, scheduled_at, invitation_deadline_at, search_radius_m, place_type, recommendation_mode, status, created_at, updated_at) VALUES ($1, $2, 'E2E', $3, $4, 1000, 'cafe', 'balanced', 'inviting', NOW(), NOW())`,
      [
        meetupId,
        actorId,
        '2030-01-01T19:00:00.000Z',
        '2030-01-01T18:00:00.000Z',
      ],
    );
    await db.query(
      `INSERT INTO meetup_participants (id, meetup_id, user_id, status, invited_by_id, responded_at, joined_at) VALUES ($1, $2, $3, 'accepted', $3, NOW(), NOW()), ($4, $2, $5, 'accepted', $3, NOW(), NOW())`,
      [actorParticipantId, meetupId, actorId, memberParticipantId, memberId],
    );
  }

  async function refreshFixtureLocations() {
    const recordedAt = new Date().toISOString();
    await redis.set(
      `meetup-location:${meetupId}:${actorId}`,
      JSON.stringify({
        latitude: 10.7,
        longitude: 106.7,
        accuracy: 10,
        recordedAt,
      }),
      300,
    );
    await redis.set(
      `meetup-location:${meetupId}:${memberId}`,
      JSON.stringify({
        latitude: 10.704,
        longitude: 106.704,
        accuracy: 15,
        recordedAt,
      }),
      300,
    );
  }

  async function token(userId = actorId, sessionId = actorSessionId) {
    return new JwtService().signAsync(
      { sub: userId, sid: sessionId, type: 'access' },
      {
        secret: accessSecret,
        algorithm: 'HS256',
        issuer: process.env.JWT_ISSUER,
        audience: process.env.JWT_AUDIENCE,
        expiresIn: 900,
      },
    );
  }

  const body = () => ({
    topK: 2,
    filters: {
      categories: ['cafe'],
      openingFilter: 'OPEN_AT_REQUEST_TIME',
      radiusMeters: 1000,
    },
  });

  const scheduledBody = () => ({
    topK: 2,
    filters: {
      categories: ['cafe'],
      openingFilter: 'OPEN_AT_SCHEDULED_TIME',
      radiusMeters: 1000,
    },
  });

  beforeEach(async () => {
    // Fixtures start on the baseline even when the developer .env enables the E3 pilot.
    Object.assign(app.get(CreateRecommendationRunUseCase), {
      searchPolicy: 'medoid-fixed', placeSuitabilityEnabled: false, weather: undefined,
    });
    await refreshFixtureLocations();
    await db.query(
      `UPDATE meetup_sessions SET preference_collection_status = 'COLLECTING',
      active_recommendation_run_id = NULL, preference_round = preference_round + 1 WHERE id = $1`,
      [meetupId],
    );
  });

  it('searches Google Places and reads place details through authenticated endpoints', async () => {
    const auth = 'Bearer ' + await token();
    const search = (body: object) => request(app.getHttpServer()).post('/api/v1/places/search')
      .set('Authorization', auth).send(body);
    const details = (id: string) => request(app.getHttpServer()).get('/api/v1/places/' + id)
      .set('Authorization', auth);
    directPlaceFetch.mockClear();
    await request(app.getHttpServer()).post('/api/v1/places/search').send({ query: 'coffee' }).expect(401);
    await search({ query: '   ' }).expect(400);
    await search({ query: 'coffee', pageSize: 21 }).expect(400);
    expect(directPlaceFetch).not.toHaveBeenCalled();
    const first = await search({ query: ' coffee ', pageSize: 2 }).expect(200);
    expect(first.body.places.map((place: { placeId: string }) => place.placeId)).toEqual(['test-place-a', 'test-place-b']);
    expect(first.body.nextPageToken).toBe('second-page');
    expect(JSON.parse(String(directPlaceFetch.mock.calls[0][1]?.body))).toEqual({ textQuery: 'coffee', pageSize: 2 });
    const searchMask = new Headers(directPlaceFetch.mock.calls[0][1]?.headers).get('X-Goog-FieldMask');
    expect(searchMask).toContain('nextPageToken');
    expect(searchMask).not.toContain('rating');
    await search({ query: 'coffee', pageSize: 2, pageToken: first.body.nextPageToken }).expect(200)
      .expect(({ body }) => expect(body.nextPageToken).toBeNull());
    expect(JSON.parse(String(directPlaceFetch.mock.calls[1][1]?.body)).pageToken).toBe('second-page');
    await details('test-place-a').expect(200).expect(({ body }) => expect(body).toMatchObject({
      rating: 4.4, userRatingCount: 320, attributions: [{ provider: 'Test provider' }],
      regularOpeningHours: { weekdayDescriptions: [expect.any(String)] },
    }));
    const detailsMask = new Headers(directPlaceFetch.mock.calls[2][1]?.headers).get('X-Goog-FieldMask');
    expect(detailsMask).toContain('rating');
    expect(detailsMask).not.toContain('reviews');
    await details('test-place-b').expect(200).expect(({ body }) => expect(body.rating).toBeUndefined());
    await details('missing-place').expect(404);
    await search({ query: 'empty' }).expect(200, { places: [], nextPageToken: null });
    await search({ query: 'error' }).expect(503);
    await search({ query: 'timeout' }).expect(503);
  });

  it.each(['fixed', 'poll'] as const)('persists and completes a DIRECT meetup with %s time', async (schedule) => {
    const api = request(app.getHttpServer());
    const base = '/api/v1/meetups';
    const host = 'Bearer ' + await token();
    const member = 'Bearer ' + await token(memberId, memberSessionId);
    const outsider = 'Bearer ' + await token(outsiderId, outsiderSessionId);
    const eligibility = jest.spyOn(app.get<InviteeEligibilityPort>(INVITEE_ELIGIBILITY), 'eligibleIds').mockResolvedValue([memberId]);
    const creator = app.get(CreateMeetupUseCase) as unknown as { timePollCreationEnabled: boolean };
    const pollFlag = jest.replaceProperty(creator, 'timePollCreationEnabled', false);
    const place = (placeId: string) => ({ provider: 'GOOGLE_PLACES', placeId });
    const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    const title = 'Direct ' + randomUUID();
    const fixed = time(90);
    const options = [fixed, time(120)];
    const payload = {
      title, placeSelectionMode: 'DIRECT', selectedPlace: place('test-place-a'),
      invitationDeadlineAt: time(40), inviteeIds: [memberId],
      ...(schedule === 'fixed' ? { scheduledAt: fixed } : { timePoll: { options, deadlineAt: time(20) } }),
    };
    let id: string | undefined;
    try {
      if (schedule === 'poll') {
        await api.post(base).set('Authorization', host).send({
          title, invitationDeadlineAt: time(40), inviteeIds: [memberId],
          timePoll: { options }, preferenceDeadlineAt: time(20), placeType: 'cafe', searchRadiusM: 1000,
        }).expect(409).expect(({ body }) => expect(body.code).toBe('MEETUP_TIME_POLL_UNAVAILABLE'));
      }
      const beforeEvents = await db.query('SELECT count(*)::int AS count FROM outbox_events');
      await api.post(base).set('Authorization', host).send({ ...payload, selectedPlace: place('missing-place') }).expect(404);
      expect(await db.query('SELECT id FROM meetup_sessions WHERE title = $1', [title])).toEqual([]);
      expect(await db.query('SELECT count(*)::int AS count FROM outbox_events')).toEqual(beforeEvents);
      const created = await api.post(base).set('Authorization', host).send(payload).expect(201);
      id = created.body.id;
      const path = base + '/' + id;
      expect(created.body).toMatchObject({ placeSelectionMode: 'DIRECT', selectedPlace: place('test-place-a'),
        status: 'inviting', placeType: null, searchRadiusM: null, chosenRunId: null, chosenRecommendationPlaceId: null });
      await api.get(path).set('Authorization', outsider).expect(404);
      await api.post(path + '/invitations/accept').set('Authorization', member).expect(200);
      await api.get(path).set('Authorization', member).expect(200)
        .expect(({ body }) => expect(body.selectedPlace).toEqual(place('test-place-a')));
      await api.patch(path + '/selected-place').set('Authorization', member).send(place('test-place-b')).expect(403);
      await api.patch(path + '/selected-place').set('Authorization', host).send(place('test-place-b')).expect(200);
      await api.post(path + '/finalize').set('Authorization', member).expect(403);
      await api.get(path + '/preferences').set('Authorization', member).expect(409);
      await api.post(path + '/preferences/suggest').set('Authorization', member).send({ message: 'cafe' }).expect(409);
      await api.put(path + '/preferences').set('Authorization', member).send({ preferences: [] }).expect(409);
      const unusedRun = path + '/recommendation-runs/' + randomUUID();
      await api.put(unusedRun + '/vote').set('Authorization', member)
        .send({ recommendationPlaceId: randomUUID() }).expect(409);
      await api.post(unusedRun + '/finalize').set('Authorization', host).expect(409);
      await api.post(path + '/recommendation-runs').set('Authorization', host)
        .set('Idempotency-Key', randomUUID()).send(body()).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MEETUP_PLACE_SELECTION_MODE_MISMATCH'));
      if (schedule === 'poll') {
        const optionId = created.body.timePoll.options[0].id;
        await api.post(path + '/finalize').set('Authorization', host).expect(409)
          .expect(({ body }) => expect(body.code).toBe('MEETUP_SCHEDULE_REQUIRED'));
        await api.put(path + '/time-poll/votes/me').set('Authorization', member).send({ optionIds: [optionId] }).expect(200);
        await db.query("UPDATE meetup_time_polls SET deadline_at = NOW() WHERE meetup_id = $1", [id]);
        await api.post(path + '/time-poll/finalize').set('Authorization', host).send({ optionId }).expect(200)
          .expect(({ body }) => expect(body).toMatchObject({ status: 'inviting', scheduledAt: fixed, selectedPlace: place('test-place-b') }));
      }
      let verifyStarted!: () => void;
      let releaseVerification!: () => void;
      const started = new Promise<void>((resolveStarted) => { verifyStarted = resolveStarted; });
      const release = new Promise<void>((resolveRelease) => { releaseVerification = resolveRelease; });
      beforePlaceVerification = () => { verifyStarted(); return release; };
      const pendingChange = api.patch(path + '/selected-place').set('Authorization', host).send(place('blocked-place')).then((response) => response);
      try {
        await started;
        await api.post(path + '/finalize').set('Authorization', host).expect(200)
          .expect(({ body }) => expect(body).toMatchObject({ status: 'selected', selectedPlace: place('test-place-b') }));
      } finally {
        releaseVerification();
      }
      expect((await pendingChange).status).toBe(409);
      await api.post(path + '/finalize').set('Authorization', host).expect(200);
      const events = await db.query(
        "SELECT event_name, destination, payload FROM outbox_events WHERE payload->>'meetupId' = $1 AND event_name IN ('MeetupFinalized.v2', 'MeetupReminderDue.v1') ORDER BY event_name, destination", [id],
      );
      expect(events).toMatchObject([
        { event_name: 'MeetupFinalized.v2', destination: 'push', payload: { providerPlaceId: 'test-place-b' } },
        { event_name: 'MeetupFinalized.v2', destination: 'realtime', payload: { providerPlaceId: 'test-place-b' } },
        { event_name: 'MeetupReminderDue.v1', destination: 'push' },
      ]);
      expect(await app.get(MeetupScheduleReader).reminderRecipients(events[2].payload, new Date())).toEqual({ recipients: expect.arrayContaining([actorId, memberId]) });
      await api.post(path + '/finish').set('Authorization', host).expect(409);
      await db.query(
        "UPDATE meetup_sessions SET scheduled_at = NOW() - interval '1 minute', invitation_deadline_at = NOW() - interval '2 minutes' WHERE id = $1", [id],
      );
      await api.post(path + '/finish').set('Authorization', host).expect(200);
      const calls = directPlaceFetch.mock.calls.length;
      for (const [authorization, total] of [[member, 1], [outsider, 0]] as const) {
        await api.get(base + '/history').query({ q: title, limit: 1 }).set('Authorization', authorization).expect(200)
          .expect(({ body }) => {
            expect(body.total).toBe(total);
            if (total) expect(body.items[0]).toMatchObject({ meetupId: id, placeSelectionMode: 'DIRECT', selectedPlace: place('test-place-b') });
          });
      }
      expect(directPlaceFetch).toHaveBeenCalledTimes(calls);
      expect(await db.query('SELECT count(*)::int AS count FROM recommendation_runs WHERE meetup_id = $1', [id])).toEqual([{ count: 0 }]);
    } finally {
      beforePlaceVerification = undefined;
      pollFlag.restore();
      eligibility.mockRestore();
      if (id) {
        await db.query('DELETE FROM chat_conversation_members WHERE conversation_id IN (SELECT id FROM chat_conversations WHERE meetup_id = $1)', [id]);
        await db.query('DELETE FROM chat_conversations WHERE meetup_id = $1', [id]);
        await db.query('DELETE FROM meetup_sessions WHERE id = $1', [id]);
        await db.query("DELETE FROM outbox_events WHERE payload->>'meetupId' = $1", [id]);
      }
    }
  });

  it('publishes the final scheduling routes and scopes in OpenAPI', () => {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Scheduling contract')
        .setVersion('9.4')
        .build(),
    );
    const path = '/api/v1/meetups/{meetupId}';
    const routes = document.paths;
    expect(routes[path + '/schedule']?.patch?.requestBody).toMatchObject({
      content: {
        'application/json': {
          schema: { required: ['scheduledAt', 'expectedScheduleRevision'] },
        },
      },
    });
    const startNew = routes[path + '/start-new']?.post;
    const idempotencyKey = startNew?.parameters?.find(
      (parameter) =>
        'name' in parameter && parameter.name === 'Idempotency-Key',
    );
    expect(idempotencyKey).toMatchObject({ in: 'header', required: true });
    expect(startNew).toMatchObject({
      requestBody: {
        content: {
          'application/json': {
            schema: {
              required: [
                'options',
                'preferenceDeadlineAt',
                'expectedScheduleRevision',
              ],
            },
          },
        },
      },
    });
    expect(routes[path + '/collection/start-new']).toBeUndefined();
    expect(
      routes[path + '/recommendation-runs']?.post?.requestBody,
    ).toMatchObject({
      content: {
        'application/json': {
          schema: {
            properties: {
              refresh: { type: 'boolean' },
              expectedScheduleRevision: { type: 'integer' },
              expectedCollectionCycle: { type: 'integer' },
              expectedPreferenceRound: { type: 'integer' },
            },
          },
        },
      },
    });
  });

  it('gates a new run on official time and response deadline without provider work', async () => {
    const base = '/api/v1/meetups/' + meetupId;
    const authorization = 'Bearer ' + await token();
    const start = (path = base) => request(app.getHttpServer()).post(path + '/recommendation-runs')
      .set('Authorization', authorization).set('Idempotency-Key', randomUUID()).send(body());
    const createMeetup = app.get(CreateMeetupUseCase) as unknown as { timePollCreationEnabled: boolean };
    const toggle = jest.replaceProperty(createMeetup, 'timePollCreationEnabled', false);
    const startNew = app.get<unknown, { enabled: boolean }>(
      StartNewMeetupCollectionUseCase,
    );
    const restartToggle = jest.replaceProperty(startNew, 'enabled', true);
    const eligibility = jest.spyOn(app.get<InviteeEligibilityPort>(INVITEE_ELIGIBILITY), 'eligibleIds')
      .mockResolvedValue([outsiderId]);
    const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    const createPoll = () => request(app.getHttpServer()).post('/api/v1/meetups')
      .set('Authorization', authorization).send({
        title: 'Pending time meetup', inviteeIds: [outsiderId], placeType: 'cafe', searchRadiusM: 1500,
        timePoll: { options: [time(90), time(120)] }, preferenceDeadlineAt: time(30),
        invitationDeadlineAt: time(60), voteDeadlineAt: time(150),
      });
    let pollMeetupId: string | undefined;
    const lateId = randomUUID();
    const lateSession = randomUUID();
    const before = [placeRequestBodies.length, routeRequestCount];
    try {
      await createPoll().expect(409).expect(({ body }) => expect(body.code).toBe('MEETUP_TIME_POLL_UNAVAILABLE'));
      toggle.replaceValue(true);
      const created = await createPoll().expect(201);
      pollMeetupId = created.body.id as string;
      const pollPath = '/api/v1/meetups/' + pollMeetupId;
      expect(created.body).toMatchObject({ scheduledAt: null, scheduleStatus: 'PENDING' });
      toggle.replaceValue(false);
      restartToggle.replaceValue(false);
      await createPoll()
        .expect(409)
        .expect(({ body }: { body: { code: string } }) =>
          expect(body.code).toBe('MEETUP_TIME_POLL_UNAVAILABLE'),
        );
      await request(app.getHttpServer())
        .post(base + '/start-new')
        .set('Authorization', authorization)
        .set('Idempotency-Key', randomUUID())
        .send({
          expectedScheduleRevision: 0,
          options: [time(90), time(120)],
          preferenceDeadlineAt: time(30),
        })
        .expect(409)
        .expect(({ body }: { body: { code: string } }) =>
          expect(body.code).toBe('MEETUP_TIME_POLL_UNAVAILABLE'),
        );
      await request(app.getHttpServer()).get(pollPath).set('Authorization', authorization).expect(200)
        .expect(({ body }) => expect(body.timePoll).toMatchObject({
          ...created.body.timePoll,
          options: created.body.timePoll.options.map((option: object) => ({ ...option, voteCount: 0 })),
        }));
      await request(app.getHttpServer()).get('/api/v1/meetups').set('Authorization', authorization).expect(200)
        .expect(({ body }) => expect(body.items).toEqual(expect.arrayContaining([
          expect.objectContaining({ id: pollMeetupId, scheduledAt: null, scheduleStatus: 'PENDING' }),
        ])));
      const invited = 'Bearer ' + await token(outsiderId, outsiderSessionId);
      const suggested = await request(app.getHttpServer()).post(pollPath + '/preferences/suggest')
        .set('Authorization', invited).send({ message: '19:30, muon di cong vien' }).expect(200);
      expect(suggested.body.mode).toBe('proposal');
      await request(app.getHttpServer()).put(pollPath + '/preferences')
        .set('Authorization', invited).send(suggested.body.confirmation).expect(200);
      expect(await db.query('SELECT option_id FROM meetup_time_votes WHERE meetup_id = $1', [pollMeetupId])).toEqual([]);
      await start(pollPath).expect(409).expect(({ body }) => expect(body.code).toBe('MEETUP_SCHEDULE_REQUIRED'));
      await request(app.getHttpServer()).post(pollPath + '/recommendations/candidates')
        .set('Authorization', authorization).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MEETUP_SCHEDULE_REQUIRED'));
      const [first, second] = created.body.timePoll.options;
      const vote = (authorization: string, optionIds: string[]) => request(app.getHttpServer())
        .put(pollPath + '/time-poll/votes/me').set('Authorization', authorization).send({ optionIds });
      const finalize = (input: object, actor = authorization) => request(app.getHttpServer())
        .post(pollPath + '/time-poll/finalize').set('Authorization', actor).send(input);
      await vote(invited, [first.id]).expect(403);
      await request(app.getHttpServer()).post(pollPath + '/invitations/accept')
        .set('Authorization', invited).expect(200);
      const link = await request(app.getHttpServer()).post(pollPath + '/invite-links')
        .set('Authorization', authorization).send({ expiresAt: time(50) }).expect(201);
      const { inviteUrl, expiresAt } = link.body as {
        inviteUrl: string;
        expiresAt: string;
      };
      const linkToken = new URL(inviteUrl).pathname.split('/').at(-1)!;
      await request(app.getHttpServer())
        .get('/api/v1/meetup-invites/' + linkToken + '/preview')
        .expect(200, {
          title: 'Pending time meetup',
          scheduledAt: null,
          scheduleStatus: 'PENDING',
          expiresAt,
        });
      const joinedByLink = 'Bearer ' + await token(memberId, memberSessionId);
      await vote(joinedByLink, [first.id]).expect(404);
      await request(app.getHttpServer()).post('/api/v1/meetup-invites/' + linkToken + '/accept')
        .set('Authorization', joinedByLink).expect(200);
      await vote(invited, [first.id, second.id]).expect(200);
      await vote(invited, [second.id, first.id]).expect(200);
      await vote(invited, [randomUUID()]).expect(400);
      await vote(invited, [first.id, first.id]).expect(400);
      await vote(joinedByLink, [second.id]).expect(200);
      await request(app.getHttpServer()).get(pollPath).set('Authorization', joinedByLink).expect(200)
        .expect(({ body }) => {
          expect(body.timePoll.myOptionIds).toEqual([second.id]);
          expect(body.timePoll.options.every((option: { voteCount?: number }) => option.voteCount === undefined)).toBe(true);
        });
      await request(app.getHttpServer()).get(pollPath).set('Authorization', authorization).expect(200)
        .expect(({ body }) => expect(body.timePoll.options.map((option: { voteCount: number }) => option.voteCount)).toEqual([1, 2]));
      await vote(invited, []).expect(200, { optionIds: [] });
      await finalize({ optionId: first.id }, invited).expect(403);
      await finalize({ optionId: first.id }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MEETUP_TIME_POLL_OPEN'));
      await db.query("UPDATE meetup_time_polls SET deadline_at = NOW() WHERE meetup_id = $1", [pollMeetupId]);
      await db.query("UPDATE meetup_sessions SET preference_deadline_at = NOW() WHERE id = $1", [pollMeetupId]);
      await db.query(
        "INSERT INTO user_accounts (id, email, display_name, created_at, updated_at) VALUES ($1, $2, 'Late guest', NOW(), NOW())",
        [lateId, `${lateId}@test.invalid`],
      );
      await db.query(
        "INSERT INTO user_sessions (id, user_account_id, refresh_token_hash, refresh_token_family_id, expires_at, created_at) VALUES ($1, $2, $3, $4, NOW() + interval '1 day', NOW())",
        [lateSession, lateId, randomUUID(), randomUUID()],
      );
      const late = 'Bearer ' + await token(lateId, lateSession);
      await request(app.getHttpServer()).post('/api/v1/meetup-invites/' + linkToken + '/accept')
        .set('Authorization', late).expect(200)
        .expect(({ body }) => expect(body.alreadyMember).toBe(false));
      await vote(late, [first.id]).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MEETUP_TIME_POLL_CLOSED'));
      await db.query("UPDATE meetup_sessions SET invitation_deadline_at = NOW() WHERE id = $1", [pollMeetupId]);
      await request(app.getHttpServer()).get(pollPath).set('Authorization', authorization).expect(200)
        .expect(({ body }) => expect(body.timePoll.status).toBe('AWAITING_FINALIZATION'));
      await finalize({ optionId: first.id }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MEETUP_TIME_DEADLINE_CONFLICT'));
      const decision = { optionId: first.id, voteDeadlineAt: null };
      const attempts = await Promise.all([
        finalize(decision),
        finalize({ optionId: second.id, voteDeadlineAt: null }),
        vote(invited, [second.id]),
      ]);
      expect(attempts.slice(0, 2).map((result) => result.status).sort()).toEqual([200, 409]);
      expect(attempts[2].status).toBe(409);
      expect(attempts[2].body.code).toBe('MEETUP_TIME_POLL_CLOSED');
      const confirmed = attempts.find((result) => result.status === 200)!;
      const selected = confirmed.body.timePoll.chosenOptionId as string;
      await finalize({ optionId: selected, voteDeadlineAt: null }).expect(200);
      await finalize({ optionId: selected, voteDeadlineAt: time(70) }).expect(
        409,
      );
      const confirmationPushes = await db.query<
        { payload: { scheduledAt: string } }[]
      >(
        `
        SELECT payload FROM outbox_events WHERE payload->>'meetupId' = $1
          AND event_name = 'MeetupTimeConfirmed.v1' AND destination = 'push'`,
        [pollMeetupId],
      );
      expect(confirmationPushes).toHaveLength(1);
      expect(confirmationPushes[0].payload.scheduledAt).toBe(
        (confirmed.body as { scheduledAt: string }).scheduledAt,
      );
      await request(app.getHttpServer())
        .get(pollPath)
        .set('Authorization', authorization)
        .expect(200)
        .expect(({ body }) => {
          expect(body.scheduledAt).toEqual(confirmed.body.scheduledAt);
          expect(body.timePoll).toMatchObject({ status: 'FINALIZED', chosenOptionId: selected });
          expect(body.timePoll.options.map((option: { voteCount: number }) => option.voteCount)).toEqual([0, 1]);
          expect(body.timePoll).not.toHaveProperty('finalizationRequestHash');
        });
      expect(await db.query('SELECT id FROM recommendation_runs WHERE meetup_id = $1', [pollMeetupId])).toEqual([]);
      expect([placeRequestBodies.length, routeRequestCount]).toEqual(before);
      for (const [user, latitude] of [[actorId, 10.7], [memberId, 10.704]] as const) {
        await redis.set(`meetup-location:${pollMeetupId}:${user}`, JSON.stringify({
          latitude, longitude: 106.7, accuracy: 10, recordedAt: new Date().toISOString(),
        }), 300);
      }
      await start(pollPath).expect(200).expect(({ body }) =>
        expect(body.scheduledAtSnapshot).toBe(confirmed.body.scheduledAt));
      const beforeEarly = [placeRequestBodies.length, routeRequestCount];

      await db.query(
        "UPDATE meetup_sessions SET preference_deadline_at = NOW() + interval '5 minutes' WHERE id = $1",
        [meetupId],
      );
      await start().expect(409).expect(({ body }) => expect(body.code).toBe('PREFERENCE_COLLECTION_OPEN'));
      expect([placeRequestBodies.length, routeRequestCount]).toEqual(beforeEarly);
      const closeEarly = (actor: string, expectedRound: number) => request(app.getHttpServer())
        .post(base + '/preference-collection/close-early').set('Authorization', actor).send({ expectedRound });
      const [{ preference_round: round }] = await db.query('SELECT preference_round FROM meetup_sessions WHERE id = $1', [meetupId]);
      await closeEarly(joinedByLink, round).expect(403);
      const closed = await closeEarly(authorization, round).expect(200);
      expect(closed.body).toMatchObject({ preferenceCollectionStatus: 'COLLECTING', preferenceClosedAt: expect.any(String) });
      await closeEarly(authorization, round).expect(200, closed.body);
      await request(app.getHttpServer()).put(base + '/preferences').set('Authorization', authorization)
        .send({ preferences: [] }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('PREFERENCE_COLLECTION_CLOSED_EARLY'));
      expect([placeRequestBodies.length, routeRequestCount]).toEqual(beforeEarly);
      googleMode = 'routeFailure';
      await start().expect(503);
      await request(app.getHttpServer()).get(base).set('Authorization', authorization).expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ preferenceCollectionStatus: 'COLLECTING', preferenceClosedAt: closed.body.preferenceClosedAt }));
      googleMode = 'success';
      const key = randomUUID();
      const run = () => request(app.getHttpServer()).post(base + '/recommendation-runs')
        .set('Authorization', authorization).set('Idempotency-Key', key).send(body());
      const completed = await run().expect(200);
      await run().expect(200).expect(({ body }) => expect(body.id).toBe(completed.body.id));
    } finally {
      googleMode = 'success';
      toggle.restore();
      restartToggle.restore();
      eligibility.mockRestore();
      await db.query('UPDATE meetup_sessions SET preference_deadline_at = NULL, preference_closed_at = NULL WHERE id = $1', [meetupId]);
      if (pollMeetupId) {
        await redis.del(`meetup-location:${pollMeetupId}:${actorId}`);
        await redis.del(`meetup-location:${pollMeetupId}:${memberId}`);
        await db.query("UPDATE meetup_sessions SET preference_collection_status = 'COLLECTING', active_recommendation_run_id = NULL WHERE id = $1", [pollMeetupId]);
        await db.query('DELETE FROM recommendation_runs WHERE meetup_id = $1', [pollMeetupId]);
        await db.query("DELETE FROM outbox_events WHERE payload->>'meetupId' = $1", [pollMeetupId]);
        await db.query(
          'DELETE FROM chat_conversation_members WHERE conversation_id IN (SELECT id FROM chat_conversations WHERE meetup_id = $1)',
          [pollMeetupId],
        );
        await db.query('DELETE FROM chat_conversations WHERE meetup_id = $1', [pollMeetupId]);
        await db.query('DELETE FROM meetup_sessions WHERE id = $1', [pollMeetupId]);
      }
      await db.query('DELETE FROM user_sessions WHERE id = $1', [lateSession]);
      await db.query('DELETE FROM user_accounts WHERE id = $1', [lateId]);
    }
  });

  it('confirms an open time poll and closes both response windows atomically', async () => {
    const host = 'Bearer ' + await token();
    const member = 'Bearer ' + await token(memberId, memberSessionId);
    const createMeetup = app.get(CreateMeetupUseCase) as unknown as { timePollCreationEnabled: boolean };
    const toggle = jest.replaceProperty(createMeetup, 'timePollCreationEnabled', true);
    const eligibility = jest.spyOn(app.get<InviteeEligibilityPort>(INVITEE_ELIGIBILITY), 'eligibleIds')
      .mockResolvedValue([memberId]);
    const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    const deadline = time(30);
    const inviteDeadline = time(45);
    let id: string | undefined;
    const providerCalls = [placeRequestBodies.length, routeRequestCount];
    try {
      const created = await request(app.getHttpServer()).post('/api/v1/meetups')
        .set('Authorization', host).send({
          title: 'End responses early', inviteeIds: [memberId], placeType: 'cafe',
          searchRadiusM: 1500, timePoll: { options: [time(90), time(120)] },
          preferenceDeadlineAt: deadline, invitationDeadlineAt: inviteDeadline, voteDeadlineAt: time(150),
        }).expect(201);
      id = created.body.id as string;
      const path = '/api/v1/meetups/' + id;
      const [first, second] = created.body.timePoll.options;
      const close = (payload: object, authorization = host) => request(app.getHttpServer())
        .post(path + '/preference-collection/close-early').set('Authorization', authorization).send(payload);
      const vote = () => request(app.getHttpServer()).put(path + '/time-poll/votes/me')
        .set('Authorization', member).send({ optionIds: [second.id] });
      const put = (payload: object) => request(app.getHttpServer()).put(path + '/preferences')
        .set('Authorization', member).send(payload);

      await request(app.getHttpServer()).post(path + '/invitations/accept')
        .set('Authorization', member).expect(200);
      const outsider = 'Bearer ' + await token(outsiderId, outsiderSessionId);
      await close({ expectedRound: 1 }).expect(400);
      await close({ expectedRound: 1, voteDeadlineAt: null }).expect(400);
      await close({ expectedRound: 1, optionId: first.id }, member).expect(403);
      await close({ expectedRound: 2, optionId: first.id }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('PREFERENCE_ROUND_MISMATCH'));
      await close({ expectedRound: 1, optionId: randomUUID() }).expect(400);
      await close({ expectedRound: 1, optionId: first.id }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MEETUP_TIME_DEADLINE_CONFLICT'));

      // Isolate AI quota from the other tests that reuse the member account.
      const draftStore = app.get<PreferenceDraftStore>(PREFERENCE_DRAFT_STORE);
      const providerAllowance = jest.spyOn(draftStore, 'allowRequest').mockResolvedValueOnce(true);
      const sessionAllowance = jest.spyOn(draftStore, 'registerSession').mockResolvedValueOnce(true);
      let receipt: { confirmation: object; response: object };
      try {
        const draft = await request(app.getHttpServer()).post(path + '/preferences/suggest')
          .set('Authorization', member).send({ message: 'Muon di cong vien' }).expect(200);
        expect(draft.body.mode).toBe('proposal');
        const confirmation = draft.body.confirmation as object;
        const saved = await put(confirmation).expect(200);
        receipt = { confirmation, response: saved.body as object };
      } finally {
        providerAllowance.mockRestore();
        sessionAllowance.mockRestore();
      }
      const decision = { expectedRound: 1, optionId: first.id, voteDeadlineAt: null };
      const [closed, contemporaneousVote, contemporaneousWrite, finalize] = await Promise.all([
        close(decision),
        vote(),
        put({ preferences: [], budgetVnd: 50_000 }),
        request(app.getHttpServer()).post(path + '/time-poll/finalize')
          .set('Authorization', host).send({ optionId: second.id }),
      ]);
      expect(closed.status).toBe(200);
      expect([200, 409]).toContain(contemporaneousVote.status);
      expect([200, 409]).toContain(contemporaneousWrite.status);
      expect(finalize.status).toBe(409);
      expect(closed.body).toMatchObject({
        scheduledAt: first.scheduledAt,
        chosenOptionId: first.id,
        timePollClosedAt: expect.any(String),
        preferenceDeadlineAt: deadline,
      });
      expect(closed.body.timePollClosedAt).toBe(closed.body.preferenceClosedAt);
      await vote().expect(409).expect(({ body }) => expect(body.code).toBe('MEETUP_TIME_POLL_CLOSED'));
      await put({ preferences: [], aiSuggestionId: randomUUID(), aiSuggestionRevision: 1 }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('PREFERENCE_COLLECTION_CLOSED_EARLY'));
      await put(receipt.confirmation).expect(200, receipt.response);
      await close(decision).expect(200, closed.body);
      await close({ ...decision, optionId: second.id }).expect(409);
      await close({ ...decision, voteDeadlineAt: time(60) }).expect(409);
      const confirmationPushes = await db.query<
        { payload: { scheduledAt: string }; recipient_ids: string[] }[]
      >(
        `
        SELECT payload, recipient_ids FROM outbox_events WHERE payload->>'meetupId' = $1
          AND event_name = 'MeetupTimeConfirmed.v1' AND destination = 'push'`,
        [id],
      );
      expect(confirmationPushes).toHaveLength(1);
      expect(confirmationPushes[0].payload.scheduledAt).toBe(
        (first as { scheduledAt: string }).scheduledAt,
      );
      expect(confirmationPushes[0].recipient_ids).toEqual([memberId]);
      await request(app.getHttpServer()).get(path).set('Authorization', host).expect(200)
        .expect(({ body }) => expect(body).toMatchObject({
          scheduledAt: first.scheduledAt, invitationDeadlineAt: inviteDeadline, voteDeadlineAt: null,
          timePoll: { status: 'FINALIZED', chosenOptionId: first.id, deadlineAt: deadline },
        }));
      expect(await db.query('SELECT id FROM recommendation_runs WHERE meetup_id = $1', [id])).toEqual([]);
      expect([placeRequestBodies.length, routeRequestCount]).toEqual(providerCalls);

      for (const [user, latitude] of [[actorId, 10.7], [memberId, 10.704]] as const) {
        await redis.set(`meetup-location:${id}:${user}`, JSON.stringify({
          latitude, longitude: 106.7, accuracy: 10, recordedAt: new Date().toISOString(),
        }), 300);
      }
      const key = randomUUID();
      const start = () => request(app.getHttpServer()).post(path + '/recommendation-runs')
        .set('Authorization', host).set('Idempotency-Key', key).send(body());
      const run = await start().expect(200);
      expect(run.body.scheduledAtSnapshot).toBe(first.scheduledAt);
      await start().expect(200).expect(({ body }) => expect(body.id).toBe(run.body.id));

      await request(app.getHttpServer()).post(path + '/preference-collection/reopen')
        .set('Authorization', host).send({ expectedRound: 1, preferenceDeadlineAt: time(45) }).expect(200);
      await close(decision).expect(409)
        .expect(({ body }) => expect(body.code).toBe('PREFERENCE_ROUND_MISMATCH'));
      await put({ preferences: [], budgetVnd: 20_000 }).expect(200);
      await request(app.getHttpServer()).get(path).set('Authorization', outsider).expect(404);
    } finally {
      toggle.restore();
      eligibility.mockRestore();
      if (id) {
        await redis.del(`meetup-location:${id}:${actorId}`);
        await redis.del(`meetup-location:${id}:${memberId}`);
        await db.query("UPDATE meetup_sessions SET preference_collection_status = 'COLLECTING', active_recommendation_run_id = NULL WHERE id = $1", [id]);
        await db.query('DELETE FROM recommendation_runs WHERE meetup_id = $1', [id]);
        await db.query("DELETE FROM outbox_events WHERE payload->>'meetupId' = $1", [id]);
        await db.query(
          'DELETE FROM chat_conversation_members WHERE conversation_id IN (SELECT id FROM chat_conversations WHERE meetup_id = $1)',
          [id],
        );
        await db.query('DELETE FROM chat_conversations WHERE meetup_id = $1', [id]);
        await db.query('DELETE FROM meetup_sessions WHERE id = $1', [id]);
      }
    }
  });

  it('updates suggestions after schedule changes and starts a separate response cycle on the same meetup', async () => {
    const host = 'Bearer ' + await token();
    const member = 'Bearer ' + await token(memberId, memberSessionId);
    const creation = app.get(CreateMeetupUseCase) as unknown as { timePollCreationEnabled: boolean };
    const starting = app.get(StartNewMeetupCollectionUseCase) as unknown as { enabled: boolean };
    const createFlag = jest.replaceProperty(creation, 'timePollCreationEnabled', true);
    const restartFlag = jest.replaceProperty(starting, 'enabled', true);
    const eligibility = jest.spyOn(app.get<InviteeEligibilityPort>(INVITEE_ELIGIBILITY), 'eligibleIds').mockResolvedValue([memberId]);
    const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    const firstTime = time(120);
    let id: string | undefined;
    try {
      const created = await request(app.getHttpServer()).post('/api/v1/meetups').set('Authorization', host)
        .send({ title: 'Phase 9.3', inviteeIds: [memberId], placeType: 'cafe', searchRadiusM: 1500,
          timePoll: { options: [firstTime, time(140)] }, preferenceDeadlineAt: time(20), invitationDeadlineAt: time(60) }).expect(201);
      id = created.body.id;
      const path = '/api/v1/meetups/' + id;
      const detail = () => request(app.getHttpServer()).get(path).set('Authorization', host).expect(200);
      const save = (payload: object) => request(app.getHttpServer()).put(path + '/preferences')
        .set('Authorization', member).send(payload);
      const voteTime = (payload: object) => request(app.getHttpServer()).put(path + '/time-poll/votes/me')
        .set('Authorization', member).send(payload);
      const close = (payload: object) => request(app.getHttpServer()).post(path + '/preference-collection/close-early')
        .set('Authorization', host).send(payload);
      const start = (key: string, fields = {}, auth = host) => request(app.getHttpServer()).post(path + '/recommendation-runs')
        .set('Authorization', auth).set('Idempotency-Key', key).send({ ...body(), ...fields });
      const change = (scheduledAt: string, expectedScheduleRevision: number, deadlines = {}) =>
        request(app.getHttpServer()).patch(path + '/schedule').set('Authorization', host)
          .send({ scheduledAt, expectedScheduleRevision, ...deadlines });
      const scope = (detail: { collectionCycle: number; scheduleRevision: number; preferenceRound: number }) => ({
        expectedCollectionCycle: detail.collectionCycle,
        expectedScheduleRevision: detail.scheduleRevision,
        expectedPreferenceRound: detail.preferenceRound,
      });
      const [first] = created.body.timePoll.options;
      await request(app.getHttpServer()).post(path + '/invitations/accept').set('Authorization', member).expect(200);
      await voteTime({ optionIds: [first.id] }).expect(200);
      await save({ preferences: [{ activityTagId: 1, level: 'high' }], budgetVnd: 25_000, maxTravelSeconds: 1200, travelMode: 'DRIVE' }).expect(200);
      const drafts = app.get<PreferenceDraftStore>(PREFERENCE_DRAFT_STORE);
      const requestBudget = jest.spyOn(drafts, 'allowRequest').mockResolvedValue(true);
      const sessionBudget = jest.spyOn(drafts, 'registerSession').mockResolvedValue(true);
      const suggest = () => request(app.getHttpServer()).post(path + '/preferences/suggest')
        .set('Authorization', member).send({ message: 'Muon di cong vien' }).expect(200);
      let receipt: { confirmation: object; response: object };
      let uncommittedDraft: object;
      try {
        const draft = await suggest();
        expect(draft.body.readyToConfirm).toBe(true);
        const confirmation = draft.body.confirmation as object;
        const saved = await save(confirmation).expect(200);
        receipt = { confirmation, response: saved.body };
        const pendingDraft = await suggest();
        expect(pendingDraft.body.readyToConfirm).toBe(true);
        uncommittedDraft = pendingDraft.body.confirmation;
      } finally {
        requestBudget.mockRestore();
        sessionBudget.mockRestore();
      }
      await close({ expectedRound: 1, optionId: first.id }).expect(200);
      for (const [user, latitude] of [[actorId, 10.7], [memberId, 10.704]] as const) {
        await redis.set(`meetup-location:${id}:${user}`, JSON.stringify({
          latitude, longitude: 106.7, accuracy: 10, recordedAt: new Date().toISOString(),
        }), 300);
      }

      const initialKey = randomUUID();
      const firstRun = await start(initialKey).expect(200);
      const firstRunPath = path + '/recommendation-runs/' + firstRun.body.id;
      const [{ id: firstPlace }] = await db.query('SELECT id FROM recommendation_places WHERE run_id = $1 ORDER BY rank LIMIT 1', [firstRun.body.id]);
      await request(app.getHttpServer()).put(firstRunPath + '/vote').set('Authorization', member)
        .send({ recommendationPlaceId: firstPlace }).expect(200);
      const providerCalls = [placeRequestBodies.length, routeRequestCount];
      const oldRevision = (await detail()).body.scheduleRevision;
      await db.query("UPDATE meetup_sessions SET invitation_deadline_at = NOW() - interval '1 minute' WHERE id = $1", [id]);
      const switched = await change(time(200), oldRevision).expect(200);
      await change(time(220), oldRevision).expect(409).expect(({ body }) => expect(body.code).toBe('MEETUP_SCHEDULE_REVISION_MISMATCH'));
      const returned = await change(firstTime, switched.body.scheduleRevision).expect(200);
      expect(returned.body.scheduleRevision).toBe(oldRevision + 2);
      await change(firstTime, switched.body.scheduleRevision).expect(200)
        .expect(({ body }) => expect(body.scheduleRevision).toBe(oldRevision + 2));
      expect([placeRequestBodies.length, routeRequestCount]).toEqual(providerCalls);
      expect(await db.query('SELECT id FROM recommendation_runs WHERE meetup_id = $1', [id])).toHaveLength(1);
      await start(initialKey).expect(200)
        .expect(({ body }) => expect(body).toMatchObject({ id: firstRun.body.id, contextStatus: 'STALE_CONTEXT' }));
      await request(app.getHttpServer()).put(firstRunPath + '/vote').set('Authorization', member)
        .send({ recommendationPlaceId: firstPlace }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('RECOMMENDATION_STALE_CONTEXT'));
      await request(app.getHttpServer()).post(firstRunPath + '/finalize').set('Authorization', host)
        .send({ recommendationPlaceId: firstPlace }).expect(409);

      const refreshKey = randomUUID();
      const refreshing = { ...scope(returned.body), refresh: true };
      await db.query("UPDATE meetup_sessions SET vote_deadline_at = NOW() - interval '1 minute' WHERE id = $1", [id]);
      await start(randomUUID(), refreshing).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MEETUP_VOTING_CLOSED'));
      await change(firstTime, returned.body.scheduleRevision, { voteDeadlineAt: null }).expect(200)
        .expect(({ body }) => expect(body.scheduleRevision).toBe(returned.body.scheduleRevision));
      const [refresh, repeat] = await Promise.all([start(refreshKey, refreshing), start(refreshKey, refreshing)]);
      expect(refresh.status).toBe(200);
      expect(repeat.status).toBe(200);
      expect(repeat.body.id).toBe(refresh.body.id);
      expect(refresh.body).toMatchObject({ collectionCycleSnapshot: 1, scheduleRevisionSnapshot: returned.body.scheduleRevision });
      expect(await db.query('SELECT run_id FROM votes WHERE meetup_id = $1', [id]))
        .toEqual([{ run_id: firstRun.body.id }]);
      const continued = await request(app.getHttpServer()).get(path + '/preferences').set('Authorization', member).expect(200);
      expect(continued.body).toMatchObject({ budgetVnd: 25_000, maxTravelSeconds: 1200, travelMode: 'DRIVE' });

      const newKey = randomUUID();
      const newInput = { expectedScheduleRevision: returned.body.scheduleRevision,
        options: [time(240), time(260)], preferenceDeadlineAt: time(25) };
      const restart = (key: string, payload = newInput, auth = host) => request(app.getHttpServer())
        .post(path + '/start-new').set('Idempotency-Key', key).set('Authorization', auth).send(payload);
      const beforeRestart = [placeRequestBodies.length, routeRequestCount];
      await restart(newKey, newInput, member).expect(403);
      const [opened, duplicate] = await Promise.all([restart(newKey), restart(newKey)]);
      expect(opened.status).toBe(200);
      expect(duplicate.body).toEqual(opened.body);
      await restart(newKey, { ...newInput, options: [time(300), time(320)] }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('IDEMPOTENCY_KEY_REUSED'));
      await restart(randomUUID()).expect(409);
      expect([placeRequestBodies.length, routeRequestCount]).toEqual(beforeRestart);
      const pending = await detail();
      expect(pending.body).toMatchObject({ scheduledAt: null, scheduleStatus: 'PENDING', activeRecommendationRunId: null, collectionCycle: 2 });
      expect(pending.body.timePoll.id).toBe(opened.body.timePollId);
      const [newOption] = pending.body.timePoll.options;
      await voteTime({ optionIds: [] }).expect(409);
      await voteTime({ expectedCollectionCycle: 2, optionIds: [first.id] }).expect(400);
      await voteTime({ expectedCollectionCycle: 2, optionIds: [newOption.id] }).expect(200);
      await save({ preferences: [], budgetVnd: 1 }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MEETUP_COLLECTION_CYCLE_MISMATCH'));
      await save(receipt.confirmation).expect(200, receipt.response);
      await save(uncommittedDraft).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MEETUP_COLLECTION_CYCLE_MISMATCH'));
      const reset = await request(app.getHttpServer()).get(path + '/preferences').set('Authorization', member).expect(200);
      expect(reset.body.hasExplicitMeetupPreference).toBe(false);
      expect(reset.body.budgetVnd).toBeNull();
      expect(reset.body).not.toHaveProperty('maxTravelSeconds');
      expect(reset.body).not.toHaveProperty('travelMode');
      expect(await db.query("SELECT input->>'budgetVnd' AS budget FROM meetup_preference_history h JOIN meetup_participants p ON p.id = h.participant_id WHERE h.meetup_id = $1 AND p.user_id = $2", [id, memberId])).toEqual([{ budget: '25000' }]);
      expect(await db.query('SELECT id FROM meetup_time_polls WHERE meetup_id = $1 ORDER BY collection_cycle', [id]))
        .toEqual([{ id: created.body.timePoll.id }, { id: opened.body.timePollId }]);
      await start(randomUUID(), scope(pending.body)).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MEETUP_SCHEDULE_REQUIRED'));
      const preferenceScope = { expectedCollectionCycle: 2, expectedPreferenceRound: pending.body.preferenceRound };
      await save({ preferences: [], budgetVnd: 5000, ...preferenceScope }).expect(200);
      await close({ expectedRound: pending.body.preferenceRound, expectedCollectionCycle: 2, optionId: newOption.id }).expect(200);
      const ready = await detail();
      googleMode = 'failure';
      const failedKey = randomUUID();
      await start(failedKey, scope(ready.body)).expect(503);
      googleMode = 'success';
      const afterFailure = await detail();
      expect(afterFailure.body).toMatchObject({
        scheduledAt: newOption.scheduledAt, preferenceClosedAt: ready.body.preferenceClosedAt,
        activeRecommendationRunId: null, preferenceCollectionStatus: 'COLLECTING',
      });
      await start(failedKey, scope(ready.body)).expect(200)
        .expect(({ body }) => expect(body.status).toBe('FAILED'));
      beforeRouteResponse = async () => {
        beforeRouteResponse = undefined;
        await restart(randomUUID(), { ...newInput, expectedScheduleRevision: ready.body.scheduleRevision }).expect(409)
          .expect(({ body }) => expect(body.code).toBe('RECOMMENDATION_RUN_IN_PROGRESS'));
      };
      const finalRun = await start(randomUUID(), scope(ready.body)).expect(200);
      expect(finalRun.body).toMatchObject({ scheduledAtSnapshot: newOption.scheduledAt,
        collectionCycleSnapshot: 2, scheduleRevisionSnapshot: ready.body.scheduleRevision });
      expect((await detail()).body.activeRecommendationRunId).toBe(finalRun.body.id);
      await restart(newKey).expect(200, opened.body);
      const [{ id: finalPlace }] = await db.query('SELECT id FROM recommendation_places WHERE run_id = $1 ORDER BY rank LIMIT 1', [finalRun.body.id]);
      const [moved, selected] = await Promise.all([
        change(time(300), ready.body.scheduleRevision),
        request(app.getHttpServer()).post(path + '/recommendation-runs/' + finalRun.body.id + '/finalize')
          .set('Authorization', host).send({ recommendationPlaceId: finalPlace }),
      ]);
      expect([moved.status, selected.status].sort()).toEqual([200, 409]);
      if (selected.status === 409) expect(selected.body.code).toBe('RECOMMENDATION_STALE_CONTEXT');
      else expect(moved.body.code).toBe('MEETUP_NOT_EDITABLE');
    } finally {
      beforeRouteResponse = undefined;
      googleMode = 'success';
      createFlag.restore();
      restartFlag.restore();
      eligibility.mockRestore();
      if (id) {
        await redis.del(`meetup-location:${id}:${actorId}`);
        await redis.del(`meetup-location:${id}:${memberId}`);
        await db.query(`UPDATE meetup_sessions SET status = 'choosing', preference_collection_status = 'COLLECTING',
          active_recommendation_run_id = NULL, chosen_run_id = NULL, chosen_recommendation_place_id = NULL,
          chosen_at = NULL, chosen_by_id = NULL WHERE id = $1`, [id]);
        await db.query('DELETE FROM votes WHERE meetup_id = $1', [id]);
        await db.query('DELETE FROM recommendation_runs WHERE meetup_id = $1', [id]);
        await db.query("DELETE FROM outbox_events WHERE payload->>'meetupId' = $1", [id]);
        await db.query('DELETE FROM chat_conversation_members WHERE conversation_id IN (SELECT id FROM chat_conversations WHERE meetup_id = $1)', [id]);
        await db.query('DELETE FROM chat_conversations WHERE meetup_id = $1', [id]);
        await db.query('DELETE FROM meetup_sessions WHERE id = $1', [id]);
      }
    }
  });

  it('finalizes a new poll normally on a previously fixed-time meetup', async () => {
    const host = 'Bearer ' + await token();
    const eligibility = jest.spyOn(app.get<InviteeEligibilityPort>(INVITEE_ELIGIBILITY), 'eligibleIds').mockResolvedValue([memberId]);
    const starting = app.get(StartNewMeetupCollectionUseCase) as unknown as { enabled: boolean };
    const restartFlag = jest.replaceProperty(starting, 'enabled', true);
    const time = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    let id: string | undefined;
    try {
      const created = await request(app.getHttpServer()).post('/api/v1/meetups').set('Authorization', host)
        .send({ title: 'Fixed time then poll', inviteeIds: [memberId], placeType: 'cafe', searchRadiusM: 1500,
          scheduledAt: time(90), invitationDeadlineAt: time(30) }).expect(201);
      id = created.body.id;
      const path = '/api/v1/meetups/' + id;
      const start = () => request(app.getHttpServer()).post(path + '/start-new')
        .set('Authorization', host).set('Idempotency-Key', randomUUID());
      const deadline = time(10);
      const option = time(130);
      await start().send({ options: [option, option.replace('Z', '+00:00')], preferenceDeadlineAt: deadline,
        expectedScheduleRevision: created.body.scheduleRevision }).expect(400);
      const started = await start().send({ options: [time(120), option], preferenceDeadlineAt: deadline,
        expectedScheduleRevision: created.body.scheduleRevision }).expect(200);
      const pending = await request(app.getHttpServer()).get(path).set('Authorization', host).expect(200);
      const picked = pending.body.timePoll.options[1];
      const finalize = (body: object) => request(app.getHttpServer()).post(path + '/time-poll/finalize')
        .set('Authorization', host).send(body);
      await finalize({ optionId: picked.id, expectedCollectionCycle: 2 }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('MEETUP_TIME_POLL_OPEN'));
      await db.query('UPDATE meetup_time_polls SET deadline_at = NOW() WHERE id = $1', [started.body.timePollId]);
      await db.query('UPDATE meetup_sessions SET preference_deadline_at = NOW() WHERE id = $1', [id]);
      await finalize({ optionId: picked.id }).expect(409);
      await finalize({ optionId: picked.id, expectedCollectionCycle: 2 }).expect(200)
        .expect(({ body }) => expect(body).toMatchObject({
          scheduledAt: option, collectionCycle: 2, preferenceDeadlinePassed: true,
          timePoll: { status: 'FINALIZED', chosenOptionId: picked.id },
        }));
      expect(await db.query('SELECT id FROM recommendation_runs WHERE meetup_id = $1', [id])).toEqual([]);
    } finally {
      restartFlag.restore();
      eligibility.mockRestore();
      if (id) {
        await db.query("DELETE FROM outbox_events WHERE payload->>'meetupId' = $1", [id]);
        await db.query('DELETE FROM chat_conversation_members WHERE conversation_id IN (SELECT id FROM chat_conversations WHERE meetup_id = $1)', [id]);
        await db.query('DELETE FROM chat_conversations WHERE meetup_id = $1', [id]);
        await db.query('DELETE FROM meetup_sessions WHERE id = $1', [id]);
      }
    }
  });

  it('keeps a late run stale and re-evaluates 18:00 opening hours at 21:00', async () => {
    googleMode = 'scheduleChange';
    const host = 'Bearer ' + await token();
    const path = '/api/v1/meetups/' + meetupId;
    const fetch = () => request(app.getHttpServer()).get(path).set('Authorization', host).expect(200);
    const start = (extra = {}) => request(app.getHttpServer()).post(path + '/recommendation-runs')
      .set('Authorization', host).set('Idempotency-Key', randomUUID()).send({ ...scheduledBody(), ...extra });
    const original = (await fetch()).body;
    const save = (scheduledAt: string, expectedScheduleRevision: number) => request(app.getHttpServer())
      .patch(path + '/schedule').set('Authorization', host).send({ scheduledAt, expectedScheduleRevision, voteDeadlineAt: null });
    const atSix = '2035-01-12T18:00:00+07:00';
    const atNine = '2035-01-12T21:00:00+07:00';
    const first = await save(atSix, original.scheduleRevision).expect(200);
    beforeRouteResponse = async () => {
      beforeRouteResponse = undefined;
      await save(atNine, first.body.scheduleRevision).expect(200);
    };
    try {
      const late = await start().expect(200);
      expect(late.body.contextStatus).toBe('STALE_CONTEXT');
      expect(late.body.results.map((place: { candidate: { providerPlaceId: string } }) => place.candidate.providerPlaceId))
        .toContain('closes-at-20');
      const fresh = (await fetch()).body;
      const next = await start({
        refresh: true, expectedScheduleRevision: fresh.scheduleRevision,
        expectedCollectionCycle: fresh.collectionCycle, expectedPreferenceRound: fresh.preferenceRound,
      }).expect(200);
      expect(next.body.contextStatus).toBe('CURRENT_CONTEXT');
      expect(next.body.scheduledAtSnapshot).toBe(new Date(atNine).toISOString());
      expect(next.body.results.map((place: { candidate: { providerPlaceId: string } }) => place.candidate.providerPlaceId))
        .toEqual(['closes-at-23']);
    } finally {
      beforeRouteResponse = undefined;
      googleMode = 'success';
      await db.query('UPDATE meetup_sessions SET scheduled_at = $2, vote_deadline_at = $3 WHERE id = $1',
        [meetupId, original.scheduledAt, original.voteDeadlineAt]);
    }
  });

  it('serves the active catalog and scores Pizza using the unified taxonomy', async () => {
    const base = `/api/v1/meetups/${meetupId}`;
    const actor = `Bearer ${await token()}`;
    const catalog = () => request(app.getHttpServer()).get('/api/v1/auth/activity-tags').expect(200);
    const save = () => request(app.getHttpServer()).put(`${base}/preferences`).set('Authorization', actor)
      .send({ preferences: [{ activityTagId: 36, level: 'high' }, { activityTagId: 46, level: 'normal' }] });
    try {
      const enabled = await catalog();
      expect(enabled.body).toHaveLength(29);
      await db.query('UPDATE activity_tags SET is_active = false WHERE id = 32');
      try {
        const inactive = await catalog();
        expect(inactive.body.some((tag: { id: number }) => [32, 46, 47].includes(tag.id))).toBe(false);
        await save().expect(400);
      } finally {
        await db.query('UPDATE activity_tags SET is_active = true WHERE id = 32');
      }
      expect(enabled.body.filter((tag: { id: number }) => tag.id >= 32 && tag.id <= 47)).toHaveLength(16);
      expect(enabled.body).toEqual(expect.arrayContaining([expect.objectContaining({ id: 36, parentActivityTagId: 1 })]));
      await save().expect(200);
      googleMode = 'e1Taxonomy';
      const res = await request(app.getHttpServer()).post(`${base}/recommendation-runs`).set('Authorization', actor)
        .set('Idempotency-Key', randomUUID()).send({
          categoryMode: 'group_preferences', topK: 5, filters: { openingFilter: 'ANY', radiusMeters: 1000 },
        }).expect(200);
      expect(res.body.providerMappingVersion).toBe('google-group-taxonomy-v4-unified');
      expect(res.body.results).toEqual(expect.arrayContaining([expect.objectContaining({
        candidate: expect.objectContaining({ providerPlaceId: 'pizza-1' }),
        viewerFeature: expect.objectContaining({ matchedTags: [expect.objectContaining({ tagCode: 'food_pizza', level: 'high' })] }),
      }), expect.objectContaining({
        candidate: expect.objectContaining({ providerPlaceId: 'tennis-1' }),
        viewerFeature: expect.objectContaining({ matchedTags: [expect.objectContaining({ tagCode: 'sports_tennis', level: 'normal' })] }),
      })]));
    } finally {
      googleMode = 'success';
      await db.query('DELETE FROM meetup_participant_preferences WHERE meetup_participant_id = $1', [actorParticipantId]);
    }
  });

  it('ignores price evidence without expiry and persists the penalty for fresh verified prices', async () => {
    const base = '/api/v1/meetups/' + meetupId;
    const actor = 'Bearer ' + await token();
    const member = 'Bearer ' + await token(memberId, memberSessionId);
    const obs = jest.spyOn(app.get(RecommendationObservabilityService), 'recordPipeline');
    const body = { topK: 1, filters: { categories: ['restaurant'], openingFilter: 'ANY', radiusMeters: 1000 } };
    const put = (auth: string, budgetVnd: number | null) => request(app.getHttpServer())
      .put(base + '/preferences').set('Authorization', auth)
      .send({ budgetVnd, preferences: [{ activityTagId: 1, level: 'high' }] }).expect(200);
    const start = (key: string, input: object = body) => request(app.getHttpServer())
      .post(base + '/recommendation-runs').set('Authorization', actor)
      .set('Idempotency-Key', key).send(input).expect(200);
    const reopen = (expectedRound: number) => request(app.getHttpServer())
      .post(base + '/preference-collection/reopen').set('Authorization', actor)
      .send({ expectedRound }).expect(200);
    const replay = (id: string) => request(app.getHttpServer())
      .post(base + '/recommendation-runs/' + id + '/replay').set('Authorization', actor).expect(200);
    const provider = app.get<GooglePlacesAdapter>(PLACE_SEARCH);
    const searchPage = provider.searchPage.bind(provider);
    let freshPrice = false;
    const prices = jest.spyOn(provider, 'searchPage').mockImplementation(async (...args) => {
      const page = await searchPage(...args);
      return {
        ...page,
        candidates: page.candidates.map((place) => place.priceRange ? {
          ...place,
          priceRange: {
            ...place.priceRange,
            source: 'verified-place-price',
            basis: 'PER_PERSON',
            ...(freshPrice && { expiresAt: new Date(Date.now() + 60_000) }),
          },
        } : place),
      };
    });
    googleMode = 'budgetShadow';
    try {
      await put(actor, null);
      await put(member, null);
      const baselineMaskIndex = placeFieldMasks.length;
      const baseline = await start(randomUUID());
      const [, baselineAccounting] = obs.mock.calls.at(-1)!;
      expect(placeFieldMasks.slice(baselineMaskIndex)).toHaveLength(2);
      expect(placeFieldMasks.slice(baselineMaskIndex).every((mask) => !mask.includes('places.priceRange'))).toBe(true);
      expect(baseline.body.results[0].candidate.providerPlaceId).toBe('expensive');
      await reopen(baseline.body.preferenceRound);
      await put(actor, 0);
      await put(member, 100000);
      const pricedMaskIndex = placeFieldMasks.length;
      const key = randomUUID();
      const evaluated = await start(key);
      const [metrics, accounting] = obs.mock.calls.at(-1)!;
      expect(placeFieldMasks.slice(pricedMaskIndex)).toHaveLength(2);
      expect(new Set(placeFieldMasks.slice(pricedMaskIndex)).size).toBe(1);
      expect(placeFieldMasks[pricedMaskIndex]).toContain('places.priceRange');
      expect(accounting.snapshot()).toMatchObject({
        logical: { places: 2, routes: 1 }, attempts: { places: 2, routes: 1 }, routeElements: 6,
      });
      expect(accounting.snapshot().attempts).toEqual(baselineAccounting.snapshot().attempts);
      expect(accounting.snapshot().routeElements).toBe(baselineAccounting.snapshot().routeElements);
      expect(accounting.snapshot().profiles).toHaveProperty('places-text-basic-mask-primary-type-price-range-amenities-groups');
      expect(metrics.budgetShadow).toMatchObject({
        validMembersWithBudget: 2, candidatesInScope: 3, candidatesWithUsableRange: 2,
        pairsInScope: 6, pairsEvaluable: 4, possiblyOver: 3, topKNew: 1,
        baseline: { withoutUsableRange: 0 }, shadow: { withoutUsableRange: 1 },
      });
      const withoutRunPlaceId = ({ recommendationPlaceId: _id, ...result }: { recommendationPlaceId: string }) => result;
      expect(evaluated.body.results.map(withoutRunPlaceId)).toEqual(baseline.body.results.map(withoutRunPlaceId));
      expect(JSON.stringify(evaluated.body)).not.toMatch(/budgetVnd|priceRange|budgetShadow|lowerNanos/);
      const snapshots = await db.query(
        'SELECT to_jsonb(c) AS candidate FROM recommendation_candidates c WHERE c.run_id = $1',
        [evaluated.body.id],
      );
      expect(snapshots).toHaveLength(3);
      expect(JSON.stringify(snapshots)).not.toMatch(/price_?range|budget_?shadow|lower_?nanos/i);
      const own = await request(app.getHttpServer()).get(base + '/preferences')
        .set('Authorization', actor).expect(200);
      expect(own.body.budgetVnd).toBe(0);
      const summary = await request(app.getHttpServer()).get(base + '/preferences/summary')
        .set('Authorization', actor).expect(200);
      expect(summary.body.participants).toEqual(expect.arrayContaining([
        expect.objectContaining({ participantId: actorParticipantId, budgetVnd: 0 }),
      ]));
      expect(summary.body.participants.find((row: { participantId: string }) =>
        row.participantId === memberParticipantId)).not.toHaveProperty('budgetVnd');
      const calls = [placeFieldMasks.length, routeRequestCount];
      expect((await start(key)).body).toEqual(evaluated.body);
      await replay(evaluated.body.id);
      expect([placeFieldMasks.length, routeRequestCount]).toEqual(calls);
      await reopen(evaluated.body.preferenceRound);
      await put(actor, null);
      await replay(evaluated.body.id);
      expect([placeFieldMasks.length, routeRequestCount]).toEqual(calls);
      const group = await start(randomUUID(), { categoryMode: 'group_preferences', topK: 1, filters: { openingFilter: 'ANY', radiusMeters: 1000 } });
      expect(group.body.results.map(withoutRunPlaceId)).toEqual(baseline.body.results.map(withoutRunPlaceId));
      // Group mode gives remaining logical calls to food variants before more pages.
      expect(obs.mock.calls.at(-1)?.[0].budgetShadow).toMatchObject({ validMembersWithBudget: 1, pairsEvaluable: 1 });

      await reopen(group.body.preferenceRound);
      await put(actor, 0);
      freshPrice = true;
      const applied = await start(randomUUID());
      const [{ adjusted }] = await db.query(
        `SELECT count(*)::int AS adjusted FROM recommendation_member_features f
         JOIN recommendation_candidates c ON c.id = f.candidate_id
         WHERE f.run_id = $1 AND c.provider_place_id = 'expensive'
           AND f.ranking_utility < f.member_utility`, [applied.body.id],
      );
      expect(adjusted).toBe(2);
      await replay(applied.body.id);
      if (process.env.RECOMMENDATION_E1_REPORT === '1') {
        process.stdout.write('E2_BUDGET_FIXTURE ' + JSON.stringify({
          counts: metrics.counts, shadow: metrics.budgetShadow,
          attempts: accounting.snapshot().attempts,
          logical: accounting.snapshot().logical, routeElements: accounting.snapshot().routeElements,
        }) + '\n');
      }
    } finally {
      obs.mockRestore();
      prices.mockRestore();
      googleMode = 'success';
      await db.query('UPDATE meetup_participants SET budget_vnd = NULL WHERE id IN ($1, $2)', [actorParticipantId, memberParticipantId]);
      await db.query('DELETE FROM meetup_participant_preferences WHERE meetup_participant_id IN ($1, $2)', [actorParticipantId, memberParticipantId]);
    }
  });

  it('evaluates mixed venue prices without treating unknown units as per-person or exposing prices', async () => {
    const base = '/api/v1/meetups/' + meetupId;
    const actor = 'Bearer ' + await token();
    const member = 'Bearer ' + await token(memberId, memberSessionId);
    const telemetry = jest.spyOn(app.get(RecommendationObservabilityService), 'recordPipeline');
    const provider = app.get<GooglePlacesAdapter>(PLACE_SEARCH);
    const searchPage = provider.searchPage.bind(provider);
    const prices = jest.spyOn(provider, 'searchPage').mockImplementation(async (...args) => {
      const page = await searchPage(...args);
      return {
        ...page,
        candidates: page.candidates.map((place) => {
          // Synthetic independent ticket/hourly evidence. The real Google payload has no unit.
          if (!place.priceRange || !['movie_theater', 'sports_complex'].includes(place.providerPlaceId)) return place;
          return {
            ...place,
            priceRange: {
              ...place.priceRange,
              source: 'verified-place-price',
              basis: place.providerPlaceId === 'movie_theater' ? 'PER_PERSON' : 'PER_HOUR',
            },
          };
        }),
      };
    });
    const save = (auth: string, preferences: Array<{ activityTagId: number; level: string }>, budgetVnd?: number | null) =>
      request(app.getHttpServer()).put(base + '/preferences').set('Authorization', auth)
        .send({ preferences, budgetVnd }).expect(200);
    const start = (key: string, payload: object) => request(app.getHttpServer()).post(base + '/recommendation-runs')
      .set('Authorization', actor).set('Idempotency-Key', key).send(payload).expect(200);
    const tags = [3, 27, 32].map((activityTagId) => ({ activityTagId, level: 'high' }));
    googleMode = 'budgetMixed';
    try {
      // The culture catalog remains inactive outside this fixture.
      await db.query('UPDATE activity_tags SET is_active = true WHERE id = 27');
      await save(actor, tags, 0);
      await save(member, tags, 100000);
      const legacy = { topK: 3, filters: { categories: ['restaurant', 'movie_theater', 'park'], openingFilter: 'ANY', radiusMeters: 1000 } };
      const atLegacyStart = placeFieldMasks.length;
      const key = randomUUID();
      const run = await start(key, legacy);
      expect(placeFieldMasks.slice(atLegacyStart)).toHaveLength(3);
      expect(placeFieldMasks.slice(atLegacyStart).every((mask) => mask.includes('places.priceRange'))).toBe(true);
      expect(telemetry.mock.calls.at(-1)?.[0].budgetShadow).toMatchObject({
        candidatesInScope: 3, candidatesWithRange: 2, candidatesWithUsableRange: 1,
        pairsInScope: 6, pairsEvaluable: 2, possiblyOver: 1,
        candidateUnknownReasons: { UNKNOWN_UNIT: 1, MISSING_RANGE: 1 },
      });
      const [park] = await db.query(
        "SELECT id FROM recommendation_places WHERE run_id = $1 AND canonical_candidate_key = 'google-places:park'",
        [run.body.id],
      );
      const calls = [placeFieldMasks.length, routeRequestCount];
      expect((await start(key, legacy)).body.results).toEqual(run.body.results);
      const baselineDist = process.env.E2_REHEARSAL_BASELINE_DIST;
      const rollback = [];
      if (baselineDist) {
        const baselineRequire = createRequire(join(baselineDist, 'rollback-rehearsal.cjs'));
        const recUseCases = 'bounded-contexts/recommendations/application/use-cases/';
        const get = baselineRequire('./' + recUseCases + 'get-recommendation-run.use-case.js').GetRecommendationRunUseCase;
        const replay = baselineRequire('./' + recUseCases + 'replay-recommendation-run.use-case.js').ReplayRecommendationRunUseCase;
        const vote = baselineRequire('./bounded-contexts/meetups/application/use-cases/cast-meetup-vote.use-case.js').CastMeetupVoteUseCase;
        const ranker = baselineRequire('./bounded-contexts/recommendations/application/services/group-ranker.service.js').GroupRankerService;
        rollback.push(
          jest.spyOn(app.get(GetRecommendationRunUseCase), 'execute').mockImplementation(get.prototype.execute),
          jest.spyOn(app.get(ReplayRecommendationRunUseCase), 'execute').mockImplementation(replay.prototype.execute),
          jest.spyOn(app.get(CastMeetupVoteUseCase), 'execute').mockImplementation(vote.prototype.execute),
          jest.spyOn(app.get(GroupRankerService), 'rank').mockImplementation(ranker.prototype.rank),
        );
      }
      try {
        await request(app.getHttpServer()).put(base + '/recommendation-runs/' + run.body.id + '/vote')
          .set('Authorization', actor).send({ recommendationPlaceId: park.id }).expect(200);
        await request(app.getHttpServer()).post(base + '/recommendation-runs/' + run.body.id + '/replay')
          .set('Authorization', actor).expect(200).expect(({ body }) => expect(body.replayConsistent).toBe(true));
        const detail = await request(app.getHttpServer()).get(base + '/recommendation-runs/' + run.body.id)
          .set('Authorization', actor).expect(200);
        expect(detail.body.results).toEqual(run.body.results.map((result: { recommendationPlaceId: string }) =>
          result.recommendationPlaceId === park.id ? { ...result, voteCount: 1 } : result,
        ));
        expect(JSON.stringify(detail.body)).not.toMatch(/budgetVnd|priceRange|budgetShadow|lowerNanos/);
        expect([placeFieldMasks.length, routeRequestCount]).toEqual(calls);
        if (baselineDist) process.stdout.write('E2_ROLLBACK_REHEARSAL get, vote, rank and replay passed\n');
      } finally {
        rollback.forEach((replacement) => replacement.mockRestore());
      }
      await request(app.getHttpServer()).post(base + '/preference-collection/reopen')
        .set('Authorization', actor).send({ expectedRound: run.body.preferenceRound }).expect(200);
      const omitted = await save(actor, tags);
      expect(omitted.body.budgetVnd).toBe(0);
      const atGroupStart = placeRequestBodies.length;
      const group = await start(randomUUID(), { categoryMode: 'group_preferences', topK: 3, filters: { openingFilter: 'ANY', radiusMeters: 1000 } });
      expect(placeRequestBodies.slice(atGroupStart).map((body) => body.includedType)).toEqual(
        expect.arrayContaining(['movie_theater', 'museum', 'sports_complex']),
      );
      expect(placeFieldMasks.slice(atGroupStart).every((mask) => mask.includes('places.priceRange'))).toBe(true);
      const [measurement, accounting] = telemetry.mock.calls.at(-1)!;
      expect(measurement.budgetShadow).toMatchObject({
        validMembersWithBudget: 2, candidatesInScope: 3, candidatesWithRange: 3,
        candidatesWithUsableRange: 1, pairsInScope: 6, pairsEvaluable: 2, possiblyOver: 1,
        candidateUnknownReasons: { UNKNOWN_UNIT: 1, NON_PERSON_UNIT: 1 },
      });
      if (process.env.RECOMMENDATION_E1_REPORT === '1') {
        process.stdout.write('E2_ALL_VENUES_FIXTURE ' + JSON.stringify({
          shadow: measurement.budgetShadow, attempts: accounting.snapshot().attempts,
          logical: accounting.snapshot().logical, routeElements: accounting.snapshot().routeElements,
        }) + '\n');
      }
      expect(JSON.stringify(group.body)).not.toMatch(/priceRange|lowerNanos/);
    } finally {
      telemetry.mockRestore();
      prices.mockRestore();
      googleMode = 'success';
      await db.query('UPDATE activity_tags SET is_active = false WHERE id = 27');
      await db.query('UPDATE meetup_participants SET budget_vnd = NULL WHERE id IN ($1, $2)', [actorParticipantId, memberParticipantId]);
      await db.query('DELETE FROM meetup_participant_preferences WHERE meetup_participant_id IN ($1, $2)', [actorParticipantId, memberParticipantId]);
    }
  });

  function useSearchPolicyFixture() {
    const useCase = app.get(CreateRecommendationRunUseCase) as unknown as {
      searchPolicy: RecommendationSearchPolicy;
      providerPolicy?: ProviderBudgetPolicy;
    };
    return {
      policy: jest.replaceProperty(useCase, 'searchPolicy', 'medoid-fixed'),
      budget: jest.replaceProperty(useCase, 'providerPolicy', {
        placesAttempts: 8, routesAttempts: 12, routeElements: 300, concurrency: 1, deadlineMs: 30000,
      }),
    };
  }

  async function setRadiusFixtureLocations(longitudes: number[]) {
    const users = [actorId, memberId, outsiderId];
    const recordedAt = new Date().toISOString();
    for (const [index, longitude] of longitudes.entries()) {
      await redis.set('meetup-location:' + meetupId + ':' + users[index], JSON.stringify({
        latitude: 10.7, longitude, accuracy: 10, recordedAt,
      }), 300);
    }
  }

  it('benchmarks three search policies with the same cap and votes and replays a one-place expanded run', async () => {
    const base = '/api/v1/meetups/' + meetupId;
    const actor = 'Bearer ' + await token();
    const settings = useSearchPolicyFixture();
    const telemetry = jest.spyOn(app.get(RecommendationObservabilityService), 'recordPipeline');
    const thirdParticipant = randomUUID();
    const removeOutlier = async () => {
      await db.query(
        'DELETE FROM recommendation_runs WHERE meetup_id = $1 AND id IN (SELECT run_id FROM recommendation_member_features WHERE participant_id = $2)',
        [meetupId, thirdParticipant],
      );
      await db.query('DELETE FROM meetup_participants WHERE id = $1', [thirdParticipant]);
      await redis.del('meetup-location:' + meetupId + ':' + outsiderId);
    };
    const start = (payload: object, key = randomUUID()) => request(app.getHttpServer())
      .post(base + '/recommendation-runs').set('Authorization', actor).set('Idempotency-Key', key).send(payload);
    const report = [];
    const baseDist = process.env.E3_REHEARSAL_BASELINE_DIST;
    const replaced = [];
    googleMode = 'adaptiveSearch';
    try {
      for (const scenario of [
        { name: 'near', longitudes: [106.7, 106.708], categories: ['cafe'], reference: ['near-cafe'] },
        { name: 'outlier', longitudes: [106.7, 106.704, 106.76], categories: ['cafe'], reference: ['central-cafe'] },
        { name: 'split', longitudes: [106.7, 106.76], categories: ['cafe', 'restaurant'], reference: ['west-cafe', 'buffered-cafe'] },
      ] as const) {
        radiusFixture = scenario.name;
        if (scenario.name === 'outlier') {
          await db.query("INSERT INTO meetup_participants (id, meetup_id, user_id, status, invited_by_id, responded_at, joined_at) VALUES ($1,$2,$3,'accepted',$4,NOW(),NOW())",
            [thirdParticipant, meetupId, outsiderId, actorId]);
          await db.query("INSERT INTO privacy_settings (id,user_id,sharing_mode,is_location_sharing_enabled,use_approximate_location,nearby_feature_enabled,selected_friend_ids,updated_at) VALUES ($1,$2,'meetup_only',true,false,false,'{}', NOW() - interval '1 minute')",
            [randomUUID(), outsiderId]);
        } else {
          await removeOutlier();
        }
        await setRadiusFixtureLocations([...scenario.longitudes]);
        const payload = { topK: 3, filters: { categories: scenario.categories, radiusMeters: 2000, openingFilter: 'ANY' } };
        for (const policy of ['medoid-fixed', 'average-fixed', 'average-adaptive'] as const) {
          settings.policy.replaceValue(policy);
          const key = randomUUID();
          const began = performance.now();
          const response = await start(payload, key);
          const latencyMs = Math.round(performance.now() - began);
          const [measurement, accounting] = telemetry.mock.calls.at(-1)!;
          const costs = accounting.snapshot();
          const completed = response.status === 200;
          if (!completed) expect(response.body.code).toBe('NO_ELIGIBLE_CANDIDATES');
          const top = completed ? response.body.results : [];
          const [runRow] = await db.query('SELECT id FROM recommendation_runs WHERE meetup_id = $1 AND request_id = $2', [meetupId, key]);
          const eligible = await db.query("SELECT provider_place_id FROM recommendation_candidates WHERE run_id = $1 AND filter_status = 'ELIGIBLE'", [runRow.id]) as Array<{provider_place_id: string}>;
          report.push({ scenario: scenario.name, policy, status: response.status, latencyMs,
            counts: measurement.counts, groupCoverage: measurement.groupPlan?.coveredGroups,
            plannedGroups: measurement.groupPlan?.plannedGroups, search: measurement.searchRadius,
            top: top.map((row: { candidate: { providerPlaceId: string }; avgEtaSeconds: number; maxEtaSeconds: number }) => ({
              place: row.candidate.providerPlaceId, avgEta: row.avgEtaSeconds, maxEta: row.maxEtaSeconds,
            })),
            leastMisery: completed ? (await db.query('SELECT candidate_least_misery_utility FROM recommendation_places WHERE run_id = $1 AND rank = 1', [runRow.id]))[0]?.candidate_least_misery_utility : null,
            referenceHits: eligible.filter((item) => (scenario.reference as readonly string[]).includes(item.provider_place_id)).length,
            referenceSize: scenario.reference.length,
            logical: costs.logical, attempts: costs.attempts, routeElements: costs.routeElements,
          });
          expect(costs.logical.places).toBeLessThanOrEqual(4);
          if (scenario.name === 'split' && policy === 'average-adaptive') {
            expect(response.body).toMatchObject({
              effectiveK: 1, warnings: expect.arrayContaining(['RESULT_COUNT_BELOW_REQUESTED_K']),
              searchRadius: { searchPolicyVersion: 'average-radius-v1', initialSearchRadiusMeters: 2000, effectiveSearchRadiusMeters: 3000, radiusExpansionCount: 1 },
            });
            expect(top[0].candidate.providerPlaceId).toBe('buffered-cafe');
            expect(costs.logical.places).toBe(2);
            expect(costs.routeElements).toBe(2);
            expect(response.body).not.toHaveProperty('searchCenter');
            const calls = [placeRequestBodies.length, routeRequestCount];
            expect((await start(payload, key).expect(200)).body.searchRadius).toEqual(response.body.searchRadius);
            settings.policy.replaceValue('medoid-fixed');
            if (baseDist) {
              const baseline = createRequire(join(baseDist, 'rollback-rehearsal.cjs'));
              const rec = './bounded-contexts/recommendations/application/';
              const get = baseline(rec + 'use-cases/get-recommendation-run.use-case.js').GetRecommendationRunUseCase;
              const replay = baseline(rec + 'use-cases/replay-recommendation-run.use-case.js').ReplayRecommendationRunUseCase;
              const ranker = baseline(rec + 'services/group-ranker.service.js').GroupRankerService;
              const vote = baseline('./bounded-contexts/meetups/application/use-cases/cast-meetup-vote.use-case.js').CastMeetupVoteUseCase;
              const finalize = baseline('./bounded-contexts/meetups/application/use-cases/finalize-meetup.use-case.js').FinalizeMeetupUseCase;
              replaced.push(
                jest.spyOn(app.get(GetRecommendationRunUseCase), 'execute').mockImplementation(get.prototype.execute),
                jest.spyOn(app.get(ReplayRecommendationRunUseCase), 'execute').mockImplementation(replay.prototype.execute),
                jest.spyOn(app.get(GroupRankerService), 'rank').mockImplementation(ranker.prototype.rank),
                jest.spyOn(app.get(CastMeetupVoteUseCase), 'execute').mockImplementation(vote.prototype.execute),
                jest.spyOn(app.get(FinalizeMeetupUseCase), 'execute').mockImplementation(finalize.prototype.execute),
              );
            }
            const path = base + '/recommendation-runs/' + runRow.id;
            const got = await request(app.getHttpServer()).get(path).set('Authorization', actor).expect(200);
            expect(got.body.results).toEqual(top);
            if (!baseDist) expect(got.body.searchRadius).toEqual(response.body.searchRadius);
            await request(app.getHttpServer()).post(path + '/replay').set('Authorization', actor)
              .expect(200).expect(({ body: replay }) => expect(replay.replayConsistent).toBe(true));
            const [place] = await db.query('SELECT id FROM recommendation_places WHERE run_id = $1', [runRow.id]);
            await request(app.getHttpServer()).put(path + '/vote').set('Authorization', actor)
              .send({ recommendationPlaceId: place.id }).expect(200);
            await request(app.getHttpServer()).get(base).set('Authorization', actor)
              .expect(200).expect(({ body: meetup }) => expect(meetup.status).not.toBe('selected'));
            await request(app.getHttpServer()).post(path + '/finalize').set('Authorization', actor)
              .send({ recommendationPlaceId: place.id }).expect(200);
            expect([placeRequestBodies.length, routeRequestCount]).toEqual(calls);
            if (baseDist) process.stdout.write('E3_ROLLBACK_REHEARSAL get/rank/replay/vote/finalize passed\n');
          } else if (completed) {
            await request(app.getHttpServer()).post(base + '/preference-collection/reopen').set('Authorization', actor)
              .send({ expectedRound: response.body.preferenceRound }).expect(200);
          }
        }
      }
      if (process.env.E3_FIXTURE_REPORT === '1')
        process.stdout.write('E3_SEARCH_BENCHMARK ' + JSON.stringify(report) + '\n');
    } finally {
      replaced.forEach((replacement) => replacement.mockRestore());
      settings.policy.restore();
      settings.budget.restore();
      telemetry.mockRestore();
      googleMode = 'success';
      await removeOutlier();
      await db.query('DELETE FROM privacy_settings WHERE user_id = $1', [outsiderId]);
      await db.query("UPDATE meetup_sessions SET status = 'inviting', chosen_recommendation_place_id = NULL, chosen_run_id = NULL, chosen_by_id = NULL, chosen_at = NULL WHERE id = $1", [meetupId]);
    }
  }, 60_000);

  it.each(['twoSteps', 'noRoute', 'allNoRoute', 'routesCap', 'missingRoute', 'rateLimited', 'deadline'] as const)(
    'shares the page cap across radius recovery and distinguishes provider failures (%s)',
    async (scenario) => {
      const settings = useSearchPolicyFixture();
      settings.policy.replaceValue('average-adaptive');
      const fixtureCaps = { placesAttempts: 8, routesAttempts: 12, routeElements: 300, concurrency: 1, deadlineMs: 30_000 };
      if (scenario === 'routesCap') settings.budget.replaceValue({ ...fixtureCaps, routeElements: 2 });
      if (scenario === 'deadline') settings.budget.replaceValue({ ...fixtureCaps, deadlineMs: 100 });
      const telemetry = jest.spyOn(app.get(RecommendationObservabilityService), 'recordPipeline');
      googleMode = 'adaptiveSearch';
      radiusFixture = scenario;
      try {
        await setRadiusFixtureLocations([106.7, 106.76]);
        const actor = 'Bearer ' + await token();
        const base = '/api/v1/meetups/' + meetupId;
        const startIndex = placeRequestBodies.length;
        const response = await request(app.getHttpServer()).post(base + '/recommendation-runs')
          .set('Authorization', actor).set('Idempotency-Key', randomUUID())
          .send(scenario === 'noRoute'
            ? { topK: 3, categoryMode: 'group_preferences', filters: { openingFilter: 'ANY', radiusMeters: 2000 } }
            : { topK: 3, filters: { categories: ['cafe', 'restaurant'], openingFilter: 'ANY', radiusMeters: 2000 } });
        const requests = placeRequestBodies.slice(startIndex) as Array<{ pageToken?: string; locationBias: { circle: { radius: number } } }>;
        const [measurement, accounting] = telemetry.mock.calls.at(-1)!;
        const radii = requests.map((item) => item.locationBias.circle.radius);
        if (scenario === 'twoSteps') {
          expect(response.status).toBe(200);
          expect(response.body.searchRadius).toMatchObject({ effectiveSearchRadiusMeters: 4000, radiusExpansionCount: 2 });
          expect(radii).toEqual([2000, 2000, 3000, 3000]);
          expect(requests.every((item) => !item.pageToken)).toBe(true);
          expect(accounting.snapshot().routeElements).toBe(2);
        } else if (scenario === 'noRoute') {
          expect(response.status).toBe(200);
          expect(response.body.searchRadius.effectiveSearchRadiusMeters).toBe(3000);
          expect(radii).toEqual([2000, 2000]);
          expect(accounting.snapshot().routeElements).toBe(4);
        } else if (scenario === 'allNoRoute') {
          expect(response.status).toBe(422);
          expect(response.body.code).toBe('NO_ROUTABLE_CANDIDATES');
          expect(radii).toEqual([2000, 2000, 3000, 3000]);
          expect(accounting.snapshot().routeElements).toBe(4);
        } else if (scenario === 'routesCap') {
          expect(response.status).toBe(503);
          expect(response.body.code).toBe('ROUTE_MATRIX_UNAVAILABLE');
          expect(radii).toEqual([2000, 2000]);
          expect(accounting.snapshot()).toMatchObject({ routeElements: 2, blocked: { element_limit: 1 } });
        } else if (scenario === 'deadline') {
          expect(response.status).toBe(503);
          expect(response.body.code).toBe('PLACE_SEARCH_UNAVAILABLE');
          expect(measurement.searchRadius?.levelsEvaluated).toBe(1);
          expect(accounting.snapshot()).toMatchObject({ attempts: { places: 1 }, outcomes: { timeout: 1 } });
        } else {
          expect(response.status).toBe(503);
          expect(response.body.code).toBe(scenario === 'missingRoute' ? 'ROUTE_MATRIX_UNAVAILABLE' : 'PLACE_SEARCH_UNAVAILABLE');
          expect(radii).toEqual([2000, 2000]);
          expect(measurement.searchRadius?.levelsEvaluated).toBe(1);
          const meetup = await request(app.getHttpServer()).get(base).set('Authorization', actor).expect(200);
          expect(meetup.body.preferenceCollectionStatus).toBe('COLLECTING');
        }
      } finally {
        settings.policy.restore();
        settings.budget.restore();
        telemetry.mockRestore();
        googleMode = 'success';
      }
    },
  );

  it('classifies legacy and group requests with the same taxonomy and replays historical versions', async () => {
    const base = `/api/v1/meetups/${meetupId}`;
    const actor = `Bearer ${await token()}`;
    const spy = jest.spyOn(app.get(RecommendationObservabilityService), 'recordPipeline');
    const legacy = { topK: 3, filters: { categories: ['park'], openingFilter: 'ANY', radiusMeters: 1000 } };
    const group = { categoryMode: 'group_preferences', topK: 3, filters: { openingFilter: 'ANY', radiusMeters: 1000 } };
    const create = (key: string, payload: object = legacy) => request(app.getHttpServer())
      .post(`${base}/recommendation-runs`).set('Authorization', actor).set('Idempotency-Key', key).send(payload);
    const replay = (id: string) => request(app.getHttpServer())
      .post(`${base}/recommendation-runs/${id}/replay`).set('Authorization', actor);
    try {
      await request(app.getHttpServer()).put(`${base}/preferences`).set('Authorization', actor)
        .send({ preferences: [{ activityTagId: 5, level: 'high' }, { activityTagId: 32, level: 'normal' }] }).expect(200);
      googleMode = 'parkLegacy';
      const key = randomUUID();
      const explicit = await create(key).expect(200);
      const [metrics, accounting] = spy.mock.calls.at(-1)!;
      expect(metrics.counts).toMatchObject({ raw: 4, unique: 4, eligible: 2, routable: 2 });
      expect(metrics.groupPlan).toMatchObject({ coveredGroups: 1, plannedGroups: 1, unknownTypeCandidates: 1 });
      expect(accounting.snapshot()).toMatchObject({ logical: { places: 1 }, attempts: { places: 1 }, routeElements: 4 });
      expect(explicit.body.results.map((item: { candidate: { providerPlaceId: string } }) => item.candidate.providerPlaceId))
        .toEqual(expect.arrayContaining(['park-1', 'garden-1']));
      if (process.env.RECOMMENDATION_E1_REPORT === '1') {
        // The v1 filter accepted all four places from the original park query.
        // With identical per-member ETA and source tag, v1 tie-breaks by place key.
        const historicalIds = ['park-1', 'garden-1', 'wrong-group', 'unknown-place'].sort();
        process.stdout.write(`E1_UNIFIED_LEGACY_REPORT ${JSON.stringify({
          v1Reference: { eligible: historicalIds.length, topK: historicalIds.slice(0, 3), logicalPlaces: 1, httpPlaces: 1, routeElements: historicalIds.length * 2 },
          unified: { counts: metrics.counts, topK: explicit.body.results.map((item: { candidate: { providerPlaceId: string } }) => item.candidate.providerPlaceId),
            logical: accounting.snapshot().logical, attempts: accounting.snapshot().attempts,
            routeElements: accounting.snapshot().routeElements },
        })}\n`);
      }
      const id = explicit.body.id as string;
      const calls = [placeRequestBodies.length, routeRequestCount];
      for (const version of ['google-place-category-map-v1', 'google-group-taxonomy-v1', 'google-group-taxonomy-v2-recognition', 'google-group-taxonomy-v2-variants', 'google-group-taxonomy-v3-diverse']) {
        const featureVersion = version === 'google-place-category-map-v1'
          ? 'recommendation-features-v1'
          : explicit.body.featureSchemaVersion;
        await db.query(
          'UPDATE recommendation_runs SET provider_mapping_version = $2, feature_schema_version = $3 WHERE id = $1',
          [id, version, featureVersion],
        );
        const retried = await create(key).expect(200);
        expect(retried.body.id).toBe(id);
        expect(retried.body.providerMappingVersion).toBe(version);
        expect(retried.body.results).toEqual(explicit.body.results);
        await replay(id).expect(200);
      }
      await create(key, { ...legacy, topK: 2 }).expect(409);
      expect([placeRequestBodies.length, routeRequestCount]).toEqual(calls);
      await request(app.getHttpServer()).post(`${base}/preference-collection/reopen`)
        .set('Authorization', actor).send({ expectedRound: explicit.body.preferenceRound }).expect(200);
      googleMode = 'parkGain';
      const inferred = await create(randomUUID(), group).expect(200);
      expect(inferred.body.providerMappingVersion).toBe(explicit.body.providerMappingVersion);
      expect(placeRequestBodies.slice(calls[0]).map(item => item.includedType)).toContain('sports_complex');
    } finally {
      spy.mockRestore();
      googleMode = 'success';
      await db.query('DELETE FROM meetup_participant_preferences WHERE meetup_participant_id = $1', [actorParticipantId]);
    }
  });

  it('BE-30 applies the request policy, preserves retries and filters before Routes', async () => {
    const base = '/api/v1/meetups/' + meetupId;
    const actor = 'Bearer ' + await token();
    const useCase = app.get(CreateRecommendationRunUseCase) as unknown as {
      weather: OpenMeteoWeatherAdapter | undefined;
    };
    const forecastHour = Date.parse('2030-01-01T20:00:00Z') / 1000;
    let missingSecondForecast = false;
    const weatherFetch = jest.fn(async (input: Parameters<typeof fetch>[0]) => {
      const url = new URL(String(input));
      const longitudes = url.searchParams.get('longitude')!.split(',').map(Number);
      const data = longitudes.map((longitude) => ({
        hourly: {
          time: [forecastHour],
          precipitation_probability: [longitude < 106.70205 ? 80 : 30],
          precipitation: [longitude < 106.70205 ? 1 : missingSecondForecast ? null : 5],
        },
      }));
      return new Response(JSON.stringify(data.length === 1 ? data[0] : data));
    });
    const provider = jest.replaceProperty(useCase, 'weather', new OpenMeteoWeatherAdapter(
      weatherFetch, () => Date.parse('2030-01-01T18:00:00Z'),
    ));
    const runIds = new Set<string>();
    const start = (
      weatherPolicy: WeatherPolicy | 'INVALID' | null | undefined,
      key = randomUUID(),
      categories = ['restaurant', 'park'],
      refresh?: {
        refresh: true;
        expectedScheduleRevision: number;
        expectedCollectionCycle: number;
        expectedPreferenceRound: number;
      },
    ) =>
      request(app.getHttpServer()).post(base + '/recommendation-runs')
        .set('Authorization', actor).set('Idempotency-Key', key)
        .send({ ...refresh, topK: 5, filters: { categories, openingFilter: 'ANY', radiusMeters: 1000, weatherPolicy } });
    const create = async (...args: Parameters<typeof start>) => {
      const response = await start(...args).expect(200);
      runIds.add(response.body.id);
      return response.body;
    };
    const reopen = (expectedRound: number) => request(app.getHttpServer())
      .post(base + '/preference-collection/reopen').set('Authorization', actor)
      .send({ expectedRound }).expect(200);
    const ids = (result: { results: Array<{ candidate: { providerPlaceId: string } }> }) =>
      result.results.map(({ candidate }) => candidate.providerPlaceId);
    googleMode = 'e4';
    e4Routes.length = 0;
    try {
      await start(null).expect(400);
      await start('INVALID').expect(400);
      const off = await create('OFF');
      expect(off).toMatchObject({ weatherPolicyRequested: 'OFF', weatherPolicyEffective: 'OFF' });
      expect(weatherFetch).not.toHaveBeenCalled();

      await reopen(off.preferenceRound);
      const warn = await create('WARN_ONLY');
      expect(warn).toMatchObject({ weatherPolicyRequested: 'WARN_ONLY', weatherPolicyEffective: 'WARN_ONLY' });
      expect(ids(warn)).toEqual(ids(off));
      expect(warn.results.filter((row: { weatherWarning?: { code: string } }) =>
        row.weatherWarning?.code === 'POSSIBLE_RAIN')).toHaveLength(1);
      expect(weatherFetch).toHaveBeenCalledTimes(1);

      await reopen(warn.preferenceRound);
      const legacyKey = randomUUID();
      const omitted = await create(undefined, legacyKey);
      expect(omitted).toMatchObject({ weatherPolicyRequested: 'WARN_ONLY', weatherPolicyEffective: 'WARN_ONLY' });
      // A pre-BE-30 run can have the same payload hash and a different stored policy.
      await db.query(`UPDATE recommendation_runs
        SET weather_policy_requested = 'OFF', weather_policy_effective = 'OFF',
            weather_policy_version = 'weather-policy-v1' WHERE id = $1`, [omitted.id]);
      weatherFetch.mockClear();
      const legacyRetry = await create(undefined, legacyKey);
      expect(legacyRetry).toMatchObject({ id: omitted.id, weatherPolicyRequested: 'OFF', weatherPolicyEffective: 'OFF' });
      expect(weatherFetch).not.toHaveBeenCalled();

      const key = randomUUID();
      const beforeFilterRoutes = e4Routes.length;
      const refresh = {
        refresh: true as const,
        expectedScheduleRevision: omitted.scheduleRevisionSnapshot,
        expectedCollectionCycle: omitted.collectionCycleSnapshot,
        expectedPreferenceRound: omitted.preferenceRound,
      };
      const filtered = await create('FILTER_OUTDOOR', key, undefined, refresh);
      expect(filtered).toMatchObject({ weatherPolicyRequested: 'FILTER_OUTDOOR', weatherPolicyEffective: 'FILTER_OUTDOOR' });
      expect(ids(filtered).sort()).toEqual(['group', 'poor', 'unknown']);
      expect(e4Routes.slice(beforeFilterRoutes).map(({ destinations }) => destinations.length)).toEqual([3]);
      const stored = await db.query(`SELECT run.weather_policy_version, candidate.provider_place_id,
          candidate.filter_reason, candidate.weather_evidence
        FROM recommendation_runs run
        JOIN recommendation_candidates candidate ON candidate.run_id = run.id
        WHERE run.id = $1 AND candidate.filter_reason = 'WEATHER_UNSUITABLE'
        ORDER BY candidate.provider_place_id`, [filtered.id]);
      expect(stored).toMatchObject([
        { provider_place_id: 'park-one', weather_policy_version: 'weather-policy-v2', weather_evidence: { severity: 0.4 } },
        { provider_place_id: 'park-two', weather_policy_version: 'weather-policy-v2', weather_evidence: { severity: 0.3, precipitationMm: 5 } },
      ]);
      expect((await create('FILTER_OUTDOOR', key, undefined, refresh)).id).toBe(filtered.id);
      await start('OFF', key, undefined, refresh).expect(409).expect(({ body }) => {
        expect(JSON.stringify(body)).toContain('IDEMPOTENCY_KEY_REUSED');
      });
      expect(weatherFetch).toHaveBeenCalledTimes(2);

      await reopen(filtered.preferenceRound);
      missingSecondForecast = true;
      const missing = await create('FILTER_OUTDOOR', randomUUID(), ['park']);
      expect(ids(missing)).toEqual(['park-two']);
      expect(missing.warnings).toContain('WEATHER_DATA_UNAVAILABLE');
      expect(missing.weatherPolicyEffective).toBe('FILTER_OUTDOOR');

      await reopen(missing.preferenceRound);
      missingSecondForecast = false;
      weatherFetch.mockClear();
      const relaxed = await create('FILTER_OUTDOOR', randomUUID(), ['park']);
      expect(relaxed).toMatchObject({ weatherPolicyRequested: 'FILTER_OUTDOOR', weatherPolicyEffective: 'WARN_ONLY' });
      expect(ids(relaxed).sort()).toEqual(['park-one', 'park-two']);
      expect(relaxed.warnings).toContain('WEATHER_FILTER_RELAXED');
      expect(weatherFetch).toHaveBeenCalledTimes(2);
    } finally {
      googleMode = 'success';
      provider.restore();
      await db.query("UPDATE meetup_sessions SET active_recommendation_run_id = NULL, preference_collection_status = 'COLLECTING' WHERE id = $1", [meetupId]);
      if (runIds.size) await db.query('DELETE FROM recommendation_runs WHERE id = ANY($1::uuid[])', [[...runIds]]);
    }
  });

  it('persists default ranking penalties independently of shadow flags and uses mixed Routes batches', async () => {
    const base = '/api/v1/meetups/' + meetupId;
    const actor = 'Bearer ' + await token();
    const useCase = app.get(CreateRecommendationRunUseCase) as unknown as {
      placeSuitabilityEnabled: boolean; weather: unknown;
    };
    const suitability = jest.replaceProperty(useCase, 'placeSuitabilityEnabled', false);
    const weatherProvider = jest.replaceProperty(useCase, 'weather', undefined);
    const forecastHour = Date.parse('2030-01-01T20:00:00Z') / 1000;
    const weatherFetch = jest.fn(async (url: URL) => {
      const count = url.searchParams.get('latitude')!.split(',').length;
      const data = Array.from({ length: count }, () => ({ hourly: {
        time: [forecastHour], precipitation_probability: [80], precipitation: [0.2],
      } }));
      return new Response(JSON.stringify(count === 1 ? data[0] : data));
    });
    const recorder = jest.spyOn(app.get(RecommendationObservabilityService), 'recordPipeline');
    const participants = Array.from({ length: 10 }, () => ({ id: randomUUID(), user: randomUUID() }));
    const drivingMember = participants[0];
    const drivingSession = randomUUID();
    const member = 'Bearer ' + await token(drivingMember.user, drivingSession);
    const input = { topK: 5, filters: { categories: ['restaurant', 'park'], openingFilter: 'ANY', radiusMeters: 1000 } };
    const runIds = new Set<string>();
    const start = async (key = randomUUID(), weatherPolicy: WeatherPolicy = 'OFF') => {
      const response = await request(app.getHttpServer()).post(base + '/recommendation-runs')
        .set('Authorization', actor).set('Idempotency-Key', key)
        .send({ ...input, filters: { ...input.filters, weatherPolicy } }).expect(200);
      runIds.add(response.body.id);
      return response;
    };
    const reopen = (expectedRound: number) => request(app.getHttpServer()).post(base + '/preference-collection/reopen')
      .set('Authorization', actor).send({ expectedRound }).expect(200);
    const put = (authorization: string, body: object) => request(app.getHttpServer()).put(base + '/preferences')
      .set('Authorization', authorization).send(body);
    const saved = (run: { id: string }) => db.query('SELECT round_preference_snapshot FROM recommendation_runs WHERE id = $1', [run.id]);
    googleMode = 'e4';
    e4Routes.length = 0;
    try {
      for (const [index, participant] of participants.entries()) {
        await db.query('INSERT INTO user_accounts (id,email,display_name,created_at,updated_at) VALUES ($1,$2,$3,NOW(),NOW())',
          [participant.user, participant.user + '@test.invalid', 'Fixture']);
        await db.query(`INSERT INTO meetup_participants
          (id, meetup_id, user_id, status, invited_by_id, responded_at, joined_at)
          VALUES ($1,$2,$3,'accepted',$4,NOW(),NOW())`, [participant.id, meetupId, participant.user, actorId]);
        if (index < 6) {
          await db.query(`INSERT INTO privacy_settings (id,user_id,sharing_mode,is_location_sharing_enabled,use_approximate_location,nearby_feature_enabled,selected_friend_ids,updated_at)
            VALUES ($1,$2,'meetup_only',true,false,false,'{}',NOW() - interval '1 minute')`, [randomUUID(), participant.user]);
          await redis.set('meetup-location:' + meetupId + ':' + participant.user,
            JSON.stringify({ latitude: 10.701, longitude: 106.701, accuracy: 10, recordedAt: new Date().toISOString() }), 300);
        }
      }
      await db.query(`INSERT INTO user_sessions
        (id,user_account_id,refresh_token_hash,refresh_token_family_id,expires_at,created_at)
        VALUES ($1,$2,$3,$4,NOW()+interval '1 day',NOW())`,
        [drivingSession, drivingMember.user, randomUUID(), randomUUID()]);
      const baseline = await start();
      const ids = (result: { body: { results: Array<{ candidate: { providerPlaceId: string } }> } }) =>
        result.body.results.map((row) => row.candidate.providerPlaceId);
      expect(ids(baseline)).toHaveLength(5);
      const [runRow] = await db.query('SELECT algorithm_version FROM recommendation_runs WHERE id = $1', [baseline.body.id]);
      expect(runRow.algorithm_version).toBe('recommendation-engine-v3');
      const [{ adjusted }] = await db.query(
        `SELECT count(*)::int AS adjusted FROM recommendation_member_features
         WHERE run_id = $1 AND ranking_utility < member_utility`, [baseline.body.id],
      );
      expect(adjusted).toBeGreaterThan(0);
      const persisted = await request(app.getHttpServer()).get(base + '/recommendation-runs/' + baseline.body.id)
        .set('Authorization', actor).expect(200);
      expect(persisted.body.results).toEqual(baseline.body.results);

      expect(e4Routes.map((call) => [call.travelMode, call.origins.length, call.destinations.length]))
        .toEqual([['TWO_WHEELER', 8, 5]]);
      await reopen(baseline.body.preferenceRound);
      suitability.replaceValue(true);
      weatherProvider.replaceValue(new OpenMeteoWeatherAdapter(weatherFetch as unknown as typeof fetch, () => Date.parse('2030-01-01T18:00:00Z')));
      const key = randomUUID();
      const shadow = await start(key, 'WARN_ONLY');
      expect(ids(shadow)).toEqual(ids(baseline));
      expect(shadow.body.results.filter((row: { weatherWarning?: unknown }) => row.weatherWarning)).toHaveLength(2);
      const [metrics, accounting] = recorder.mock.calls.at(-1)!;
      expect(metrics.counts).toMatchObject({ validMembers: 8, acceptedMembers: 12 });
      expect(metrics.placeSuitabilityShadow).toMatchObject({
        penalizedCount: 1,
        byCategory: { food: { eligible: 3, goodForGroupsKnown: 2, reservableKnown: 1 } },
      });
      expect(metrics.weather).toMatchObject({ attempts: 1, locations: 2, available: 2 });
      expect(accounting.snapshot()).toMatchObject({ routeElements: 40, attempts: { routes: 1 } });
      expect(placeFieldMasks.some((mask) => mask.includes('places.goodForGroups') && mask.includes('places.reservable'))).toBe(true);
      expect((await saved(shadow.body))[0].round_preference_snapshot.expectedAttendeeCount).toBe(12);

      // Roll back both E4 pilots with a completed, active run still in storage.
      suitability.replaceValue(false);
      weatherProvider.replaceValue(undefined);
      const savedRunPath = base + '/recommendation-runs/' + shadow.body.id;
      const providerCalls = [placeRequestBodies.length, routeRequestCount];
      const afterRollback = await request(app.getHttpServer()).get(savedRunPath)
        .set('Authorization', actor).expect(200);
      expect(afterRollback.body.results).toEqual(shadow.body.results);
      expect((await start(key, 'WARN_ONLY')).body.results).toEqual(shadow.body.results);
      await request(app.getHttpServer()).post(savedRunPath + '/replay').set('Authorization', actor).expect(200);
      const [place] = await db.query(
        'SELECT id FROM recommendation_places WHERE run_id = $1 AND rank = 1',
        [shadow.body.id],
      );
      await request(app.getHttpServer()).put(savedRunPath + '/vote').set('Authorization', actor)
        .send({ recommendationPlaceId: place.id }).expect(200);
      expect(weatherFetch).toHaveBeenCalledTimes(1);
      expect([placeRequestBodies.length, routeRequestCount]).toEqual(providerCalls);
      await put(member, { preferences: [], travelMode: null }).expect(409);
      await reopen(shadow.body.preferenceRound);
      await request(app.getHttpServer()).post(savedRunPath + '/finalize').set('Authorization', actor)
        .send({ recommendationPlaceId: place.id }).expect(409);
      const suggest = (payload: object) => request(app.getHttpServer()).post(base + '/preferences/suggest')
        .set('Authorization', member).send(payload).expect(200);
      const draft = await suggest({ message: 'Mình đi ô tô, bạn mình đi xe máy' });
      expect(draft.body).toMatchObject({ travelMode: 'DRIVE', travelModeAction: 'set' });
      const audio = await readFile(resolve(__dirname, 'fixtures/preference-ai/coffee.wav'));
      const next = await suggest({
        suggestionId: draft.body.suggestionId, revision: draft.body.revision,
        audioBase64: audio.toString('base64'), audioMimeType: 'audio/wav',
      });
      expect(next.body.confirmation.travelMode).toBe('DRIVE');
      const confirmed = await put(member, next.body.confirmation).expect(200);
      expect(confirmed.body.travelMode).toBe('DRIVE');
      await db.query("UPDATE meetup_participants SET travel_mode = 'DRIVE' WHERE id = $1", [memberParticipantId]);
      const detail = await request(app.getHttpServer()).get(base).set('Authorization', actor).expect(200);
      expect(JSON.stringify(detail.body)).not.toMatch(/travelMode/);
      const beforeMixed = e4Routes.length;
      const mixed = await start();
      expect(e4Routes.slice(beforeMixed).map((call) => [call.travelMode, call.origins.length, call.destinations.length]))
        .toEqual([['DRIVE', 2, 5], ['TWO_WHEELER', 6, 5]]);
      expect(e4Routes.every((batch) => !('departureTime' in batch))).toBe(true);
      expect(mixed.body.weatherPolicyEffective).toBe('OFF');
      expect(mixed.body.results.every((result: { weatherWarning?: unknown }) => !result.weatherWarning)).toBe(true);
      expect(weatherFetch).toHaveBeenCalledTimes(1);
      expect(mixed.body.results[0].maxEtaSeconds).toBeGreaterThan(baseline.body.results[0].maxEtaSeconds);
      expect(JSON.stringify(mixed.body)).not.toMatch(/declaredTravelMode|effectiveTravelMode/);
      expect((await saved(mixed.body))[0].round_preference_snapshot.preferences)
        .toEqual(expect.arrayContaining([expect.objectContaining({ participantId: drivingMember.id, declaredTravelMode: 'DRIVE', effectiveTravelMode: 'DRIVE' })]));
      expect((await put(member, next.body.confirmation).expect(200)).body).toEqual(confirmed.body);
      await put(member, { ...next.body.confirmation, travelMode: 'TWO_WHEELER' }).expect(409);
      await reopen(mixed.body.preferenceRound);
      await put(member, { preferences: [], travelMode: 'BUS' }).expect(400);
      await put(member, { preferences: [] }).expect(200).expect((response) => expect(response.body.travelMode).toBe('DRIVE'));
      await put(member, { preferences: [], travelMode: null }).expect(200).expect((response) => expect(response.body.travelMode).toBeNull());
      console.info('E4_FIXTURE', JSON.stringify({
        expected: 12, routed: 8, candidates: 5, routeElements: 40,
        baseline: { routeAttempts: 1, maxEta: baseline.body.results[0].maxEtaSeconds },
        mixed: { routeAttempts: 2, maxEta: mixed.body.results[0].maxEtaSeconds },
        suitability: metrics.placeSuitabilityShadow, weather: metrics.weather,
      }));
    } finally {
      await db.query("UPDATE meetup_sessions SET active_recommendation_run_id = NULL, preference_collection_status = 'COLLECTING' WHERE id = $1", [meetupId]);
      if (runIds.size) await db.query('DELETE FROM recommendation_runs WHERE id = ANY($1::uuid[])', [[...runIds]]);
      recorder.mockRestore();
      suitability.restore();
      weatherProvider.restore();
      googleMode = 'success';
      await db.query('UPDATE meetup_participants SET travel_mode = NULL WHERE id = $1', [memberParticipantId]);
      await db.query('DELETE FROM user_sessions WHERE id = $1', [drivingSession]);
      await db.query('DELETE FROM chat_conversation_members WHERE user_id = ANY($1::uuid[])', [participants.map((participant) => participant.user)]);
      for (const participant of participants) {
        await redis.del('meetup-location:' + meetupId + ':' + participant.user);
        await db.query('DELETE FROM meetup_participants WHERE id = $1', [participant.id]);
        await db.query('DELETE FROM user_accounts WHERE id = $1', [participant.user]);
      }
    }
  });


  it('keeps AI travel across turns and confirms the actor-edited seconds once', async () => {
    const base = `/api/v1/meetups/${meetupId}`;
    const member = `Bearer ${await token(memberId, memberSessionId)}`;
    const actor = `Bearer ${await token()}`;
    const suggest = (payload: object) => request(app.getHttpServer()).post(`${base}/preferences/suggest`)
      .set('Authorization', member).send(payload).expect(200);
    const put = (payload: object) => request(app.getHttpServer()).put(`${base}/preferences`)
      .set('Authorization', member).send(payload);
    try {
      const initial = await suggest({ message: 'Đi tối đa nửa tiếng' });
      expect(initial.body).toMatchObject({ mode: 'proposal', maxTravelSeconds: 1800, travelLimitAction: 'set' });
      const audioBase64 = (await readFile(resolve(__dirname, 'fixtures/preference-ai/coffee.wav'))).toString('base64');
      const next = await suggest({
        suggestionId: initial.body.suggestionId, revision: initial.body.revision,
        audioBase64, audioMimeType: 'audio/wav',
      });
      expect(next.body.confirmation).toMatchObject({
        maxTravelSeconds: 1800,
        preferences: [{ activityTagId: 2, level: 'high' }],
      });
      const confirmation = { ...next.body.confirmation, maxTravelSeconds: 1500 };
      const saved = await put(confirmation).expect(200);
      expect(saved.body.maxTravelSeconds).toBe(1500);
      const pending = await suggest({ message: 'Đi tối đa 30 phút' });
      const run = await request(app.getHttpServer()).post(`${base}/recommendation-runs`).set('Authorization', actor)
        .set('Idempotency-Key', randomUUID()).send(body()).expect(200);
      const replay = await put(confirmation).expect(200);
      expect(replay.body).toEqual(saved.body);
      await put({ ...confirmation, maxTravelSeconds: 1600 }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('PREFERENCE_DRAFT_CONFLICT'));
      await put(pending.body.confirmation).expect(409)
        .expect(({ body }) => expect(body.code).toBe('PREFERENCE_COLLECTION_CLOSED'));
      await request(app.getHttpServer()).post(`${base}/preference-collection/reopen`)
        .set('Authorization', actor).send({ expectedRound: run.body.preferenceRound }).expect(200);
      await put(pending.body.confirmation).expect(409)
        .expect(({ body }) => expect(body.code).toBe('PREFERENCE_DRAFT_STALE'));
      const details = await request(app.getHttpServer()).get(base).set('Authorization', actor).expect(200);
      expect(JSON.stringify(details.body)).not.toMatch(/maxTravelSeconds/);
      expect(JSON.stringify(run.body)).not.toMatch(/maxTravelSeconds/);
    } finally {
      await db.query('DELETE FROM meetup_participant_preferences WHERE meetup_participant_id = $1', [memberParticipantId]);
      await db.query('UPDATE meetup_participants SET latest_preference_confirmation = NULL, max_travel_seconds = NULL WHERE id = $1', [memberParticipantId]);
    }
  });

  it('reproduces the group fixture without exposing travel limits', async () => {
    const travelShadow = process.env.RECOMMENDATION_E1_TRAVEL_SHADOW_ENABLED === 'true';
    const base = `/api/v1/meetups/${meetupId}`;
    const runBase = `${base}/recommendation-runs`;
    const actor = `Bearer ${await token()}`;
    const member = `Bearer ${await token(memberId, memberSessionId)}`;
    const preference = (authorization: string) => request(app.getHttpServer())
      .put(`${base}/preferences`).set('Authorization', authorization);
    const selected = (activityTagId: number, level: string) => ({ activityTagId, level });
    const groupBody = { categoryMode: 'group_preferences', topK: 2,
      filters: { openingFilter: 'ANY', radiusMeters: 1000 } };
    const obs = app.get(RecommendationObservabilityService);
    const spy = jest.spyOn(obs, 'recordPipeline');
    try {
      const catalog = await request(app.getHttpServer()).get('/api/v1/auth/activity-tags')
        .set('Authorization', actor).expect(200);
      const catalogRows = Array.isArray(catalog.body) ? catalog.body : catalog.body.tags;

      expect(catalogRows).toContainEqual(expect.objectContaining({
        id: 20, parentActivityTagId: 1, displayName: 'Quán mì',
      }));
      for (const invalid of [0, -1, 1.5, 10801]) {
        await preference(actor).send({ preferences: [], maxTravelSeconds: invalid }).expect(400);
      }
      await preference(actor).send({ preferences: [], maxTravelSeconds: 10800 }).expect(200);
      await preference(actor).send({ preferences: [], maxTravelSeconds: null }).expect(200);
      const ownTags = [selected(1, 'normal'), selected(3, 'normal'),
        selected(20, 'high'), selected(21, 'normal')];
      const peerTags = [selected(1, 'normal'), selected(2, 'normal'), selected(4, 'normal')];
      await preference(actor).send({ preferences: ownTags, maxTravelSeconds: 1, budgetVnd: 0 }).expect(200);
      await preference(actor).send({ preferences: ownTags }).expect(200);
      await preference(member).send({ preferences: peerTags }).expect(200);
      const own = await request(app.getHttpServer()).get(`${base}/preferences`).set('Authorization', actor).expect(200);
      expect(own.body).toMatchObject({ maxTravelSeconds: 1, budgetVnd: 0 });
      const detail = await request(app.getHttpServer()).get(base).set('Authorization', member).expect(200);
      expect(JSON.stringify(detail.body)).not.toContain('maxTravelSeconds');
      const summary = await request(app.getHttpServer()).get(`${base}/preferences/summary`).set('Authorization', member).expect(200);
      expect(JSON.stringify(summary.body)).not.toContain('maxTravelSeconds');
      const unauthorized = await request(app.getHttpServer()).post(runBase).set('Authorization', member)
        .set('Idempotency-Key', randomUUID()).send(groupBody);
      expect(unauthorized.status).toBe(403);
      await request(app.getHttpServer()).post(runBase).set('Authorization', actor)
        .set('Idempotency-Key', randomUUID()).send({ ...groupBody, filters: { ...groupBody.filters, categories: ['cafe'] } }).expect(400);
      googleMode = 'e1Taxonomy';
      const startIndex = placeRequestBodies.length;
      const runRequest = groupBody;
      const key = randomUUID();
      const start = await request(app.getHttpServer()).post(runBase).set('Authorization', actor)
        .set('Idempotency-Key', key).send(runRequest).expect(200);
      const runId = start.body.id as string;
      expect(JSON.stringify(start.body)).not.toMatch(/maxTravelSeconds|budgetVnd|roundPreferenceSnapshot|taxonomyEvidence|travelShadow/);
      const [measurement, accounting] = spy.mock.calls.at(-1)!;
      {
        expect(placeRequestBodies.slice(startIndex).map(item => item.includedType)).toEqual([
          'restaurant', 'cafe', 'movie_theater', 'noodle_shop',
        ]);
        expect(placeFieldMasks.at(-1)).toContain('places.primaryType');
        expect(measurement.groupPlan).toEqual({ fallback: false, jobs: 4, omittedGroups: 1, omittedBranches: 8, plannedGroups: 3, coveredGroups: 3, unknownTypeCandidates: 0 });
        const rows = await db.query(
          'SELECT provider_place_id, taxonomy_evidence, normalized_tags FROM recommendation_candidates WHERE run_id = $1 ORDER BY provider_place_id',
          [runId],
        ) as Array<{ provider_place_id: string; taxonomy_evidence: { queries: unknown[] }; normalized_tags: string[] }>;
        expect(rows.map(row => row.provider_place_id)).toEqual(['coffee-1', 'family-1', 'movie-1', 'noodle-1', 'noodle-2']);
        expect(rows[3].normalized_tags).toEqual(['food', 'food_noodles']);
        expect(rows[3].taxonomy_evidence.queries).toHaveLength(2);
        const matched = await db.query(
          `SELECT feature.matched_tags FROM recommendation_member_features feature JOIN recommendation_candidates candidate ON feature.candidate_id = candidate.id
           WHERE feature.run_id = $1 AND feature.participant_id = $2 AND candidate.provider_place_id = 'noodle-1'`,
          [runId, actorParticipantId],
        );
        expect(matched).toEqual([{ matched_tags: [expect.objectContaining({ tagCode: 'food_noodles', level: 'high' })] }]);
      }
      if (travelShadow) {
        expect(measurement.travelShadow).toMatchObject({
          members: 2, known: 1, unknown: 1, baseline: { withKnownLimit: 1, overLimit: 1 },
        });
      } else {
        expect(measurement.travelShadow).toBeUndefined();
      }
      await preference(actor).send({ preferences: ownTags, maxTravelSeconds: 60 }).expect(409);
      const counters = [placeRequestBodies.length, routeRequestCount];
      await request(app.getHttpServer()).get(`${runBase}/${runId}`).set('Authorization', actor).expect(200);
      await request(app.getHttpServer()).post(runBase).set('Authorization', actor)
        .set('Idempotency-Key', key).send(runRequest).expect(200).expect(start.body);
      await request(app.getHttpServer()).post(`${runBase}/${runId}/replay`).set('Authorization', actor).expect(200);
      expect([placeRequestBodies.length, routeRequestCount]).toEqual(counters);
      await db.query("UPDATE recommendation_runs SET feature_schema_version = 'unsupported-e1-fixture' WHERE id = $1", [runId]);
      try {
        const replay = await request(app.getHttpServer()).post(`${runBase}/${runId}/replay`).set('Authorization', actor);
        expect(replay.status).toBe(409);
        expect(replay.body.code).toBe('RECOMMENDATION_REPLAY_VERSION_MISMATCH');
      } finally {
        await db.query('UPDATE recommendation_runs SET feature_schema_version = $2 WHERE id = $1', [runId, measurement.featureSchemaVersion]);
      }
      const report = {
        topK: (start.body as RecommendationRunHttpBody).results.map(result => result.candidate.providerPlaceId),
        flags: { travelShadow }, counts: measurement.counts,
        provider: accounting.snapshot(), groupPlan: measurement.groupPlan,
        travelShadow: measurement.travelShadow,
        mapping: measurement.providerMappingVersion, schema: measurement.featureSchemaVersion,
      };
      expect(JSON.stringify(report)).not.toMatch(/participantId|userId|maxTravelSeconds|budgetVnd|latitude|longitude/);
      if (process.env.RECOMMENDATION_E1_REPORT === '1') {
        process.stdout.write(`E1_FIXTURE_REPORT ${JSON.stringify(report)}\n`);
      }
      {
        const fullRanking = (id: string) => db.query(
          'SELECT canonical_candidate_key, final_rank FROM recommendation_candidates WHERE run_id = $1 ORDER BY final_rank',
          [id],
        );
        const ranking = await fullRanking(runId);
        await db.query('UPDATE meetup_sessions SET organizer_id = $2 WHERE id = $1', [meetupId, memberId]);
        try {
          await request(app.getHttpServer()).post(`${base}/preference-collection/reopen`)
            .set('Authorization', member).send({ expectedRound: start.body.preferenceRound }).expect(200);
          const newPlanStartsAt = placeRequestBodies.length;
          const rerun = await request(app.getHttpServer()).post(runBase).set('Authorization', member)
            .set('Idempotency-Key', randomUUID()).send(groupBody).expect(200);
          expect(placeRequestBodies.slice(newPlanStartsAt)).toEqual(placeRequestBodies.slice(startIndex, newPlanStartsAt));
          expect(await fullRanking(rerun.body.id as string)).toEqual(ranking);
          const matchedInRun = (id: string) => db.query(
            `SELECT candidate.provider_place_id, feature.matched_tags FROM recommendation_member_features feature
              JOIN recommendation_candidates candidate ON feature.candidate_id = candidate.id
              WHERE feature.run_id = $1`,
            [id],
          );
          expect(await matchedInRun(runId)).toEqual(expect.arrayContaining([
            expect.objectContaining({ provider_place_id: 'family-1', matched_tags: [expect.objectContaining({ tagCode: 'food' })] }),
            expect.objectContaining({ provider_place_id: 'coffee-1', matched_tags: [expect.objectContaining({ tagCode: 'coffee' })] }),
            expect.objectContaining({ provider_place_id: 'movie-1', matched_tags: [expect.objectContaining({ tagCode: 'movie' })] }),
          ]));
          await request(app.getHttpServer()).post(`${base}/preference-collection/reopen`)
            .set('Authorization', member).send({ expectedRound: rerun.body.preferenceRound }).expect(200);
          const narrow = [selected(4, 'high'), selected(20, 'high'), selected(21, 'high')];
          await preference(actor).send({ preferences: narrow }).expect(200);
          await preference(member).send({ preferences: narrow }).expect(200);
          const branchRun = await request(app.getHttpServer()).post(runBase).set('Authorization', member)
            .set('Idempotency-Key', randomUUID()).send(groupBody).expect(200);
          expect(await matchedInRun(branchRun.body.id)).toEqual(expect.arrayContaining([
            expect.objectContaining({ provider_place_id: 'mall-1', matched_tags: [expect.objectContaining({ tagCode: 'mall' })] }),
            expect.objectContaining({ provider_place_id: 'hotpot-1', matched_tags: [expect.objectContaining({ tagCode: 'food_hot_pot' })] }),
            expect.objectContaining({ provider_place_id: 'noodle-2', matched_tags: [expect.objectContaining({ tagCode: 'food_noodles' })] }),
          ]));

        } finally {
          await db.query('UPDATE meetup_sessions SET organizer_id = $2 WHERE id = $1', [meetupId, actorId]);
        }
      }
    } finally {
      spy.mockRestore();
      googleMode = 'success';
      await db.query('DELETE FROM meetup_participant_preferences WHERE meetup_participant_id IN ($1, $2)', [actorParticipantId, memberParticipantId]);
      await db.query('UPDATE meetup_participants SET max_travel_seconds = NULL, budget_vnd = NULL WHERE id IN ($1, $2)', [actorParticipantId, memberParticipantId]);
    }
  });

  it('uses the active catalog for AI corrections, stale drafts, and the latest receipt', async () => {
    const base = `/api/v1/meetups/${meetupId}/preferences`;
    const actor = `Bearer ${await token(memberId, memberSessionId)}`;
    const suggest = (message: string, session?: { suggestionId: string; revision: number }) =>
      request(app.getHttpServer()).post(`${base}/suggest`).set('Authorization', actor)
        .send({ message, ...(session ? { suggestionId: session.suggestionId, revision: session.revision } : {}) }).expect(200);
    const put = (payload: unknown) => request(app.getHttpServer()).put(base).set('Authorization', actor).send(payload as object);
    const first = (await suggest('Muốn ăn mì và xem phim')).body;
    expect(first.mode).toBe('proposal');
    expect(first.availableTags).toContainEqual(expect.objectContaining({ activityTagId: 20, parentActivityTagId: 1 }));
    expect(first.preferences).toEqual([
      { activityTagId: 3, level: 'normal' }, { activityTagId: 20, level: 'high' },
    ]);
    const edited = (await suggest('Đổi sang lẩu, bỏ mì', first)).body;
    expect(edited.preferences).toEqual([
      { activityTagId: 3, level: 'normal' }, { activityTagId: 21, level: 'high' },
    ]);
    await db.query('UPDATE activity_tags SET is_active = false WHERE id = 21');
    try {
      const stale = await put(edited.confirmation).expect(409);
      expect(stale.body.code).toBe('PREFERENCE_DRAFT_STALE');
      const correction = (await suggest('Đổi sang lẩu, bỏ mì')).body;
      expect(correction).toMatchObject({ mode: 'manual_fallback', fallbackReason: 'invalid_output' });
    } finally {
      await db.query('UPDATE activity_tags SET is_active = true WHERE id = 21');
    }
    try {
      const confirm = { ...edited.confirmation, maxTravelSeconds: 600 };
      const saved = await put(confirm).expect(200);
      expect(saved.body.maxTravelSeconds).toBe(600);
      await db.query('UPDATE meetup_sessions SET preference_deadline_at = NOW() WHERE id = $1', [meetupId]);
      await put(confirm).expect(200).expect(saved.body);
      await put({ preferences: [] }).expect(409).expect(({ body }) =>
        expect(body.code).toBe('PREFERENCE_DEADLINE_PASSED'));
      await put({ ...confirm, aiSuggestionId: randomUUID() }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('PREFERENCE_DEADLINE_PASSED'));
      await request(app.getHttpServer()).post(base + '/suggest').set('Authorization', actor)
        .send({ message: 'Muon di cong vien' }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('PREFERENCE_DEADLINE_PASSED'));
      await put(edited.confirmation).expect(409).expect(({ body }) =>
        expect(body.code).toBe('PREFERENCE_DRAFT_CONFLICT'));
      await db.query("UPDATE meetup_sessions SET preference_deadline_at = NOW() + interval '5 minutes' WHERE id = $1", [meetupId]);
      const [{ preference_round: round }] = await db.query('SELECT preference_round FROM meetup_sessions WHERE id = $1', [meetupId]);
      await request(app.getHttpServer()).post(`/api/v1/meetups/${meetupId}/preference-collection/close-early`)
        .set('Authorization', 'Bearer ' + await token()).send({ expectedRound: round }).expect(200);
      await put(confirm).expect(200).expect(saved.body);
      await put({ ...confirm, aiSuggestionId: randomUUID() }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('PREFERENCE_COLLECTION_CLOSED_EARLY'));
    } finally {
      await db.query('UPDATE meetup_sessions SET preference_deadline_at = NULL, preference_closed_at = NULL WHERE id = $1', [meetupId]);
      await db.query('DELETE FROM meetup_participant_preferences WHERE meetup_participant_id = $1', [memberParticipantId]);
      await db.query('UPDATE meetup_participants SET max_travel_seconds = NULL, latest_preference_confirmation = NULL WHERE id = $1', [memberParticipantId]);
    }
  });

  it('reproduces the E0 baseline and replays without provider work', async () => {
    googleMode = 'multiple';
    const authorization = `Bearer ${await token()}`;
    const base = `/api/v1/meetups/${meetupId}/recommendation-runs`;
    const telemetry = jest.spyOn(
      app.get(RecommendationObservabilityService),
      'recordPipeline',
    );
    try {
      const start = await request(app.getHttpServer())
        .post(base)
        .set('Authorization', authorization)
        .set('Idempotency-Key', randomUUID())
        .send(body())
        .expect(200);
      expect(
        start.body.results.map(
          (item: { candidate: { providerPlaceId: string } }) =>
            item.candidate.providerPlaceId,
        ),
      ).toEqual(expect.arrayContaining(['cafe-1', 'cafe-2']));
      if (process.env.RECOMMENDATION_PROVIDER_BUDGET_ENABLED === 'true') {
        expect(start.body.providerRequestOptionsVersion).toMatch(
          /\+provider-budget-v1\./,
        );
      }
      const beforeReplay = [placeRequestBodies.length, routeRequestCount];
      const replay = await request(app.getHttpServer())
        .post(`${base}/${start.body.id}/replay`)
        .set('Authorization', authorization);
      expect(replay.body).toMatchObject({
        providerCalls: 0,
        replayConsistent: true,
      });
      expect(replay.status).toBe(200);
      // Exercise the legacy algorithm label on this synthetic snapshot.
      await db.query(
        "UPDATE recommendation_runs SET algorithm_version = 'fair-pareto-v1' WHERE id = $1",
        [start.body.id],
      );
      try {
        await request(app.getHttpServer())
          .post(`${base}/${start.body.id}/replay`)
          .set('Authorization', authorization)
          .expect(200)
          .expect(({ body: legacy }) =>
            expect(legacy).toMatchObject({
              providerCalls: 0,
              fullRankFingerprint: replay.body.fullRankFingerprint,
            }),
          );
      } finally {
        await db.query(
          'UPDATE recommendation_runs SET algorithm_version = $2 WHERE id = $1',
          [start.body.id, start.body.algorithmVersion],
        );
      }
      expect([placeRequestBodies.length, routeRequestCount]).toEqual(
        beforeReplay,
      );
      expect(telemetry).toHaveBeenCalledTimes(1);
      const [measurement, accounting] = telemetry.mock.calls[0];
      expect(measurement).toMatchObject({
        outcome: 'completed',
        counts: {
          validMembers: 2,
          raw: 3,
          unique: 3,
          eligible: 3,
          routable: 3,
          displayed: 2,
        },
      });
      expect(accounting.snapshot()).toMatchObject({
        attempts: { places: 1, routes: 1 },
        logical: { places: 1, routes: 1 },
        routeElements: 6,
      });
      const publicReport = { ...measurement, provider: accounting.snapshot() };
      expect(JSON.stringify(publicReport)).not.toMatch(
        /latitude|longitude|budgetVnd|participantId|userId|cafe-1/,
      );
      if (process.env.RECOMMENDATION_E0_REPORT === '1') {
        process.stdout.write(
          `E0_FIXTURE_REPORT ${JSON.stringify(publicReport)}\n`,
        );
      }
    } finally {
      telemetry.mockRestore();
      googleMode = 'success';
    }
  });

  it('records provider attempts for a failed run and does not restart it on retry', async () => {
    googleMode = 'routeFailure';
    const authorization = `Bearer ${await token()}`;
    const key = randomUUID();
    const telemetry = jest.spyOn(
      app.get(RecommendationObservabilityService),
      'recordPipeline',
    );
    const send = () =>
      request(app.getHttpServer())
        .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
        .set('Authorization', authorization)
        .set('Idempotency-Key', key)
        .send(body());
    try {
      await send().expect(503);
      await send()
        .expect(200)
        .expect(({ body: run }) => {
          expect(run).toMatchObject({
            status: 'FAILED',
            failureCode: 'ROUTE_MATRIX_UNAVAILABLE',
          });
        });
      expect(telemetry).toHaveBeenCalledTimes(1);
      const [measurement, accounting] = telemetry.mock.calls[0];
      expect(measurement).toMatchObject({
        outcome: 'failed',
        counts: { raw: 1, eligible: 1, displayed: null },
      });
      const attemptsCapped =
        process.env.RECOMMENDATION_PROVIDER_BUDGET_ENABLED === 'true' &&
        process.env.RECOMMENDATION_ROUTES_HTTP_ATTEMPTS === '1';
      const attempts = attemptsCapped ? 1 : 2;
      expect(accounting.snapshot()).toMatchObject({
        logical: { places: 1, routes: 1 },
        attempts: { places: 1, routes: attempts },
        routeElements: 2 * attempts,
        outcomes: { success: 1, server_error: attempts },
        blocked: attemptsCapped ? { attempt_limit: 1 } : {},
      });
      if (process.env.RECOMMENDATION_E0_REPORT === '1') {
        process.stdout.write(
          `E0_FIXTURE_FAILURE ${JSON.stringify({ ...measurement, provider: accounting.snapshot() })}\n`,
        );
      }
    } finally {
      telemetry.mockRestore();
      googleMode = 'success';
    }
  });

  it('confirms an AI draft via HTTP, retries a rolled-back write and replays the receipt without Redis', async () => {
    const authorization = `Bearer ${await token()}`;
    const base = `/api/v1/meetups/${meetupId}`;
    const run = () =>
      request(app.getHttpServer())
        .post(`${base}/recommendation-runs`)
        .set('Authorization', authorization)
        .set('Idempotency-Key', randomUUID())
        .send(body());
    const draft = await request(app.getHttpServer())
      .post(`${base}/preferences/suggest`)
      .set('Authorization', authorization)
      .send({ message: 'Muon di cong vien' })
      .expect(200);
    expect(draft.body.mode).toBe('proposal');
    const payload = { ...draft.body.confirmation, budgetVnd: 0 };
    const save = () =>
      request(app.getHttpServer())
        .put(`${base}/preferences`)
        .set('Authorization', authorization)
        .send(payload);
    const trigger = `reject_preference_${randomUUID().replaceAll('-', '')}`;
    await db.query(`CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected preference write failure'; END; $$;
      CREATE TRIGGER ${trigger} BEFORE INSERT ON meetup_participant_preferences
      FOR EACH ROW EXECUTE FUNCTION ${trigger}();`);
    try {
      await save().expect(500);
      expect(
        await db.query(
          "SELECT 1 FROM meetup_participants WHERE latest_preference_confirmation->>'suggestionId' = $1",
          [payload.aiSuggestionId],
        ),
      ).toEqual([]);
    } finally {
      await db.query(
        `DROP TRIGGER ${trigger} ON meetup_participant_preferences; DROP FUNCTION ${trigger}();`,
      );
    }
    const store = app.get<PreferenceDraftStore>(PREFERENCE_DRAFT_STORE);
    const failedRenewal = jest
      .spyOn(store, 'renew')
      .mockRejectedValueOnce(new Error('Redis unavailable'));
    try {
      await save().expect(503);
      expect(
        await db.query(
          "SELECT 1 FROM meetup_participants WHERE latest_preference_confirmation->>'suggestionId' = $1",
          [payload.aiSuggestionId],
        ),
      ).toEqual([]);
    } finally {
      failedRenewal.mockRestore();
    }
    const [committed, replay] = await Promise.all([
      save().expect(200),
      save().expect(200),
    ]);
    expect(committed.body).toEqual(replay.body);
    expect(committed.body).toMatchObject({
      budgetVnd: 0,
      tags: [{ tagCode: 'park', level: 'high' }],
    });
    await redis.del(`meetup-preference:v2:{${payload.aiSuggestionId}}`);
    const offline = jest
      .spyOn(store, 'acquire')
      .mockRejectedValue(new Error('Redis unavailable'));
    try {
      await save().expect(200).expect(committed.body);
      expect(offline).not.toHaveBeenCalled();
    } finally {
      offline.mockRestore();
    }
    const prior = await run().expect(200);
    // A committed receipt is replayable after the round locks.
    await save().expect(200).expect(committed.body);
    await request(app.getHttpServer())
      .put(`${base}/preferences`)
      .set('Authorization', authorization)
      .send({ preferences: [] })
      .expect(409)
      .expect(({ body: error }) =>
        expect(error.code).toBe('PREFERENCE_COLLECTION_CLOSED'),
      );
    const reopen = () =>
      request(app.getHttpServer())
        .post(`${base}/preference-collection/reopen`)
        .set('Authorization', authorization)
        .send({ expectedRound: prior.body.preferenceRound });
    const [opened, duplicate] = await Promise.all([
      reopen().expect(200),
      reopen().expect(200),
    ]);
    expect(opened.body).toEqual(duplicate.body);
    expect(opened.body.preferenceRound).toBe(prior.body.preferenceRound + 1);
    const stale = await request(app.getHttpServer())
      .get(`${base}/recommendation-runs/${prior.body.id}`)
      .set('Authorization', authorization)
      .expect(200);
    expect(stale.body.contextStatus).toBe('STALE_CONTEXT');
    const [place] = await db.query(
      'SELECT id FROM recommendation_places WHERE run_id = $1 ORDER BY rank LIMIT 1',
      [prior.body.id],
    );
    const candidateId = place.id;
    expect(stale.body).not.toHaveProperty('preferenceFingerprint');
    await request(app.getHttpServer())
      .put(`${base}/recommendation-runs/${prior.body.id}/vote`)
      .set('Authorization', authorization)
      .send({ recommendationPlaceId: candidateId })
      .expect(409);
    await request(app.getHttpServer())
      .post(`${base}/recommendation-runs/${prior.body.id}/finalize`)
      .set('Authorization', authorization)
      .send({ recommendationPlaceId: candidateId })
      .expect(409);
    const fresh = await run().expect(200);
    expect(fresh.body.contextStatus).toBe('CURRENT_CONTEXT');
    expect(fresh.body.results[0].viewerFeature.preferenceUtility).toBe(0.6);
    await reopen()
      .expect(200)
      .expect(({ body }) => {
        expect(body.preferenceCollectionStatus).toBe('LOCKED');
        expect(body.activeRecommendationRunId).toBe(fresh.body.id);
      });
  });

  it('replays only the latest AI confirmation and rejects locked edits to saved values', async () => {
    googleMode = 'success';
    const authorization = `Bearer ${await token()}`;
    const base = `/api/v1/meetups/${meetupId}`;
    const suggest = () =>
      request(app.getHttpServer()).post(`${base}/preferences/suggest`)
        .set('Authorization', authorization).send({ message: 'Muon di cong vien' }).expect(200);
    const save = (payload: Record<string, unknown>) =>
      request(app.getHttpServer()).put(`${base}/preferences`)
        .set('Authorization', authorization).send(payload);
    const first = { ...(await suggest()).body.confirmation, budgetVnd: 100000 };
    await save(first).expect(200);
    const latest = { ...(await suggest()).body.confirmation, budgetVnd: 200000 };
    const confirmed = await save(latest).expect(200);
    // The older draft still exists in Redis and must never write again.
    await save(first).expect(409).expect(({ body }) =>
      expect(body.code).toBe('PREFERENCE_DRAFT_STALE'));
    await save({ preferences: latest.preferences, budgetVnd: 300000 }).expect(200);
    await request(app.getHttpServer()).post(`${base}/recommendation-runs`)
      .set('Authorization', authorization).set('Idempotency-Key', randomUUID()).send(body()).expect(200);
    await save(latest).expect(200).expect(confirmed.body);
    await save({ ...latest, budgetVnd: 500000 }).expect(409).expect(({ body }) =>
      expect(body.code).toBe('PREFERENCE_DRAFT_CONFLICT'));
    await save({ preferences: [], budgetVnd: null }).expect(409).expect(({ body }) =>
      expect(body.code).toBe('PREFERENCE_COLLECTION_CLOSED'));
    await request(app.getHttpServer()).get(`${base}/preferences`)
      .set('Authorization', authorization).expect(200).expect(({ body }) =>
        expect(body).toMatchObject({ budgetVnd: 300000, tags: [{ tagCode: 'park', level: 'high' }] }));
    const [participant] = await db.query(
      'SELECT latest_preference_confirmation FROM meetup_participants WHERE meetup_id = $1 AND user_id = $2',
      [meetupId, actorId],
    );
    expect(participant.latest_preference_confirmation.suggestionId).toBe(latest.aiSuggestionId);
  });

  it('waits for a concurrent profile write and snapshots the committed fallback', async () => {
    googleMode = 'success';
    const profileId = randomUUID();
    const authorization = `Bearer ${await token()}`;
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await runner.query(
        'INSERT INTO user_preferences (id, user_id, updated_at) VALUES ($1, $2, NOW())',
        [profileId, memberId],
      );
      await runner.query(
        "INSERT INTO user_preference_tags (user_preference_id, activity_tag_id, level, created_at) VALUES ($1, 5, 'avoid', NOW())",
        [profileId],
      );
      const [{ pid }] = await runner.query('SELECT pg_backend_pid() AS pid');
      const start = request(app.getHttpServer())
        .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
        .set('Authorization', authorization)
        .set('Idempotency-Key', randomUUID())
        .send(body())
        .then((response) => response);
      let waiting = false;
      for (let attempt = 0; attempt < 100 && !waiting; attempt++) {
        const [{ blocked }] = await db.query(
          `
          SELECT EXISTS(SELECT 1 FROM pg_stat_activity
            WHERE $1::int = ANY(pg_blocking_pids(pid)) AND query LIKE 'LOCK TABLE activity_tags%') AS blocked`,
          [pid],
        );
        waiting = blocked;
        if (!waiting) await new Promise((resolve) => setTimeout(resolve, 25));
      }
      await runner.commitTransaction();
      const result = await start;
      expect(waiting).toBe(true);
      expect(result.status).toBe(200);
      const [{ round_preference_snapshot: snapshot }] = await db.query(
        'SELECT round_preference_snapshot FROM recommendation_runs WHERE id = $1',
        [result.body.id],
      );
      expect(snapshot.preferences).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            participantId: memberParticipantId,
            tags: expect.arrayContaining([
              expect.objectContaining({
                level: 'avoid',
                source: 'profile_fallback',
              }),
            ]),
          }),
        ]),
      );
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
      await db.query('DELETE FROM user_preferences WHERE id = $1', [profileId]);
    }
  });

  it('keeps a run current when profile fallback changes after its snapshot', async () => {
    const authorization = `Bearer ${await token()}`;
    const base = `/api/v1/meetups/${meetupId}`;
    const profileId = randomUUID();
    beforeRouteResponse = async () => {
      beforeRouteResponse = undefined;
      await db.transaction(async (manager) => {
        await manager.query(
          'INSERT INTO user_preferences (id, user_id, updated_at) VALUES ($1, $2, NOW())',
          [profileId, memberId],
        );
        await manager.query(
          "INSERT INTO user_preference_tags (user_preference_id, activity_tag_id, level, created_at) VALUES ($1, 5, 'avoid', NOW())",
          [profileId],
        );
      });
    };
    try {
      const response = await request(app.getHttpServer())
        .post(`${base}/recommendation-runs`)
        .set('Authorization', authorization)
        .set('Idempotency-Key', randomUUID())
        .send(body())
        .expect(200);
      expect(response.body.contextStatus).toBe('CURRENT_CONTEXT');
    } finally {
      beforeRouteResponse = undefined;
      await db.query('DELETE FROM user_preferences WHERE id = $1', [profileId]);
    }
  });

  it('keeps snapshot results as history when a member leaves and rejoins during provider work', async () => {
    googleMode = 'success';
    const authorization = `Bearer ${await token()}`;
    const base = `/api/v1/meetups/${meetupId}`;
    const [original] = await db.query(
      'SELECT joined_at FROM meetup_participants WHERE id = $1',
      [memberParticipantId],
    );
    beforeRouteResponse = async () => {
      beforeRouteResponse = undefined;
      // The same participant ID is reused when a person rejoins a meetup.
      await db.transaction(async (manager) => {
        await manager.query(
          'SELECT id FROM meetup_sessions WHERE id = $1 FOR UPDATE',
          [meetupId],
        );
        await manager.query(
          "UPDATE meetup_participants SET status = 'left', left_at = NOW() WHERE id = $1",
          [memberParticipantId],
        );
        await manager.query(
          "UPDATE meetup_participants SET status = 'accepted', joined_at = NOW(), left_at = NULL WHERE id = $1",
          [memberParticipantId],
        );
      });
    };
    try {
      const run = await request(app.getHttpServer())
        .post(`${base}/recommendation-runs`)
        .set('Authorization', authorization)
        .set('Idempotency-Key', randomUUID())
        .send(body())
        .expect(200);
      expect(run.body).toMatchObject({
        status: 'COMPLETED',
        contextStatus: 'STALE_CONTEXT',
      });
      await db.query(
        'UPDATE recommendation_runs SET preference_round = NULL, round_preference_snapshot = NULL WHERE id = $1',
        [run.body.id],
      );
      await request(app.getHttpServer())
        .get(`${base}/recommendation-runs/${run.body.id}`)
        .set('Authorization', authorization)
        .expect(200)
        .expect(({ body: legacy }) => {
          expect(legacy).toMatchObject({
            preferenceRound: null,
            contextStatus: 'STALE_CONTEXT',
          });
        });
      const [place] = await db.query(
        'SELECT id FROM recommendation_places WHERE run_id = $1 LIMIT 1',
        [run.body.id],
      );
      const vote = await request(app.getHttpServer())
        .put(`${base}/recommendation-runs/${run.body.id}/vote`)
        .set('Authorization', authorization)
        .send({ recommendationPlaceId: place.id })
        .expect(409);
      expect(vote.body.code).toBe('RECOMMENDATION_STALE_CONTEXT');
      const finalize = await request(app.getHttpServer())
        .post(`${base}/recommendation-runs/${run.body.id}/finalize`)
        .set('Authorization', authorization)
        .send({ recommendationPlaceId: place.id })
        .expect(409);
      expect(finalize.body.code).toBe('RECOMMENDATION_STALE_CONTEXT');
    } finally {
      beforeRouteResponse = undefined;
      await db.query(
        'UPDATE meetup_participants SET joined_at = $2 WHERE id = $1',
        [memberParticipantId, original.joined_at],
      );
    }
  });

  it('rechecks membership after vote and finalize wait for a concurrent meetup write', async () => {
    const authorization = `Bearer ${await token()}`;
    const base = `/api/v1/meetups/${meetupId}`;
    const prior = await request(app.getHttpServer())
      .post(`${base}/recommendation-runs`)
      .set('Authorization', authorization)
      .set('Idempotency-Key', randomUUID())
      .send(body())
      .expect(200);
    const [place] = await db.query(
      'SELECT id FROM recommendation_places WHERE run_id = $1 ORDER BY rank LIMIT 1',
      [prior.body.id],
    );
    const writer = db.createQueryRunner();
    await writer.connect();
    await writer.startTransaction();
    try {
      await writer.query(
        'SELECT id FROM meetup_sessions WHERE id = $1 FOR UPDATE',
        [meetupId],
      );
      await writer.query(
        "UPDATE meetup_participants SET status = 'left', left_at = NOW() WHERE id = $1",
        [memberParticipantId],
      );
      const vote = request(app.getHttpServer())
        .put(`${base}/recommendation-runs/${prior.body.id}/vote`)
        .set('Authorization', authorization)
        .send({ recommendationPlaceId: place.id })
        .then((response) => response);
      const finalize = request(app.getHttpServer())
        .post(`${base}/recommendation-runs/${prior.body.id}/finalize`)
        .set('Authorization', authorization)
        .send({ recommendationPlaceId: place.id })
        .then((response) => response);
      const [{ pid }] = await writer.query('SELECT pg_backend_pid() AS pid');
      let blocked = false;
      for (let attempt = 0; attempt < 100 && !blocked; attempt++) {
        const [{ count }] = await db.query(
          `
          WITH RECURSIVE waiters(pid) AS (
            SELECT $1::int
            UNION
            SELECT activity.pid FROM pg_stat_activity activity
            JOIN waiters ON waiters.pid = ANY (pg_blocking_pids(activity.pid))
            WHERE activity.datname = current_database()
          )
          SELECT count(*)::int AS count FROM waiters WHERE pid <> $1
        `,
          [pid],
        );
        blocked = count >= 2;
        if (!blocked) await new Promise((resolve) => setTimeout(resolve, 25));
      }
      await writer.commitTransaction();
      const responses = await Promise.all([vote, finalize]);
      for (const response of responses) {
        expect(response.status).toBe(409);
        expect(response.body.code).toBe('RECOMMENDATION_STALE_CONTEXT');
      }
      expect(blocked).toBe(true);
    } finally {
      if (writer.isTransactionActive) await writer.rollbackTransaction();
      await writer.release();
      await db.query(
        "UPDATE meetup_participants SET status = 'accepted', left_at = NULL WHERE id = $1",
        [memberParticipantId],
      );
    }
  });

  it('POST persists a completed run, retry is idempotent, and GET returns it', async () => {
    googleMode = 'success';
    const authorization = `Bearer ${await token()}`;
    const requestId = randomUUID();
    const created = await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', authorization)
      .set('Idempotency-Key', requestId)
      .send(body())
      .expect(200);
    const createdBody = created.body as RecommendationRunHttpBody;
    expect(createdBody).toMatchObject({
      meetupId,
      requestId,
      status: 'COMPLETED',
      effectiveK: 1,
      warnings: ['RESULT_COUNT_BELOW_REQUESTED_K'],
      routeBatchCount: 1,
      routeElementCount: 2,
      contextStatus: 'CURRENT_CONTEXT',
    });
    expect(createdBody.results).toHaveLength(1);
    expect(createdBody.results[0]).toMatchObject({ rank: 1 });
    expect(Number.isFinite(createdBody.results[0].avgEtaSeconds)).toBe(true);
    expect(createdBody.results[0]).not.toHaveProperty('groupUtility');
    expect(createdBody.results[0]).not.toHaveProperty(
      'candidateLeastMiseryUtility',
    );
    expect(
      await db.query(
        'SELECT count(*)::int AS count FROM recommendation_member_features WHERE run_id = $1',
        [createdBody.id],
      ),
    ).toEqual([{ count: 2 }]);

    const retried = await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', authorization)
      .set('Idempotency-Key', requestId)
      .send(body())
      .expect(200);
    const retriedBody = retried.body as RecommendationRunHttpBody;
    expect(retriedBody.id).toBe(createdBody.id);
    expect(retriedBody.results).toEqual(createdBody.results);
    expect(retriedBody.algorithmVersion).toBe(createdBody.algorithmVersion);
    expect(retriedBody.configVersion).toBe(createdBody.configVersion);
    expect(retriedBody.featureSchemaVersion).toBe(
      createdBody.featureSchemaVersion,
    );
    expect(
      await db.query(
        'SELECT count(*)::int AS count FROM recommendation_runs WHERE meetup_id = $1 AND request_id = $2',
        [meetupId, requestId],
      ),
    ).toEqual([{ count: 1 }]);
    expect(
      await db.query(
        `SELECT
           (SELECT count(*)::int FROM recommendation_candidates WHERE run_id = $1) AS candidates,
           (SELECT count(*)::int FROM recommendation_member_features WHERE run_id = $1) AS features,
           (SELECT count(*)::int FROM recommendation_places WHERE run_id = $1) AS places,
           (SELECT count(*)::int FROM outbox_events WHERE event_name = 'RecommendationReady.v1' AND payload->>'runId' = $1::text) AS events`,
        [createdBody.id],
      ),
    ).toEqual([{ candidates: 1, features: 2, places: 1, events: 1 }]);

    const fetched = await request(app.getHttpServer())
      .get(`/api/v1/meetups/${meetupId}/recommendation-runs/${createdBody.id}`)
      .set('Authorization', authorization)
      .expect(200);
    expect(fetched.body).toEqual(retriedBody);

    const aiExplanation = await request(app.getHttpServer())
      .get(
        `/api/v1/meetups/${meetupId}/recommendation-runs/${createdBody.id}/ai-explanations`,
      )
      .set('Authorization', authorization)
      .expect(200);
    expect(aiExplanation.body).toMatchObject({
      runId: createdBody.id,
      items: [
        {
          rank: createdBody.results[0]?.rank,
          explanation: { source: 'rule_fallback' },
        },
      ],
    });
    expect(JSON.stringify(aiExplanation.body)).not.toMatch(
      /latitude|longitude|memberFeatures|email|token/i,
    );
    expect(aiExplanation.body.items[0].explanation.text).not.toMatch(
      /FAIR_PARETO_RANKED|groupUtility|avgEtaSeconds|seconds/i,
    );
    const localizedAi = await request(app.getHttpServer())
      .get(
        `/api/v1/meetups/${meetupId}/recommendation-runs/${createdBody.id}/ai-explanations?locale=vi`,
      )
      .set('Authorization', authorization)
      .set('Accept-Language', 'en-US')
      .expect(200);
    expect(localizedAi.body.items[0].explanation).toMatchObject({
      source: 'rule_fallback',
      text: expect.stringMatching(/đến đây|địa điểm|giờ hẹn|phút/i),
    });
    expect(Object.keys(localizedAi.body.items[0].explanation).sort()).toEqual(
      ['factKeys', 'source', 'text'],
    );
    const afterAi = await request(app.getHttpServer())
      .get(`/api/v1/meetups/${meetupId}/recommendation-runs/${createdBody.id}`)
      .set('Authorization', authorization)
      .expect(200);
    expect(afterAi.body).toEqual(fetched.body);
    await request(app.getHttpServer())
      .get(
        `/api/v1/meetups/${meetupId}/recommendation-runs/${createdBody.id}/ai-explanations`,
      )
      .set(
        'Authorization',
        `Bearer ${await token(outsiderId, outsiderSessionId)}`,
      )
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', authorization)
      .set('Idempotency-Key', requestId)
      .send({ ...body(), topK: 3 })
      .expect(409)
      .expect(({ body: error }) => {
        expect(error).toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
      });
  });

  it('returns shared ETAs but only the requesting accepted member feature', async () => {
    googleMode = 'success';
    const created = await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', `Bearer ${await token()}`)
      .set('Idempotency-Key', randomUUID())
      .send(body())
      .expect(200);
    const run = created.body as RecommendationRunHttpBody;

    const organizer = await request(app.getHttpServer())
      .get(`/api/v1/meetups/${meetupId}/recommendation-runs/${run.id}`)
      .set('Authorization', `Bearer ${await token()}`)
      .expect(200);
    const member = await request(app.getHttpServer())
      .get(`/api/v1/meetups/${meetupId}/recommendation-runs/${run.id}`)
      .set('Authorization', `Bearer ${await token(memberId, memberSessionId)}`)
      .expect(200);

    const organizerResult = (organizer.body as RecommendationRunHttpBody)
      .results[0];
    const memberResult = (member.body as RecommendationRunHttpBody).results[0];
    expect(memberResult.memberEtas).toEqual(organizerResult.memberEtas);
    expect(organizerResult.viewerFeature.participantId).toBe(
      actorParticipantId,
    );
    expect(memberResult.viewerFeature.participantId).toBe(memberParticipantId);
    expect(organizerResult).not.toHaveProperty('groupUtility');
    expect(memberResult).not.toHaveProperty('groupUtility');
    expect(JSON.stringify(memberResult.viewerFeature)).not.toContain(
      actorParticipantId,
    );
    await request(app.getHttpServer())
      .get(`/api/v1/meetups/${meetupId}/recommendation-runs/${run.id}`)
      .set(
        'Authorization',
        `Bearer ${await token(outsiderId, outsiderSessionId)}`,
      )
      .expect(403)
      .expect(({ body: error }) =>
        expect(error).toMatchObject({ code: 'RECOMMENDATION_RUN_FORBIDDEN' }),
      );
  });

  it('keeps the same persisted viewer-aware result after vote/finalize without recomputing a run', async () => {
    googleMode = 'success';
    const created = await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', `Bearer ${await token()}`)
      .set('Idempotency-Key', randomUUID())
      .send(body())
      .expect(200);
    const run = created.body as RecommendationRunHttpBody;
    const placeId = await db.query<Array<{ id: string }>>(
      `SELECT id FROM recommendation_places WHERE run_id = $1 ORDER BY rank ASC LIMIT 1`,
      [run.id],
    );
    const recommendationPlaceId = placeId[0]?.id;
    if (!recommendationPlaceId) {
      throw new Error('Expected a persisted recommendation place');
    }
    const reader = new TypeOrmRecommendationVotingReader(
      db.getRepository(RecommendationRunEntity),
      db.getRepository(RecommendationPlaceEntity),
    );
    const voting = new TypeOrmMeetupVotingUnitOfWork(db);
    const cast = new CastMeetupVoteUseCase(voting, reader);
    await cast.execute(actorId, meetupId, run.id, recommendationPlaceId);
    await cast.execute(memberId, meetupId, run.id, recommendationPlaceId);
    await new FinalizeMeetupUseCase(
      voting,
      reader,
      new VoteWinnerDomainService(),
    ).execute(actorId, meetupId, run.id);
    const countsBefore = await db.query<
      Array<{ runs: number; features: number }>
    >(
      `SELECT
         (SELECT count(*)::int FROM recommendation_runs WHERE id = $1) AS runs,
         (SELECT count(*)::int FROM recommendation_member_features WHERE run_id = $1) AS features`,
      [run.id],
    );
    const [organizer, member] = await Promise.all([
      request(app.getHttpServer())
        .get(`/api/v1/meetups/${meetupId}/recommendation-runs/${run.id}`)
        .set('Authorization', `Bearer ${await token()}`)
        .expect(200),
      request(app.getHttpServer())
        .get(`/api/v1/meetups/${meetupId}/recommendation-runs/${run.id}`)
        .set(
          'Authorization',
          `Bearer ${await token(memberId, memberSessionId)}`,
        )
        .expect(200),
    ]);
    const organizerBody = organizer.body as RecommendationRunHttpBody;
    const memberBody = member.body as RecommendationRunHttpBody;
    expect(organizerBody.id).toBe(run.id);
    expect(memberBody.id).toBe(run.id);
    expect(organizerBody.results.map((result) => result.memberEtas)).toEqual(
      memberBody.results.map((result) => result.memberEtas),
    );
    expect(organizerBody.results[0]?.viewerFeature?.participantId).toBe(
      actorParticipantId,
    );
    expect(memberBody.results[0]?.viewerFeature?.participantId).toBe(
      memberParticipantId,
    );
    await expect(
      db.query<Array<{ runs: number; features: number }>>(
        `SELECT
           (SELECT count(*)::int FROM recommendation_runs WHERE id = $1) AS runs,
           (SELECT count(*)::int FROM recommendation_member_features WHERE run_id = $1) AS features`,
        [run.id],
      ),
    ).resolves.toEqual(countsBefore);
    await db.query('DELETE FROM votes WHERE meetup_id = $1', [meetupId]);
    await db.query(
      `UPDATE meetup_sessions
       SET status = 'inviting',
           chosen_recommendation_place_id = NULL,
           chosen_run_id = NULL,
           chosen_by_id = NULL,
           chosen_at = NULL
       WHERE id = $1`,
      [meetupId],
    );
  });

  it('evaluates scheduled opening before Routes and persists temporal evidence', async () => {
    await db.query(
      'UPDATE meetup_sessions SET scheduled_at = $2 WHERE id = $1',
      [meetupId, '2030-01-01T19:00:00.000Z'],
    );
    googleMode = 'scheduledOpen';
    placeRequestBodies.length = 0;
    placeFieldMasks.length = 0;
    const created = await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', `Bearer ${await token()}`)
      .set('Idempotency-Key', randomUUID())
      .send(scheduledBody())
      .expect(200);
    const result = created.body as RecommendationRunHttpBody;

    expect(placeRequestBodies).not.toHaveLength(0);
    expect(placeRequestBodies.every((value) => !('openNow' in value))).toBe(
      true,
    );
    expect(placeFieldMasks[0]).toContain('places.currentOpeningHours');
    expect(placeFieldMasks[0]).toContain('places.regularOpeningHours');
    expect(placeFieldMasks[0]).toContain('places.utcOffsetMinutes');
    expect(result).toMatchObject({
      scheduledAtSnapshot: '2030-01-01T19:00:00.000Z',
      openingFilter: 'OPEN_AT_SCHEDULED_TIME',
      contextStatus: 'CURRENT_CONTEXT',
    });
    expect(result.warnings).toContain('OPENING_FROM_REGULAR_HOURS');
    expect(result.results[0]).toMatchObject({
      scheduledOpeningStatus: 'OPEN',
    });
    expect(result.results[0].memberEtas).toHaveLength(2);
    expect(
      result.results[0].memberEtas.every(
        (feature) => feature.etaSeconds === 1500,
      ),
    ).toBe(true);
    expect(result.results[0].memberEtas[0]).not.toHaveProperty(
      'recommendedDepartureAt',
    );
    const rows = await db.query<
      Array<{
        requested_at: Date;
        scheduled_at_snapshot: Date;
        opening_filter: string;
        scheduled_opening_status: string;
        opening_evidence: {
          evaluatorVersion: string;
          source: string;
        };
      }>
    >(
      `SELECT run.requested_at, run.scheduled_at_snapshot, run.opening_filter,
                candidate.scheduled_opening_status, candidate.opening_evidence
         FROM recommendation_runs run
         JOIN recommendation_candidates candidate ON candidate.run_id = run.id
         JOIN recommendation_member_features feature ON feature.run_id = run.id
         WHERE run.id = $1
         ORDER BY feature.participant_id`,
      [result.id],
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].opening_filter).toBe('OPEN_AT_SCHEDULED_TIME');
    expect(rows[0].scheduled_opening_status).toBe('OPEN');
    expect(rows[0].opening_evidence).toEqual({
      evaluatorVersion: 'scheduled-opening-evaluator-v1',
      source: 'REGULAR',
      evaluatedLocalDateTime: '2030-01-01T19:00',
      utcOffsetMinutes: 0,
      matchedPeriod: { open: { day: 0, hour: 0, minute: 0 } },
      fallbackToRegularHours: true,
    });
  });

  it('takes scheduledAt only from the meetup', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', `Bearer ${await token()}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        ...scheduledBody(),
        scheduledAt: '2040-01-01T12:00:00.000Z',
      })
      .expect(400)
      .expect(({ body: error }) =>
        expect(error).toMatchObject({ code: 'INVALID_INPUT' }),
      );

    await db.query(
      'UPDATE meetup_sessions SET scheduled_at = $2, invitation_deadline_at = $3 WHERE id = $1',
      [meetupId, '2030-01-02T00:10:00.000Z', '2029-12-31T00:00:00.000Z'],
    );
    googleMode = 'scheduledOpen';
    const created = await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', `Bearer ${await token()}`)
      .set('Idempotency-Key', randomUUID())
      .send(scheduledBody())
      .expect(200);
    const result = created.body as RecommendationRunHttpBody;

    expect(result.scheduledAtSnapshot).toBe('2030-01-02T00:10:00.000Z');
    expect(result.results[0].memberEtas.map((item) => item.etaSeconds)).toEqual(
      [1500, 1500],
    );
  });

  it('filters CLOSED before Routes and keeps UNKNOWN with a warning', async () => {
    await db.query(
      'UPDATE meetup_sessions SET scheduled_at = $2 WHERE id = $1',
      [meetupId, '2030-01-01T19:00:00.000Z'],
    );
    googleMode = 'scheduledClosed';
    const routesBeforeClosed = routeRequestCount;
    await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', `Bearer ${await token()}`)
      .set('Idempotency-Key', randomUUID())
      .send(scheduledBody())
      .expect(422)
      .expect(({ body: error }) =>
        expect(error).toMatchObject({ code: 'NO_ELIGIBLE_CANDIDATES' }),
      );
    expect(routeRequestCount).toBe(routesBeforeClosed);

    googleMode = 'scheduledUnknown';
    const unknown = await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', `Bearer ${await token()}`)
      .set('Idempotency-Key', randomUUID())
      .send(scheduledBody())
      .expect(200);
    const unknownBody = unknown.body as RecommendationRunHttpBody;
    expect(unknownBody.warnings).toEqual(
      expect.arrayContaining(['OPENING_STATUS_UNKNOWN']),
    );
    expect(unknownBody.results[0].scheduledOpeningStatus).toBe('UNKNOWN');
  });

  it('returns STALE_CONTEXT without mutating the snapshot and blocks decision guard', async () => {
    await db.query(
      'UPDATE meetup_sessions SET scheduled_at = $2 WHERE id = $1',
      [meetupId, '2030-01-01T19:00:00.000Z'],
    );
    googleMode = 'scheduledOpen';
    const created = await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', `Bearer ${await token()}`)
      .set('Idempotency-Key', randomUUID())
      .send(scheduledBody())
      .expect(200);
    const original = created.body as RecommendationRunHttpBody;
    const originalRanks = original.results.map((item) => item.rank);

    await db.query(
      'UPDATE meetup_sessions SET scheduled_at = $2 WHERE id = $1',
      [meetupId, '2030-01-01T20:00:00.000Z'],
    );
    const stale = await request(app.getHttpServer())
      .get(`/api/v1/meetups/${meetupId}/recommendation-runs/${original.id}`)
      .set('Authorization', `Bearer ${await token()}`)
      .expect(200);
    expect(stale.body).toMatchObject({
      id: original.id,
      contextStatus: 'STALE_CONTEXT',
      scheduledAtSnapshot: '2030-01-01T19:00:00.000Z',
    });
    expect(
      (stale.body as RecommendationRunHttpBody).results.map(
        (item) => item.rank,
      ),
    ).toEqual(originalRanks);
    await expect(
      app
        .get(RecommendationRunFreshnessGuard)
        .assertFreshForDecision(meetupId, original.id),
    ).rejects.toMatchObject({ code: 'RECOMMENDATION_STALE_CONTEXT' });
    expect(
      await db.query(
        'SELECT scheduled_at_snapshot, status FROM recommendation_runs WHERE id = $1',
        [original.id],
      ),
    ).toEqual([
      {
        scheduled_at_snapshot: new Date('2030-01-01T19:00:00.000Z'),
        status: 'COMPLETED',
      },
    ]);
  });

  it.each([
    ['empty', 'NO_ELIGIBLE_CANDIDATES', 422],
    ['failure', 'PLACE_SEARCH_UNAVAILABLE', 503],
    ['routeFailure', 'ROUTE_MATRIX_UNAVAILABLE', 503],
    ['noRoute', 'NO_ROUTABLE_CANDIDATES', 422],
  ] as const)(
    'persists terminal %s provider outcomes',
    async (mode, code, status) => {
      googleMode = mode;
      const requestId = randomUUID();
      await request(app.getHttpServer())
        .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
        .set('Authorization', `Bearer ${await token()}`)
        .set('Idempotency-Key', requestId)
        .send(body())
        .expect(status)
        .expect(({ body: error }) => expect(error).toMatchObject({ code }));
      expect(
        await db.query(
          'SELECT status, failure_code FROM recommendation_runs WHERE meetup_id = $1 AND request_id = $2',
          [meetupId, requestId],
        ),
      ).toEqual([{ status: 'FAILED', failure_code: code }]);
      const callsAfterFailure = placeRequestBodies.length;
      await request(app.getHttpServer())
        .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
        .set('Authorization', `Bearer ${await token()}`)
        .set('Idempotency-Key', requestId)
        .send(body())
        .expect(200)
        .expect(({ body: replay }) =>
          expect(replay).toMatchObject({
            status: 'FAILED',
            failureCode: code,
            requestId,
          }),
        );
      expect(placeRequestBodies).toHaveLength(callsAfterFailure);
    },
  );

  it('stores the full rank while returning only top-K with exact explanation facts', async () => {
    googleMode = 'multiple';
    const created = await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', `Bearer ${await token()}`)
      .set('Idempotency-Key', randomUUID())
      .send(body())
      .expect(200);
    const result = created.body as RecommendationRunHttpBody;
    expect(result.results).toHaveLength(2);
    expect(result.results.map((item) => item.rank)).toEqual([1, 2]);
    expect(result.results.every((item) => item.memberEtas.length === 2)).toBe(
      true,
    );
    for (const item of result.results) {
      expect(item.explanation.summaryCode).toBe('FAIR_PARETO_RANKED');
      expect(item.explanation.facts).toEqual(
        expect.arrayContaining([
          { key: 'rank', value: item.rank, unit: 'COUNT', source: 'ENGINE' },
          {
            key: 'avgEtaSeconds',
            value: item.avgEtaSeconds,
            unit: 'SECOND',
            source: 'ROUTES',
          },
          {
            key: 'maxEtaSeconds',
            value: item.maxEtaSeconds,
            unit: 'SECOND',
            source: 'ROUTES',
          },
        ]),
      );
    }
    expect(
      await db.query(
        'SELECT count(*)::int AS count FROM recommendation_places WHERE run_id = $1',
        [result.id],
      ),
    ).toEqual([{ count: 3 }]);
  });

  it('snapshots a preference PUT that acquired the meetup lock before start', async () => {
    googleMode = 'success';
    const authorization = `Bearer ${await token()}`;
    const base = `/api/v1/meetups/${meetupId}`;
    const draft = await request(app.getHttpServer())
      .post(`${base}/preferences/suggest`)
      .set('Authorization', authorization)
      .send({ message: 'Muon di cong vien' })
      .expect(200);
    const trigger = `pause_preference_${randomUUID().replaceAll('-', '')}`;
    const holder = db.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    const [{ pid }] = await holder.query('SELECT pg_backend_pid() AS pid');
    await holder.query('SELECT pg_advisory_xact_lock(173390, $1)', [pid]);
    await db.query(`CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM pg_advisory_xact_lock(173390, ${pid}); RETURN NEW; END; $$;
      CREATE TRIGGER ${trigger} BEFORE INSERT ON meetup_participant_preferences
      FOR EACH ROW EXECUTE FUNCTION ${trigger}();`);
    const waiters = async (atLeast: number) => {
      for (let attempt = 0; attempt < 100; attempt++) {
        const [{ count }] = await db.query(
          `
          WITH RECURSIVE blocked(pid) AS (
            SELECT $1::int
            UNION
            SELECT activity.pid FROM pg_stat_activity activity JOIN blocked
            ON blocked.pid = ANY(pg_blocking_pids(activity.pid))
            WHERE activity.datname = current_database()
          ) SELECT count(*)::int AS count FROM blocked WHERE pid <> $1`,
          [pid],
        );
        if (count >= atLeast) return true;
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
      return false;
    };
    const save = request(app.getHttpServer())
      .put(`${base}/preferences`)
      .set('Authorization', authorization)
      .send({
        preferences: draft.body.confirmation.preferences.map(
          (item: { activityTagId: number }) => ({ ...item, level: 'avoid' }),
        ),
        maxTravelSeconds: 900,
      })
      .then((response) => response);
    try {
      expect(await waiters(1)).toBe(true);
      const start = request(app.getHttpServer())
        .post(`${base}/recommendation-runs`)
        .set('Authorization', authorization)
        .set('Idempotency-Key', randomUUID())
        .send(body())
        .then((response) => response);
      const blocked = await waiters(2);
      await holder.commitTransaction();
      const [saved, started] = await Promise.all([save, start]);
      expect(blocked).toBe(true);
      expect(saved.status).toBe(200);
      expect(started.status).toBe(200);
      const [{ round_preference_snapshot: snapshot }] = await db.query(
        'SELECT round_preference_snapshot FROM recommendation_runs WHERE id = $1',
        [started.body.id],
      );
      expect(snapshot.preferences).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            maxTravelSeconds: 900,
            tags: expect.arrayContaining([
              { tagCode: 'park', level: 'avoid', source: 'meetup_input' },
            ]),
          }),
        ]),
      );
      expect(started.body).not.toHaveProperty('roundPreferenceSnapshot');
    } finally {
      if (holder.isTransactionActive) await holder.rollbackTransaction();
      await holder.release();
      await save;
      await db.query(
        `DROP TRIGGER ${trigger} ON meetup_participant_preferences; DROP FUNCTION ${trigger}();`,
      );
    }
  });

  it('serializes start, rejects an uncommitted AI draft while locked and preserves votes by run', async () => {
    googleMode = 'success';
    const authorization = `Bearer ${await token()}`;
    const base = `/api/v1/meetups/${meetupId}`;
    const key = randomUUID();
    const start = (id: string) =>
      request(app.getHttpServer())
        .post(`${base}/recommendation-runs`)
        .set('Authorization', authorization)
        .set('Idempotency-Key', id)
        .send(body());
    const draft = await request(app.getHttpServer())
      .post(`${base}/preferences/suggest`)
      .set('Authorization', authorization)
      .send({ message: 'Muon di cong vien' })
      .expect(200);
    const saveDraft = () =>
      request(app.getHttpServer())
        .put(`${base}/preferences`)
        .set('Authorization', authorization)
        .send(draft.body.confirmation);
    let during: Awaited<ReturnType<typeof start>>[] = [];
    beforeRouteResponse = async () => {
      beforeRouteResponse = undefined;
      during = await Promise.all([
        start(key),
        start(randomUUID()),
        saveDraft(),
        request(app.getHttpServer()).put(`${base}/preferences`)
          .set('Authorization', authorization).send({ preferences: [], maxTravelSeconds: 1200 }),

      ]);
    };
    const first = await start(key).expect(200);
    expect(during.map((response) => response.status)).toEqual([200, 409, 409, 409]);
    expect(during[0].body).toMatchObject({
      id: first.body.id,
      status: 'RUNNING',
    });
    expect(during[2].body.code).toBe('PREFERENCE_COLLECTION_CLOSED');
    expect(during[3].body.code).toBe('PREFERENCE_COLLECTION_CLOSED');
    const vote = async (runId: string) => {
      const [place] = await db.query(
        'SELECT id FROM recommendation_places WHERE run_id = $1 LIMIT 1',
        [runId],
      );
      await request(app.getHttpServer())
        .put(`${base}/recommendation-runs/${runId}/vote`)
        .set('Authorization', authorization)
        .send({ recommendationPlaceId: place.id })
        .expect(200);
    };
    await vote(first.body.id);
    await request(app.getHttpServer())
      .post(`${base}/preference-collection/reopen`)
      .set('Authorization', authorization)
      .send({ expectedRound: first.body.preferenceRound })
      .expect(200);
    await saveDraft()
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('PREFERENCE_DRAFT_STALE'));
    const second = await start(randomUUID()).expect(200);
    await vote(second.body.id);
    expect(
      await db.query(
        'SELECT run_id FROM votes WHERE run_id = ANY($1::uuid[])',
        [[first.body.id, second.body.id]],
      ),
    ).toEqual(
      expect.arrayContaining([
        { run_id: first.body.id },
        { run_id: second.body.id },
      ]),
    );
    const rollback = db.createQueryRunner();
    await rollback.connect();
    await rollback.startTransaction();
    try {
      await expect(
        new PreferenceCollectionRounds1792330000000().down(rollback),
      ).rejects.toMatchObject({ driverError: { code: '23505' } });
    } finally {
      await rollback.rollbackTransaction();
      await rollback.release();
    }
    expect(
      await db.query(
        'SELECT COUNT(*)::int AS count FROM votes WHERE run_id = ANY($1::uuid[])',
        [[first.body.id, second.body.id]],
      ),
    ).toEqual([{ count: 2 }]);
  });

  it('rolls back the collection lock and outbox when the run reservation fails', async () => {
    const authorization = `Bearer ${await token()}`;
    const base = `/api/v1/meetups/${meetupId}`;
    const key = randomUUID();
    const trigger = `reject_reservation_${randomUUID().replaceAll('-', '')}`;
    const start = () =>
      request(app.getHttpServer())
        .post(`${base}/recommendation-runs`)
        .set('Authorization', authorization)
        .set('Idempotency-Key', key)
        .send(body());
    await db.query(`CREATE FUNCTION ${trigger}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.request_id = '${key}'::uuid THEN RAISE EXCEPTION 'injected reservation failure'; END IF;
      RETURN NEW; END; $$;
      CREATE TRIGGER ${trigger} BEFORE INSERT ON recommendation_runs FOR EACH ROW EXECUTE FUNCTION ${trigger}();`);
    const events = () =>
      db.query(
        "SELECT payload, destination, recipient_ids FROM outbox_events WHERE event_name = 'PreferenceCollectionChanged.v1' AND payload->>'meetupId' = $1 ORDER BY created_at",
        [meetupId],
      );
    try {
      const before = await events();
      await start().expect(500);
      expect(await events()).toEqual(before);
      expect(
        await db.query(
          'SELECT id FROM recommendation_runs WHERE request_id = $1',
          [key],
        ),
      ).toEqual([]);
      await request(app.getHttpServer())
        .get(base)
        .set('Authorization', authorization)
        .expect(200)
        .expect(({ body: detail }) =>
          expect(detail).toMatchObject({
            preferenceCollectionStatus: 'COLLECTING',
            activeRecommendationRunId: null,
          }),
        );
    } finally {
      await db.query(
        `DROP TRIGGER ${trigger} ON recommendation_runs; DROP FUNCTION ${trigger}();`,
      );
    }
    googleMode = 'success';
    const before = (await events()).length;
    const run = await start().expect(200);
    const event = (await events()).at(-1);
    expect(await events()).toHaveLength(before + 1);
    expect(event.destination).toBe('realtime');
    expect(event.recipient_ids).toEqual(
      expect.arrayContaining([actorId, memberId]),
    );
    expect(Object.keys(event.payload).sort()).toEqual([
      'eventId',
      'eventName',
      'meetupId',
      'occurredAt',
    ]);
    await request(app.getHttpServer())
      .get(base)
      .set('Authorization', authorization)
      .expect(200)
      .expect(({ body: detail }) =>
        expect(detail).toMatchObject({
          preferenceCollectionStatus: 'LOCKED',
          activeRecommendationRunId: run.body.id,
        }),
      );
    const otherMember = `Bearer ${await token(memberId, memberSessionId)}`;
    await request(app.getHttpServer())
      .post(`${base}/preference-collection/reopen`)
      .set('Authorization', otherMember)
      .send({ expectedRound: run.body.preferenceRound })
      .expect(403);
  });

  it('recovers a committed run after its backend process exits before responding', async () => {
    const authorization = `Bearer ${await token()}`;
    const base = `/api/v1/meetups/${meetupId}`;
    const key = randomUUID();
    const child = fork(
      resolve(__dirname, 'support', 'recommendation-crash-server.ts'),
      {
        execArgv: ['-r', 'ts-node/register/transpile-only'],
        env: { ...process.env },
        stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
      },
    );
    let errorOutput = '';
    child.stderr?.on('data', (chunk: Buffer) => {
      errorOutput += chunk.toString();
    });
    const exited = once(child, 'exit');
    const nextMessage = () =>
      Promise.race([
        once(child, 'message', { signal: AbortSignal.timeout(20_000) }).then(
          ([message]) => message,
        ),
        exited.then(() => {
          throw new Error(`Crash fixture exited: ${errorOutput}`);
        }),
      ]);
    try {
      const { port } = await nextMessage();
      const provider = nextMessage();
      const received = fetch(
        `http://127.0.0.1:${port}${base}/recommendation-runs`,
        {
          method: 'POST',
          headers: {
            Authorization: authorization,
            'Idempotency-Key': key,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(body()),
        },
      ).then(
        async (response) => ({
          status: response.status,
          body: await response.text(),
        }),
        () => null,
      );
      const phase = await Promise.race([
        provider,
        received.then((response) => {
          throw new Error(
            `Run did not reach the provider: ${JSON.stringify(response)}`,
          );
        }),
      ]);
      expect(phase).toEqual({ phase: 'provider' });
      const [run] = await db.query(
        'SELECT id, status FROM recommendation_runs WHERE request_id = $1',
        [key],
      );
      expect(run.status).toBe('RUNNING');
      child.kill('SIGKILL');
      await exited;
      expect(await received).toBeNull();
      await db.query(
        "UPDATE recommendation_runs SET created_at = NOW() - interval '3 minutes' WHERE id = $1",
        [run.id],
      );
      await request(app.getHttpServer())
        .post(`${base}/recommendation-runs`)
        .set('Authorization', authorization)
        .set('Idempotency-Key', key)
        .send(body())
        .expect(200)
        .expect(({ body: replay }) =>
          expect(replay).toMatchObject({
            id: run.id,
            status: 'FAILED',
            failureCode: 'RECOMMENDATION_RUN_TIMEOUT',
          }),
        );
      expect(
        await db.query(
          'SELECT id FROM recommendation_runs WHERE request_id = $1',
          [key],
        ),
      ).toEqual([{ id: run.id }]);
    } finally {
      if (child.exitCode === null && child.signalCode === null)
        child.kill('SIGKILL');
      await exited;
    }
  }, 60_000);

  it('recovers an expired RUNNING run on read and fences the late completion', async () => {
    googleMode = 'success';
    const authorization = `Bearer ${await token()}`;
    const base = `/api/v1/meetups/${meetupId}`;
    const key = randomUUID();
    let recovered: Record<string, unknown> | undefined;
    beforeRouteResponse = async () => {
      beforeRouteResponse = undefined;
      await db.query(
        "UPDATE recommendation_runs SET created_at = NOW() - interval '3 minutes' WHERE request_id = $1",
        [key],
      );
      const [run] = await db.query(
        'SELECT id FROM recommendation_runs WHERE request_id = $1',
        [key],
      );
      const response = await request(app.getHttpServer())
        .get(`${base}/recommendation-runs/${run.id}`)
        .set('Authorization', authorization);
      recovered = response.body;
    };
    await request(app.getHttpServer())
      .post(`${base}/recommendation-runs`)
      .set('Authorization', authorization)
      .set('Idempotency-Key', key)
      .send(body())
      .expect(503);
    expect(recovered).toMatchObject({
      status: 'FAILED',
      failureCode: 'RECOMMENDATION_RUN_TIMEOUT',
    });
    expect(
      await db.query(
        'SELECT preference_collection_status, active_recommendation_run_id FROM meetup_sessions WHERE id = $1',
        [meetupId],
      ),
    ).toEqual([
      {
        preference_collection_status: 'COLLECTING',
        active_recommendation_run_id: null,
      },
    ]);
    expect(
      await db.query(
        'SELECT 1 FROM recommendation_candidates WHERE run_id = $1',
        [recovered!.id],
      ),
    ).toEqual([]);
  });

  it('returns the existing RUNNING run on retry', async () => {
    googleMode = 'success';
    const authorization = `Bearer ${await token()}`;
    const requestId = randomUUID();
    const created = await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', authorization)
      .set('Idempotency-Key', requestId)
      .send(body())
      .expect(200);
    const createdBody = created.body as RecommendationRunHttpBody;
    await db.query(
      "UPDATE recommendation_runs SET status = 'RUNNING' WHERE id = $1",
      [createdBody.id],
    );
    try {
      await request(app.getHttpServer())
        .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
        .set('Authorization', authorization)
        .set('Idempotency-Key', requestId)
        .send(body())
        .expect(200)
        .expect(({ body }) =>
          expect(body).toMatchObject({ id: createdBody.id, status: 'RUNNING' }),
        );
    } finally {
      await db.query(
        "UPDATE recommendation_runs SET status = 'COMPLETED' WHERE id = $1",
        [createdBody.id],
      );
    }
  });

  it('rolls back snapshots and returns no success when completion transition fails', async () => {
    const functionName = `reject_completion_${randomUUID().replaceAll('-', '')}`;
    await db.query(`
      CREATE FUNCTION ${functionName}() RETURNS trigger AS $$
      BEGIN
        IF NEW.status = 'COMPLETED' THEN
          RAISE EXCEPTION 'injected completion transition failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER ${functionName}
      BEFORE UPDATE ON recommendation_runs
      FOR EACH ROW EXECUTE FUNCTION ${functionName}();
    `);
    const requestId = randomUUID();
    try {
      googleMode = 'success';
      await request(app.getHttpServer())
        .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
        .set('Authorization', `Bearer ${await token()}`)
        .set('Idempotency-Key', requestId)
        .send(body())
        .expect(503);
    } finally {
      await db.query(`DROP TRIGGER ${functionName} ON recommendation_runs`);
      await db.query(`DROP FUNCTION ${functionName}()`);
    }
    const rows = await db.query<Array<{ id: string; status: string }>>(
      'SELECT id, status FROM recommendation_runs WHERE request_id = $1',
      [requestId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe('FAILED');
    expect(
      await db.query(
        `SELECT
           (SELECT count(*)::int FROM recommendation_candidates WHERE run_id = $1) AS candidates,
           (SELECT count(*)::int FROM recommendation_member_features WHERE run_id = $1) AS features,
           (SELECT count(*)::int FROM recommendation_places WHERE run_id = $1) AS places,
           (SELECT count(*)::int FROM outbox_events WHERE payload->>'runId' = $1::text) AS events`,
        [rows[0].id],
      ),
    ).toEqual([{ candidates: 0, features: 0, places: 0, events: 0 }]);
  });

  it('returns the documented validation error without creating a run', async () => {
    const requestId = randomUUID();
    await request(app.getHttpServer())
      .post(`/api/v1/meetups/${meetupId}/recommendation-runs`)
      .set('Authorization', `Bearer ${await token()}`)
      .set('Idempotency-Key', requestId)
      .send({ ...body(), filters: { ...body().filters, radiusMeters: 10_001 } })
      .expect(400)
      .expect(({ body: error }) =>
        expect(error).toMatchObject({ code: 'INVALID_INPUT' }),
      );
    expect(
      await db.query(
        'SELECT count(*)::int AS count FROM recommendation_runs WHERE request_id = $1',
        [requestId],
      ),
    ).toEqual([{ count: 0 }]);
  });

});
