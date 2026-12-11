import { OpenMeteoWeatherAdapter } from './infrastructure/adapters/open-meteo-weather.adapter';
import type { ProviderBudgetPolicy } from './application/services/provider-accounting';
import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { LocationsModule } from '../locations/locations.module';
import { MeetupLocationReader } from '../locations/application/public/meetup-location-reader';
import { MeetupsModule } from '../meetups/meetups.module';
import { MeetupCandidateSearchReader } from '../meetups/application/public/meetup-candidate-search-reader';
import { MeetupPreferenceRounds } from '../meetups/application/public/meetup-preference-rounds';
import { RecommendationRoundService } from './application/services/recommendation-round.service';
import { MeetupPreferenceReader } from '../meetups/application/public/meetup-preference-reader';
import { MeetupScheduleReader } from '../meetups/application/public/meetup-schedule-reader';
import {
  MEETUP_CANDIDATE_SEARCH,
  type MeetupCandidateSearchPort,
} from './application/ports/meetup-candidate-search.port';
import {
  MEETUP_LOCATION,
  type MeetupLocationPort,
} from './application/ports/meetup-location.port';
import {
  PLACE_SEARCH,
  type PlaceSearchPort,
} from './application/ports/place-search.port';
import { FindPlaceCandidatesUseCase } from './application/use-cases/find-place-candidates.use-case';
import { CreateRecommendationRunUseCase } from './application/use-cases/create-recommendation-run.use-case';
import { GetRecommendationRunUseCase } from './application/use-cases/get-recommendation-run.use-case';
import { RecommendationContextBuilder } from './application/services/recommendation-context.builder';
import type { RecommendationSearchPolicy } from './application/recommendation-config';
import { CandidateGenerator } from './application/services/candidate-generator';
import { recommendationConfigForEnvironment } from './application/recommendation-config';
import {
  RECOMMENDATION_RUN_STORE,
  type RecommendationRunStore,
} from './application/ports/recommendation-run-store.port';
import { GooglePlacesAdapter } from './infrastructure/adapters/google-places.adapter';
import { LocationsMeetupLocationAdapter } from './infrastructure/adapters/locations-meetup-location.adapter';
import { MeetupsCandidateSearchAdapter } from './infrastructure/adapters/meetups-candidate-search.adapter';
import { RecommendationsController } from './presentation/http/recommendations.controller';
import { RecommendationRunEntity } from './infrastructure/persistence/typeorm/entities/recommendation-run.typeorm-entity';
import { RecommendationCandidateEntity } from './infrastructure/persistence/typeorm/entities/recommendation-candidate.typeorm-entity';
import { TypeOrmRecommendationRunRepository } from './infrastructure/persistence/typeorm/typeorm-recommendation-run.repository';
import {
  MEETUP_PREFERENCE,
  type MeetupPreferencePort,
} from './application/ports/meetup-preference.port';
import {
  ROUTE_MATRIX,
  type RouteMatrixPort,
} from './application/ports/route-matrix.port';
import { MeetupsPreferenceAdapter } from './infrastructure/adapters/meetups-preference.adapter';
import { GoogleRoutesAdapter } from './infrastructure/adapters/google-routes.adapter';
import { RouteBatchPlanner } from './application/services/route-batch-planner';
import { RouteMatrixService } from './application/services/route-matrix.service';
import { MemberUtilityService } from './application/services/member-utility.service';
import { GroupRankerService } from './application/services/group-ranker.service';
import { RecommendationMemberFeatureEntity } from './infrastructure/persistence/typeorm/entities/recommendation-member-feature.typeorm-entity';
import { FeatureBuilder } from './application/services/feature-builder';
import { ScheduledOpeningEvaluator } from './application/services/scheduled-opening.evaluator';
import {
  MEETUP_SCHEDULE,
  type MeetupSchedulePort,
} from './application/ports/meetup-schedule.port';
import { MeetupsScheduleAdapter } from './infrastructure/adapters/meetups-schedule.adapter';
import { RecommendationRunFreshnessGuard } from './application/public/recommendation-run-freshness.guard';
import { RecommendationPlaceEntity } from './infrastructure/persistence/typeorm/entities/recommendation-place.typeorm-entity';
import { ExplanationBuilder } from './application/services/explanation-builder';
import { OutboxEventTypeOrmEntity } from '../../infrastructure/outbox/persistence/outbox-event.typeorm-entity';
import { FavoritePlaceEntity } from './infrastructure/persistence/typeorm/entities/favorite-place.typeorm-entity';
import { TypeOrmFavoritePlaceStore } from './infrastructure/persistence/typeorm/typeorm-favorite-place-store';
import { FAVORITE_PLACE_STORE } from './application/ports/favorite-place-store.port';
import type { FavoritePlaceStore } from './application/ports/favorite-place-store.port';
import { AddFavoritePlaceUseCase } from './application/use-cases/add-favorite-place.use-case';
import { ListFavoritePlacesUseCase } from './application/use-cases/list-favorite-places.use-case';
import { RemoveFavoritePlaceUseCase } from './application/use-cases/remove-favorite-place.use-case';
import { FavoritePlacesController } from './presentation/http/favorite-places.controller';
import { MeetupMembershipReader } from '../meetups/application/public/meetup-membership-reader';
import { MeetupVoteReader } from '../meetups/application/public/meetup-vote-reader';
import { RecommendationImpressionEntity } from './infrastructure/persistence/typeorm/entities/recommendation-impression.typeorm-entity';
import { RecommendationFeedbackEventEntity } from './infrastructure/persistence/typeorm/entities/recommendation-feedback-event.typeorm-entity';
import { RecordRecommendationFeedbackUseCase } from './application/use-cases/record-recommendation-feedback.use-case';
import { ReplayRecommendationRunUseCase } from './application/use-cases/replay-recommendation-run.use-case';
import { RecommendationObservabilityService } from './application/services/recommendation-observability.service';
import {
  RECOMMENDATION_FEEDBACK_LEDGER,
  type RecommendationFeedbackLedger,
} from './application/ports/recommendation-feedback-ledger.port';
import { TypeOrmRecommendationFeedbackLedger } from './infrastructure/persistence/typeorm/typeorm-recommendation-feedback-ledger';
import {
  RECOMMENDATION_SNAPSHOT_RETENTION,
  type RecommendationSnapshotRetentionPort,
} from './application/ports/recommendation-snapshot-retention.port';
import { TypeOrmRecommendationSnapshotRetention } from './infrastructure/persistence/typeorm/typeorm-recommendation-snapshot-retention';
import { RunRecommendationSnapshotRetentionUseCase } from './application/use-cases/run-recommendation-snapshot-retention.use-case';
import { RecommendationSnapshotRetentionJob } from './infrastructure/workers/recommendation-snapshot-retention.job';
import {
  AI_EXPLANATION_CACHE,
  AI_EXPLANATION_PROVIDER,
  type AiExplanationCache,
  type AiExplanationProvider,
} from './application/ports/ai-explanation.port';
import { AiExplanationService } from './application/services/ai-explanation.service';
import {
  AiExplanationPromptBuilder,
  type AiExplanationPromptVersion,
} from './application/services/ai-explanation-prompt.builder';
import { GetAiExplanationsUseCase } from './application/use-cases/get-ai-explanations.use-case';
import { RedisAiExplanationCache } from './infrastructure/adapters/redis-ai-explanation-cache';
import { GeminiAiExplanationAdapter } from './infrastructure/adapters/gemini-ai-explanation.adapter';

@Module({
  imports: [
    MeetupsModule,
    LocationsModule,
    TypeOrmModule.forFeature([
      RecommendationRunEntity,
      RecommendationCandidateEntity,
      RecommendationMemberFeatureEntity,
      RecommendationPlaceEntity,
      OutboxEventTypeOrmEntity,
      FavoritePlaceEntity,
      RecommendationImpressionEntity,
      RecommendationFeedbackEventEntity,
    ]),
  ],
  controllers: [RecommendationsController, FavoritePlacesController],
  providers: [
    {
      provide: RecommendationRoundService,
      useFactory: (
        rounds: MeetupPreferenceRounds,
        store: RecommendationRunStore,
      ) => new RecommendationRoundService(rounds, store),
      inject: [MeetupPreferenceRounds, RECOMMENDATION_RUN_STORE],
    },
    RedisAiExplanationCache,
    { provide: AI_EXPLANATION_CACHE, useExisting: RedisAiExplanationCache },
    {
      provide: AI_EXPLANATION_PROVIDER,
      useFactory: (config: ConfigService) =>
        new GeminiAiExplanationAdapter(
          config.get<string>('aiExplanation.geminiApiKey') ?? '',
          config.get<string>('aiExplanation.model') ?? 'gemini-2.5-flash-lite',
          config.get<number>('aiExplanation.timeoutMs') ?? 5_000,
        ),
      inject: [ConfigService],
    },
    {
      provide: AiExplanationService,
      useFactory: (
        provider: AiExplanationProvider,
        cache: AiExplanationCache,
        config: ConfigService,
      ) => {
        const promptVersion = (config.get<string>(
          'aiExplanation.promptVersion',
        ) ?? 'v1') as AiExplanationPromptVersion;
        return new AiExplanationService(
          provider,
          cache,
          {
            enabled: config.get<boolean>('aiExplanation.enabled') ?? false,
            ttlSeconds:
              config.get<number>('aiExplanation.cacheTtlSeconds') ?? 86_400,
            model:
              config.get<string>('aiExplanation.model') ??
              'gemini-2.5-flash-lite',
            provider: 'google-gemini',
            promptVersion,
            schemaVersion: 'ai-explanation-v1',
          },
          new AiExplanationPromptBuilder(promptVersion),
        );
      },
      inject: [AI_EXPLANATION_PROVIDER, AI_EXPLANATION_CACHE, ConfigService],
    },
    {
      provide: GetAiExplanationsUseCase,
      useFactory: (
        runs: RecommendationRunStore,
        memberships: MeetupMembershipReader,
        explanations: AiExplanationService,
      ) => new GetAiExplanationsUseCase(runs, memberships, explanations),
      inject: [
        RECOMMENDATION_RUN_STORE,
        MeetupMembershipReader,
        AiExplanationService,
      ],
    },
    {
      provide: RecommendationObservabilityService,
      useFactory: () => {
        const logger = new Logger(RecommendationObservabilityService.name);
        return new RecommendationObservabilityService((line) =>
          logger.log(line),
        );
      },
    },
    TypeOrmRecommendationFeedbackLedger,
    {
      provide: RECOMMENDATION_FEEDBACK_LEDGER,
      useExisting: TypeOrmRecommendationFeedbackLedger,
    },
    {
      provide: RecordRecommendationFeedbackUseCase,
      useFactory: (ledger: RecommendationFeedbackLedger) =>
        new RecordRecommendationFeedbackUseCase(ledger),
      inject: [RECOMMENDATION_FEEDBACK_LEDGER],
    },
    TypeOrmRecommendationSnapshotRetention,
    {
      provide: RECOMMENDATION_SNAPSHOT_RETENTION,
      useExisting: TypeOrmRecommendationSnapshotRetention,
    },
    {
      provide: RunRecommendationSnapshotRetentionUseCase,
      useFactory: (retention: RecommendationSnapshotRetentionPort) =>
        new RunRecommendationSnapshotRetentionUseCase(retention),
      inject: [RECOMMENDATION_SNAPSHOT_RETENTION],
    },
    RecommendationSnapshotRetentionJob,
    {
      provide: ReplayRecommendationRunUseCase,
      useFactory: (
        store: RecommendationRunStore,
        memberships: MeetupMembershipReader,
        ranker: GroupRankerService,
        explanations: ExplanationBuilder,
        config: ConfigService,
        observability: RecommendationObservabilityService,
      ) =>
        new ReplayRecommendationRunUseCase(
          store,
          memberships,
          ranker,
          explanations,
          recommendationConfigForEnvironment(config.get<string>('app.nodeEnv')),
          observability,
        ),
      inject: [
        RECOMMENDATION_RUN_STORE,
        MeetupMembershipReader,
        GroupRankerService,
        ExplanationBuilder,
        ConfigService,
        RecommendationObservabilityService,
      ],
    },
    { provide: FAVORITE_PLACE_STORE, useClass: TypeOrmFavoritePlaceStore },
    {
      provide: AddFavoritePlaceUseCase,
      useFactory: (store: FavoritePlaceStore) =>
        new AddFavoritePlaceUseCase(store),
      inject: [FAVORITE_PLACE_STORE],
    },
    ...[ListFavoritePlacesUseCase, RemoveFavoritePlaceUseCase].map(
      (useCase) => ({
        provide: useCase,
        useFactory: (store: FavoritePlaceStore) => new useCase(store),
        inject: [FAVORITE_PLACE_STORE],
      }),
    ),
    {
      provide: MEETUP_CANDIDATE_SEARCH,
      useFactory: (meetups: MeetupCandidateSearchReader) =>
        new MeetupsCandidateSearchAdapter(meetups),
      inject: [MeetupCandidateSearchReader],
    },
    {
      provide: RECOMMENDATION_RUN_STORE,
      useClass: TypeOrmRecommendationRunRepository,
    },
    {
      provide: MEETUP_SCHEDULE,
      useFactory: (reader: MeetupScheduleReader) =>
        new MeetupsScheduleAdapter(reader),
      inject: [MeetupScheduleReader],
    },
    {
      provide: MEETUP_PREFERENCE,
      useFactory: (reader: MeetupPreferenceReader) =>
        new MeetupsPreferenceAdapter(reader),
      inject: [MeetupPreferenceReader],
    },
    {
      provide: RecommendationContextBuilder,
      useFactory: (
        meetups: MeetupCandidateSearchPort,
        locations: MeetupLocationPort,
        preferences: MeetupPreferencePort,
      ) => new RecommendationContextBuilder(meetups, locations, preferences),
      inject: [MEETUP_CANDIDATE_SEARCH, MEETUP_LOCATION, MEETUP_PREFERENCE],
    },
    {
      provide: CandidateGenerator,
      useFactory: (places: PlaceSearchPort, config: ConfigService) =>
        new CandidateGenerator(
          places,
          recommendationConfigForEnvironment(config.get<string>('app.nodeEnv')),
        ),
      inject: [PLACE_SEARCH, ConfigService],
    },
    {
      provide: ROUTE_MATRIX,
      useFactory: (config: ConfigService) =>
        new GoogleRoutesAdapter(config.get<string>('googleMaps.apiKey') ?? ''),
      inject: [ConfigService],
    },
    {
      provide: RouteBatchPlanner,
      useFactory: (config: ConfigService) =>
        new RouteBatchPlanner(
          recommendationConfigForEnvironment(config.get<string>('app.nodeEnv'))
            .routeElementLimit,
        ),
      inject: [ConfigService],
    },
    {
      provide: RouteMatrixService,
      useFactory: (
        routes: RouteMatrixPort,
        planner: RouteBatchPlanner,
        config: ConfigService,
      ) =>
        new RouteMatrixService(
          routes,
          planner,
          config.get<'TRAFFIC_UNAWARE' | 'TRAFFIC_AWARE'>(
            'routes.routingPreference',
          ) ?? 'TRAFFIC_UNAWARE',
        ),
      inject: [ROUTE_MATRIX, RouteBatchPlanner, ConfigService],
    },
    {
      provide: MemberUtilityService,
      useFactory: (config: ConfigService) =>
        new MemberUtilityService(
          recommendationConfigForEnvironment(config.get<string>('app.nodeEnv')),
        ),
      inject: [ConfigService],
    },
    {
      provide: GroupRankerService,
      useFactory: (config: ConfigService) =>
        new GroupRankerService(
          recommendationConfigForEnvironment(config.get<string>('app.nodeEnv')),
        ),
      inject: [ConfigService],
    },
    {
      provide: FeatureBuilder,
      useFactory: () => new FeatureBuilder(),
    },
    {
      provide: ScheduledOpeningEvaluator,
      useFactory: () => new ScheduledOpeningEvaluator(),
    },
    ExplanationBuilder,
    {
      provide: CreateRecommendationRunUseCase,
      useFactory: (
        store: RecommendationRunStore,
        contexts: RecommendationContextBuilder,
        candidates: CandidateGenerator,
        routes: RouteMatrixService,
        utilities: MemberUtilityService,
        ranker: GroupRankerService,
        featureBuilder: FeatureBuilder,
        openingEvaluator: ScheduledOpeningEvaluator,
        freshness: RecommendationRunFreshnessGuard,
        explanations: ExplanationBuilder,
        config: ConfigService,
        memberships: MeetupMembershipReader,
        observability: RecommendationObservabilityService,
        rounds: MeetupPreferenceRounds,
        roundService: RecommendationRoundService,
        votes: MeetupVoteReader,
      ) =>
        new CreateRecommendationRunUseCase(
          store,
          contexts,
          candidates,
          recommendationConfigForEnvironment(config.get<string>('app.nodeEnv')),
          undefined,
          routes,
          utilities,
          ranker,
          featureBuilder,
          openingEvaluator,
          freshness,
          explanations,
          config.get<'TRAFFIC_UNAWARE' | 'TRAFFIC_AWARE'>(
            'routes.routingPreference',
          ) ?? 'TRAFFIC_UNAWARE',
          config.get<boolean>('recommendationWeatherWarnings')
            ? 'WARN_ONLY'
            : 'OFF',
          config.get<boolean>('recommendationWeatherWarnings')
            ? new OpenMeteoWeatherAdapter()
            : undefined,
          memberships,
          observability,
          rounds,
          roundService,
          config.get<ProviderBudgetPolicy>('recommendationProviderBudget') ??
            undefined,
          config.get<boolean>('recommendationE1.travelShadow') === true,
          config.get<RecommendationSearchPolicy>('recommendationSearchPolicy'),
          config.get<boolean>('recommendationPlaceSuitability') === true,
          votes,
        ),
      inject: [
        RECOMMENDATION_RUN_STORE,
        RecommendationContextBuilder,
        CandidateGenerator,
        RouteMatrixService,
        MemberUtilityService,
        GroupRankerService,
        FeatureBuilder,
        ScheduledOpeningEvaluator,
        RecommendationRunFreshnessGuard,
        ExplanationBuilder,
        ConfigService,
        MeetupMembershipReader,
        RecommendationObservabilityService,
        MeetupPreferenceRounds,
        RecommendationRoundService,
        MeetupVoteReader,
      ],
    },
    {
      provide: RecommendationRunFreshnessGuard,
      useFactory: (
        store: RecommendationRunStore,
        schedules: MeetupSchedulePort,
        preferences: MeetupPreferencePort,
        rounds: MeetupPreferenceRounds,
      ) =>
        new RecommendationRunFreshnessGuard(
          store,
          schedules,
          preferences,
          rounds,
        ),
      inject: [
        RECOMMENDATION_RUN_STORE,
        MEETUP_SCHEDULE,
        MEETUP_PREFERENCE,
        MeetupPreferenceRounds,
      ],
    },
    {
      provide: GetRecommendationRunUseCase,
      useFactory: (
        store: RecommendationRunStore,
        freshness: RecommendationRunFreshnessGuard,
        memberships: MeetupMembershipReader,
        service: RecommendationRoundService,
        votes: MeetupVoteReader,
      ) =>
        new GetRecommendationRunUseCase(
          store,
          freshness,
          memberships,
          service,
          votes,
        ),
      inject: [
        RECOMMENDATION_RUN_STORE,
        RecommendationRunFreshnessGuard,
        MeetupMembershipReader,
        RecommendationRoundService,
        MeetupVoteReader,
      ],
    },
    {
      provide: MEETUP_LOCATION,
      useFactory: (locations: MeetupLocationReader) =>
        new LocationsMeetupLocationAdapter(locations),
      inject: [MeetupLocationReader],
    },
    {
      provide: PLACE_SEARCH,
      useFactory: (config: ConfigService) =>
        new GooglePlacesAdapter(config.get<string>('googleMaps.apiKey') ?? ''),
      inject: [ConfigService],
    },
    {
      provide: FindPlaceCandidatesUseCase,
      useFactory: (
        meetups: MeetupCandidateSearchPort,
        locations: MeetupLocationPort,
        places: PlaceSearchPort,
      ) => new FindPlaceCandidatesUseCase(meetups, locations, places),
      inject: [MEETUP_CANDIDATE_SEARCH, MEETUP_LOCATION, PLACE_SEARCH],
    },
  ],
  exports: [RecommendationRunFreshnessGuard],
})
export class RecommendationsModule {}
