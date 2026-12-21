import { AddDirectMeetupPlace1792480000000 } from '../src/infrastructure/database/migrations/1792480000000-add-direct-meetup-place';
import { RenameNotificationDeliveries1792440000000 } from '../src/infrastructure/database/migrations/1792440000000-rename-notification-deliveries';
import { ScheduleOutboxPushDelivery1792430000000 } from '../src/infrastructure/database/migrations/1792430000000-schedule-outbox-push-delivery';
import { VersionMeetupSchedulesAndCollections1792420000000 } from '../src/infrastructure/database/migrations/1792420000000-version-meetup-schedules-and-collections';
import { FinalizeMeetupTimePolls1792410000000 } from '../src/infrastructure/database/migrations/1792410000000-finalize-meetup-time-polls';
import { AddMeetupSchedulePolls1792400000000 } from '../src/infrastructure/database/migrations/1792400000000-add-meetup-schedule-polls';
import { AddMeetupTravelMode1792390000000 } from '../src/infrastructure/database/migrations/1792390000000-add-meetup-travel-mode';
import { DropTaxonomyRolloutColumns1792380000000 } from '../src/infrastructure/database/migrations/1792380000000-drop-taxonomy-rollout-columns';
import { AddDiverseActivityTags1792370000000 } from '../src/infrastructure/database/migrations/1792370000000-add-diverse-activity-tags';
import { AddActivityTaxonomy1792350000000 } from '../src/infrastructure/database/migrations/1792350000000-add-activity-taxonomy';
import { AddMeetupTravelLimit1792360000000 } from '../src/infrastructure/database/migrations/1792360000000-add-meetup-travel-limit';
import { KeepLatestPreferenceConfirmation1792340000000 } from '../src/infrastructure/database/migrations/1792340000000-keep-latest-preference-confirmation';
import { PreferenceCollectionRounds1792330000000 } from '../src/infrastructure/database/migrations/1792330000000-preference-collection-rounds';
import { PreferenceConfirmationsAndRunFreshness1792320000000 } from '../src/infrastructure/database/migrations/1792320000000-preference-confirmations-and-run-freshness';
import { AddMeetupParticipantBudget1792310000000 } from '../src/infrastructure/database/migrations/1792310000000-add-meetup-participant-budget';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { UserAccountEntity } from '../src/bounded-contexts/auth/infrastructure/persistence/typeorm/entities/user-account.typeorm-entity';
import { MeetupTimePollEntity } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/entities/meetup-time-poll.typeorm-entity';
import { MeetupTimeOptionEntity } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/entities/meetup-time-option.typeorm-entity';
import { MeetupEntity } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/entities/meetup.typeorm-entity';
import { ParticipantEntity } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/entities/participant.typeorm-entity';
import { ParticipantPreferenceEntity } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/entities/participant-preference.typeorm-entity';
import { TypeOrmMeetupRepository } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/typeorm-meetup-repository';
import { MeetupScheduleReader } from '../src/bounded-contexts/meetups/application/public/meetup-schedule-reader';
import type {
  RecommendationPlaceSnapshot,
  RecommendationRun,
} from '../src/bounded-contexts/recommendations/domain/recommendation-run';
import { RecommendationCandidateEntity } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/entities/recommendation-candidate.typeorm-entity';
import { RecommendationRunEntity } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/entities/recommendation-run.typeorm-entity';
import { TypeOrmRecommendationRunRepository } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/typeorm-recommendation-run.repository';
import { CreateAuthTables1760000001000 } from '../src/infrastructure/database/migrations/1760000001000-create-auth-tables';
import { CreateUserPreferencesTables1760000002000 } from '../src/infrastructure/database/migrations/1760000002000-create-user-preferences-tables';
import { CreateMeetupsTables1792070000000 } from '../src/infrastructure/database/migrations/1792070000000-create-meetups-tables';
import { CreateRecommendationRunBaseline1792080000000 } from '../src/infrastructure/database/migrations/1792080000000-create-recommendation-run-baseline';
import { AddRecommendationRankingSnapshots1792090000000 } from '../src/infrastructure/database/migrations/1792090000000-add-recommendation-ranking-snapshots';
import { RecommendationMemberFeatureEntity } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/entities/recommendation-member-feature.typeorm-entity';
import { AddRecommendationTemporalContext1792100000000 } from '../src/infrastructure/database/migrations/1792100000000-add-recommendation-temporal-context';
import { CreateMeetupParticipantPreferencesTable1792070001000 } from '../src/infrastructure/database/migrations/1792070001000-create-meetup-participant-preferences-table';
import { MeetupsScheduleAdapter } from '../src/bounded-contexts/recommendations/infrastructure/adapters/meetups-schedule.adapter';
import { RecommendationRunFreshnessGuard } from '../src/bounded-contexts/recommendations/application/public/recommendation-run-freshness.guard';
import { RecommendationPlaceEntity } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/entities/recommendation-place.typeorm-entity';
import { OutboxEventTypeOrmEntity } from '../src/infrastructure/outbox/persistence/outbox-event.typeorm-entity';
import { CreateOutboxEventsTable1760000006000 } from '../src/infrastructure/database/migrations/1760000006000-create-outbox-events-table';
import { CreateRecommendationResults1792110000000 } from '../src/infrastructure/database/migrations/1792110000000-create-recommendation-results';
import { AddRecommendationTrafficWeatherContext1792160000000 } from '../src/infrastructure/database/migrations/1792160000000-add-recommendation-traffic-weather-context';
import { AddRecommendationStaticDurationMetric1792170000000 } from '../src/infrastructure/database/migrations/1792170000000-add-recommendation-static-duration-metric';
import { AddRecommendationClosingSnapshots1792180000000 } from '../src/infrastructure/database/migrations/1792180000000-add-recommendation-closing-snapshots';
import { AddMeetupVoting1792150000000 } from '../src/infrastructure/database/migrations/1792150000000-add-meetup-voting';
import { CreateRecommendationFeedbackEvents1792210000000 } from '../src/infrastructure/database/migrations/1792210000000-create-recommendation-feedback-events';
import { CreateRecommendationRetentionHolds1792220000000 } from '../src/infrastructure/database/migrations/1792220000000-create-recommendation-retention-holds';
import { RecommendationImpressionEntity } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/entities/recommendation-impression.typeorm-entity';
import { RecommendationFeedbackEventEntity } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/entities/recommendation-feedback-event.typeorm-entity';
import { RecordRecommendationFeedbackUseCase } from '../src/bounded-contexts/recommendations/application/use-cases/record-recommendation-feedback.use-case';
import { TypeOrmRecommendationFeedbackLedger } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/typeorm-recommendation-feedback-ledger';
import { RunRecommendationSnapshotRetentionUseCase } from '../src/bounded-contexts/recommendations/application/use-cases/run-recommendation-snapshot-retention.use-case';
import { TypeOrmRecommendationSnapshotRetention } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/typeorm-recommendation-snapshot-retention';
import { TypeOrmOfflineEvaluationSource } from '../src/bounded-contexts/recommendations/infrastructure/persistence/typeorm/typeorm-offline-evaluation-source';
import { OfflineDatasetBuilderService } from '../src/bounded-contexts/recommendations/application/offline/offline-dataset-builder.service';
import { createOfflineEvaluator } from '../src/bounded-contexts/recommendations/application/offline/offline-evaluator.service';
import { RECOMMENDATION_CONFIG_DEV_V1 } from '../src/bounded-contexts/recommendations/application/recommendation-config';
import {
  buildSyntheticOfflineMatrix,
  stableUuid,
  SYNTHETIC_CANDIDATES_PER_RUN,
  SYNTHETIC_OFFLINE_RUN_COUNT,
  SYNTHETIC_SHOWN_PER_MEMBER,
} from './support/recommendation-offline-dataset.fixture';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error(
    'DATABASE_URL is required for recommendation integration tests',
  );
}

describe('Recommendation PostgreSQL repository and migration cycle', () => {
  const schema = `recommendation_test_${randomUUID().replaceAll('-', '')}`;
  const actorId = randomUUID();
  const meetupId = randomUUID();
  const participantId = randomUUID();
  let bootstrap: DataSource;
  let db: DataSource;
  let repository: TypeOrmRecommendationRunRepository;

  beforeAll(async () => {
    bootstrap = await new DataSource({
      type: 'postgres',
      url: databaseUrl,
      ssl: databaseUrl?.includes('sslmode=require'),
    }).initialize();
    await bootstrap.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url: databaseUrl,
      schema,
      extra: { options: `-c search_path=${schema},public` },
      ssl: databaseUrl?.includes('sslmode=require'),
      synchronize: false,
      entities: [
        UserAccountEntity,
        MeetupEntity,
        MeetupTimePollEntity,
        MeetupTimeOptionEntity,
        ParticipantEntity,
        ParticipantPreferenceEntity,
        RecommendationRunEntity,
        RecommendationCandidateEntity,
        RecommendationMemberFeatureEntity,
        RecommendationPlaceEntity,
        RecommendationImpressionEntity,
        RecommendationFeedbackEventEntity,
        OutboxEventTypeOrmEntity,
      ],
      migrations: [
        CreateAuthTables1760000001000,
        CreateUserPreferencesTables1760000002000,
        CreateOutboxEventsTable1760000006000,
        CreateMeetupsTables1792070000000,
        CreateMeetupParticipantPreferencesTable1792070001000,
        CreateRecommendationRunBaseline1792080000000,
        AddRecommendationRankingSnapshots1792090000000,
        AddRecommendationTemporalContext1792100000000,
        AddMeetupParticipantBudget1792310000000,
        PreferenceConfirmationsAndRunFreshness1792320000000,
        PreferenceCollectionRounds1792330000000,
        KeepLatestPreferenceConfirmation1792340000000,
        AddActivityTaxonomy1792350000000,
        AddMeetupTravelLimit1792360000000,
        AddDiverseActivityTags1792370000000,
        DropTaxonomyRolloutColumns1792380000000,
        AddMeetupTravelMode1792390000000,
        AddMeetupSchedulePolls1792400000000,
        FinalizeMeetupTimePolls1792410000000,
        VersionMeetupSchedulesAndCollections1792420000000,
        ScheduleOutboxPushDelivery1792430000000,
        RenameNotificationDeliveries1792440000000,        AddDirectMeetupPlace1792480000000,
        CreateRecommendationResults1792110000000,
        AddMeetupVoting1792150000000,
        AddRecommendationTrafficWeatherContext1792160000000,
        AddRecommendationStaticDurationMetric1792170000000,
        AddRecommendationClosingSnapshots1792180000000,
      ],
    }).initialize();

    await db.runMigrations();
    await assertTemporalSchema(db, schema);
    await assertResultSchema(db, schema);
    const feedbackRunner = db.createQueryRunner();
    await feedbackRunner.connect();
    try {
      await feedbackRunner.query(`SET search_path TO "${schema}", public`);
      await new CreateRecommendationFeedbackEvents1792210000000().up(
        feedbackRunner,
      );
      await new CreateRecommendationRetentionHolds1792220000000().up(
        feedbackRunner,
      );
    } finally {
      await feedbackRunner.release();
    }
    const columns = await db.query<Array<{ column_name: string }>>(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name IN ('recommendation_runs', 'recommendation_candidates')`,
      [schema],
    );
    expect(columns.map((row) => row.column_name)).toEqual(
      expect.arrayContaining([
        'request_id',
        'payload_hash',
        'provider_mapping_version',
        'provider_types',
        'source_pages',
        'effective_k',
        'final_rank',
        'scheduled_at_snapshot',
        'scheduled_opening_status',
        'routing_preference_requested',
        'weather_policy_effective',
        'weather_evidence',
      ]),
    );
    await db.undoLastMigration(); // direct meetup place
    await db.undoLastMigration(); // notification delivery table rename
    await db.undoLastMigration(); // scheduled outbox delivery
    await db.undoLastMigration(); // versioned schedules and collections
    await db.undoLastMigration(); // finalized time polls
    await db.undoLastMigration(); // meetup schedule polls
    await db.undoLastMigration(); // vehicle
    await db.undoLastMigration(); // rollout columns
    await db.undoLastMigration(); // diverse activity tags
    await db.undoLastMigration(); // travel limit
    await db.undoLastMigration(); // taxonomy
    await db.undoLastMigration(); // latest confirmation on participant
    await db.undoLastMigration(); // preference collection rounds
    await db.undoLastMigration(); // preference confirmation / freshness
    await db.undoLastMigration(); // participant budget
    await db.undoLastMigration();
    expect(
      await db.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'recommendation_runs' AND column_name = 'closing_policy_version'`,
        [schema],
      ),
    ).toEqual([]);
    await db.undoLastMigration();
    expect(
      await db.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'recommendation_member_features' AND column_name = 'static_duration_seconds'`,
        [schema],
      ),
    ).toEqual([]);
    await db.undoLastMigration();
    expect(
      await db.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'recommendation_runs' AND column_name = 'routing_preference_requested'`,
        [schema],
      ),
    ).toEqual([]);
    expect(
      await db.query(
        `SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'recommendation_runs' AND column_name = 'scheduled_at_snapshot'`,
        [schema],
      ),
    ).toEqual([{ column_name: 'scheduled_at_snapshot' }]);
    await db.runMigrations();
    await assertTemporalSchema(db, schema);
    await assertResultSchema(db, schema);
    expect(
      await db.query(
        `SELECT column_name FROM information_schema.columns
         WHERE table_schema = $1
           AND table_name = 'recommendation_member_features'
           AND column_name = 'recommended_departure_at'`,
        [schema],
      ),
    ).toEqual([]);

    await db.query(
      `INSERT INTO user_accounts (id, email, display_name, created_at, updated_at) VALUES ($1, $2, 'Actor', NOW(), NOW())`,
      [actorId, `${actorId}@test.invalid`],
    );
    await db.query(
      `INSERT INTO meetup_sessions (id, organizer_id, title, scheduled_at, invitation_deadline_at, search_radius_m, place_type, recommendation_mode, status, created_at, updated_at) VALUES ($1, $2, 'Test', '2026-10-30T19:00:00Z', '2026-10-30T18:00:00Z', 1000, 'cafe', 'balanced', 'inviting', NOW(), NOW())`,
      [meetupId, actorId],
    );
    await db.query(
      `INSERT INTO meetup_participants (id, meetup_id, user_id, status, invited_by_id, responded_at, joined_at) VALUES ($1, $2, $3, 'accepted', $3, NOW(), NOW())`,
      [participantId, meetupId, actorId],
    );
    repository = new TypeOrmRecommendationRunRepository(db);
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    if (bootstrap?.isInitialized) {
      await bootstrap.query(`DROP SCHEMA "${schema}" CASCADE`);
      await bootstrap.destroy();
    }
  });

  function run(overrides: Partial<RecommendationRun> = {}): RecommendationRun {
    return {
      id: randomUUID(),
      meetupId,
      requestId: randomUUID(),
      payloadHash: 'a'.repeat(64),
      requestedById: actorId,
      requestedK: 3,
      status: 'RUNNING',
      failureCode: null,
      rankingStrategy: 'fair-pareto-v1',
      algorithmVersion: 'recommendation-engine-v1',
      configVersion: 'recommendation-config-dev-v1',
      featureSchemaVersion: 'recommendation-features-v1',
      providerMappingVersion: 'google-place-category-map-v1',
      providerRequestOptionsVersion:
        'google-places-text-search-v2-scheduled-opening',
      openingFilter: 'OPEN_AT_SCHEDULED_TIME',
      openingEvaluatorVersion: 'scheduled-opening-evaluator-v1',
      routingPreferenceRequested: 'TRAFFIC_UNAWARE',
      routingPreferenceEffective: 'TRAFFIC_UNAWARE',
      weatherPolicyRequested: 'OFF',
      weatherPolicyEffective: 'OFF',
      weatherPolicyVersion: 'weather-policy-v1',
      requestedAt: new Date('2026-10-30T10:00:00Z'),
      scheduledAtSnapshot: new Date('2026-10-30T19:00:00Z'),
      createdAt: new Date(),
      completedAt: null,
      effectiveK: null,
      warnings: [],
      randomSeed: null,
      routeBatchCount: null,
      routeElementCount: null,
      ...overrides,
    };
  }

  it('preserves pre-round meetup and recommendation rows across down/up', async () => {
    const historical = run({ preferenceFingerprint: 'a'.repeat(64) });
    await repository.create(historical);
    await db.undoLastMigration(); // direct meetup place
    await db.undoLastMigration(); // notification delivery table rename
    await db.undoLastMigration(); // scheduled outbox delivery
    await db.undoLastMigration(); // versioned schedules and collections
    await db.undoLastMigration(); // finalized time polls
    await db.undoLastMigration(); // meetup schedule polls
    await db.undoLastMigration(); // vehicle
    await db.undoLastMigration(); // rollout columns
    await db.undoLastMigration(); // diverse activity tags
    await db.undoLastMigration(); // travel limit
    await db.undoLastMigration(); // taxonomy
    await db.undoLastMigration(); // latest confirmation on participant
    await db.undoLastMigration(); // preference collection rounds
    expect(
      await db.query('SELECT id FROM recommendation_runs WHERE id = $1', [
        historical.id,
      ]),
    ).toEqual([{ id: historical.id }]);
    await db.runMigrations();
    expect(
      await db.query(
        'SELECT preference_collection_status, preference_round, active_recommendation_run_id FROM meetup_sessions WHERE id = $1',
        [meetupId],
      ),
    ).toEqual([
      {
        preference_collection_status: 'COLLECTING',
        preference_round: 1,
        active_recommendation_run_id: null,
      },
    ]);
    expect(await repository.findById(meetupId, historical.id)).toMatchObject({
      preferenceRound: null,
      roundPreferenceSnapshot: null,
      preferenceFingerprint: 'a'.repeat(64),
    });
  });

  it('returns null for empty reads and returns the same row for a duplicate key', async () => {
    expect(await repository.findByRequest(meetupId, randomUUID())).toBeNull();
    const first = run();
    await expect(repository.create(first)).resolves.toMatchObject({
      id: first.id,
    });
    await expect(
      repository.create({ ...first, id: randomUUID() }),
    ).resolves.toMatchObject({ id: first.id });
  });

  it('backfills pre-temporal runs as explicitly legacy and stale-safe', async () => {
    const legacySchema = `recommendation_legacy_${randomUUID().replaceAll('-', '')}`;
    let legacyDb: DataSource | undefined;
    try {
      await bootstrap.query(`CREATE SCHEMA "${legacySchema}"`);
      legacyDb = await new DataSource({
        type: 'postgres',
        url: databaseUrl,
        schema: legacySchema,
        extra: { options: `-c search_path=${legacySchema},public` },
        ssl: databaseUrl?.includes('sslmode=require'),
        synchronize: false,
        entities: [],
        migrations: [
          CreateAuthTables1760000001000,
          CreateMeetupsTables1792070000000,
          CreateRecommendationRunBaseline1792080000000,
          AddRecommendationRankingSnapshots1792090000000,
        ],
      }).initialize();
      await legacyDb.runMigrations();
      const legacyActorId = randomUUID();
      const legacyMeetupId = randomUUID();
      const legacyRunId = randomUUID();
      await legacyDb.query(
        `INSERT INTO user_accounts (id, email, display_name, created_at, updated_at)
         VALUES ($1, $2, 'Legacy Actor', '2026-10-29T09:00:00Z', '2026-10-29T09:00:00Z')`,
        [legacyActorId, `${legacyActorId}@test.invalid`],
      );
      await legacyDb.query(
        `INSERT INTO meetup_sessions
          (id, organizer_id, title, scheduled_at, invitation_deadline_at,
           search_radius_m, place_type, recommendation_mode, status,
           created_at, updated_at)
         VALUES
          ($1, $2, 'Legacy', '2026-10-30T19:00:00Z',
           '2026-10-30T18:00:00Z', 1000, 'cafe', 'balanced', 'inviting',
           '2026-10-29T09:00:00Z', '2026-10-29T09:00:00Z')`,
        [legacyMeetupId, legacyActorId],
      );
      await legacyDb.query(
        `INSERT INTO recommendation_runs
          (id, meetup_id, request_id, payload_hash, requested_by_id, requested_k,
           status, ranking_strategy, algorithm_version, config_version,
           feature_schema_version, provider_mapping_version, created_at)
         VALUES
          ($1, $2, $3, $4, $5, 1, 'RUNNING', 'min-sum', 'algorithm-v1',
           'config-v1', 'features-v1', 'mapping-v1', '2026-10-29T10:00:00Z')`,
        [
          legacyRunId,
          legacyMeetupId,
          randomUUID(),
          'a'.repeat(64),
          legacyActorId,
        ],
      );
      const runner = legacyDb.createQueryRunner();
      await runner.connect();
      try {
        await new AddRecommendationTemporalContext1792100000000().up(runner);
      } finally {
        await runner.release();
      }
      await expect(
        legacyDb.query(
          `SELECT provider_request_options_version, opening_filter,
                  opening_evaluator_version, requested_at,
                  scheduled_at_snapshot, warnings
             FROM recommendation_runs
            WHERE id = $1`,
          [legacyRunId],
        ),
      ).resolves.toEqual([
        {
          provider_request_options_version: 'legacy-pre-temporal-v1',
          opening_filter: 'ANY',
          opening_evaluator_version: 'not-applied',
          requested_at: new Date('2026-10-29T10:00:00Z'),
          scheduled_at_snapshot: new Date('2026-10-30T19:00:00Z'),
          warnings: ['LEGACY_TEMPORAL_CONTEXT_BACKFILL'],
        },
      ]);
      const cycleRunner = legacyDb.createQueryRunner();
      await cycleRunner.connect();
      try {
        const migration = new AddRecommendationTemporalContext1792100000000();
        await migration.down(cycleRunner);
        await migration.up(cycleRunner);
      } finally {
        await cycleRunner.release();
      }
      await expect(
        legacyDb.query(
          'SELECT warnings FROM recommendation_runs WHERE id = $1',
          [legacyRunId],
        ),
      ).resolves.toEqual([{ warnings: ['LEGACY_TEMPORAL_CONTEXT_BACKFILL'] }]);
    } finally {
      if (legacyDb?.isInitialized) await legacyDb.destroy();
      await bootstrap.query(`DROP SCHEMA IF EXISTS "${legacySchema}" CASCADE`);
    }
  });

  it('commits candidates atomically and enforces database constraints', async () => {
    const invalid = run();
    await repository.create(invalid);
    await expect(
      repository.complete(
        invalid.id,
        {
          candidates: [
            {
              id: randomUUID(),
              runId: invalid.id,
              canonicalCandidateKey: 'google-places:invalid',
              provider: 'google-places',
              providerPlaceId: 'invalid',
              name: 'Invalid',
              latitude: 91,
              longitude: 106.7,
              providerTypes: ['cafe'],
              sourceCategories: ['cafe'],
              sourcePages: [1],
              filterStatus: 'ELIGIBLE',
              filterReason: null,
              createdAt: new Date(),
              normalizedTags: ['cafe'],
              rating0To5: null,
              userRatingCount: null,
              finalRank: 1,
              groupUtility: 0.5,
              candidateLeastMiseryUtility: 0.5,
              paretoLevel: 1,
              inclusionProbability: 1,
              avgEtaSeconds: 300,
              maxEtaSeconds: 300,
              etaRangeSeconds: 0,
              scheduledOpeningStatus: 'OPEN',
              openingEvidence: {
                evaluatorVersion: 'scheduled-opening-evaluator-v1',
                source: 'REGULAR',
                evaluatedLocalDateTime: '2026-10-31T02:00',
                utcOffsetMinutes: 420,
                fallbackToRegularHours: true,
              },
            },
          ],
          memberFeatures: [],
          places: [],
          effectiveK: 1,
          warnings: [],
          randomSeed: 'seed',
          routeBatchCount: 1,
          routeElementCount: 1,
          readyEventId: randomUUID(),
        },
        new Date(),
      ),
    ).rejects.toMatchObject({ driverError: { code: '23514' } });
    await expect(
      repository.findById(meetupId, invalid.id),
    ).resolves.toMatchObject({
      status: 'RUNNING',
      candidates: [],
    });

    const valid = run();
    await repository.create(valid);
    const validCandidateId = randomUUID();
    const readyEventId = randomUUID();
    const validPlace = place(
      valid.id,
      validCandidateId,
      'google-places:cafe-1',
      1,
    );
    const completed = await repository.complete(
      valid.id,
      {
        candidates: [
          {
            id: validCandidateId,
            runId: valid.id,
            canonicalCandidateKey: 'google-places:cafe-1',
            provider: 'google-places',
            providerPlaceId: 'cafe-1',
            name: 'Cafe',
            latitude: 10.7,
            longitude: 106.7,
            providerTypes: ['cafe'],
            sourceCategories: ['cafe'],
            sourcePages: [1],
            filterStatus: 'ELIGIBLE',
            filterReason: null,
            createdAt: new Date(),
            normalizedTags: ['cafe'],
            rating0To5: 4.5,
            userRatingCount: 99,
            finalRank: 1,
            groupUtility: 0.7,
            candidateLeastMiseryUtility: 0.7,
            paretoLevel: 1,
            inclusionProbability: 1,
            avgEtaSeconds: 300,
            maxEtaSeconds: 300,
            etaRangeSeconds: 0,
            scheduledOpeningStatus: 'OPEN',
            openingEvidence: {
              evaluatorVersion: 'scheduled-opening-evaluator-v1',
              source: 'REGULAR',
              evaluatedLocalDateTime: '2026-10-31T02:00',
              utcOffsetMinutes: 420,
              fallbackToRegularHours: true,
            },
          },
        ],
        memberFeatures: [
          {
            id: randomUUID(),
            runId: valid.id,
            candidateId: validCandidateId,
            participantId,
            canonicalCandidateKey: 'google-places:cafe-1',
            etaSeconds: 1500,
            distanceMeters: 1000,
            matchedTags: [],
            missingFlags: [],
            travelUtility: 0.5,
            preferenceUtility: 0.5,
            placeQualityUtility: 0.5,
            memberUtility: 0.5,
            routeStatus: 'OK',
            createdAt: new Date(),
          },
        ],
        places: [validPlace],
        effectiveK: 1,
        warnings: ['RESULT_COUNT_BELOW_REQUESTED_K'],
        randomSeed: 'seed',
        routeBatchCount: 1,
        routeElementCount: 1,
        routingPreferenceEffective: 'TRAFFIC_UNAWARE',
        weatherPolicyEffective: 'OFF',
        readyEventId,
      },
      new Date(),
    );
    expect(completed).toMatchObject({
      status: 'COMPLETED',
      effectiveK: 1,
      warnings: ['RESULT_COUNT_BELOW_REQUESTED_K'],
    });
    expect(completed.candidates).toHaveLength(1);
    expect(completed.memberFeatures).toHaveLength(1);
    expect(completed.places).toEqual([
      { ...validPlace, weatherEvidence: null, closingEvidence: null },
    ]);
    expect(completed.memberFeatures[0].etaSeconds).toBe(1_500);
    const persisted = await repository.findById(meetupId, valid.id);
    expect(persisted).toMatchObject({
      scheduledAtSnapshot: new Date('2026-10-30T19:00:00Z'),
      openingFilter: 'OPEN_AT_SCHEDULED_TIME',
    });
    expect(persisted?.candidates[0]).toMatchObject({
      scheduledOpeningStatus: 'OPEN',
    });
    expect(persisted?.memberFeatures[0].etaSeconds).toBe(1_500);
    expect(persisted?.places[0].explanation.facts).toEqual(
      validPlace.explanation.facts,
    );
    const outboxRows = await db.query<
      Array<{
        event_name: string;
        destination: string;
        payload: Record<string, unknown>;
      }>
    >(
      `SELECT event_name, destination, payload FROM outbox_events WHERE id = $1`,
      [readyEventId],
    );
    expect(outboxRows).toHaveLength(1);
    expect(outboxRows[0].event_name).toBe('RecommendationReady.v1');
    expect(outboxRows[0].destination).toBe('realtime');
    expect(outboxRows[0].payload).toMatchObject({
      eventId: readyEventId,
      meetupId,
      runId: valid.id,
      placeIds: ['cafe-1'],
    });

    const freshness = new RecommendationRunFreshnessGuard(
      repository,
      new MeetupsScheduleAdapter(
        new MeetupScheduleReader(new TypeOrmMeetupRepository(db)),
      ),
    );
    await expect(freshness.status(persisted!)).resolves.toBe('CURRENT_CONTEXT');
    await expect(
      freshness.status({
        ...persisted!,
        providerRequestOptionsVersion: 'legacy-pre-temporal-v1',
      }),
    ).resolves.toBe('STALE_CONTEXT');
    await db.query(
      `UPDATE meetup_sessions
          SET scheduled_at = '2026-10-30T20:00:00Z'
        WHERE id = $1`,
      [meetupId],
    );
    await expect(freshness.status(persisted!)).resolves.toBe('STALE_CONTEXT');
    await expect(
      freshness.assertFreshForDecision(meetupId, valid.id),
    ).rejects.toMatchObject({ code: 'RECOMMENDATION_STALE_CONTEXT' });
    await expect(
      repository.findById(meetupId, valid.id),
    ).resolves.toMatchObject({
      status: 'COMPLETED',
      scheduledAtSnapshot: new Date('2026-10-30T19:00:00Z'),
    });
  });

  it('rolls back persisted snapshots and ready event when the state transition fails', async () => {
    const faulted = run();
    const candidateId = randomUUID();
    const eventId = randomUUID();
    await repository.create(faulted);
    await db.query(`
      CREATE FUNCTION ${schema}.reject_recommendation_completion()
      RETURNS trigger AS $$
      BEGIN
        IF NEW.status = 'COMPLETED' THEN
          RAISE EXCEPTION 'injected completion transition failure';
        END IF;
        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql;
      CREATE TRIGGER reject_recommendation_completion
      BEFORE UPDATE ON recommendation_runs
      FOR EACH ROW EXECUTE FUNCTION ${schema}.reject_recommendation_completion();
    `);
    try {
      await expect(
        repository.complete(
          faulted.id,
          {
            candidates: [candidate(faulted.id, candidateId)],
            memberFeatures: [
              memberFeature(faulted.id, candidateId, participantId),
            ],
            places: [
              place(faulted.id, candidateId, 'google-places:faulted', 1),
            ],
            effectiveK: 1,
            warnings: [],
            randomSeed: 'seed',
            routeBatchCount: 1,
            routeElementCount: 1,
            readyEventId: eventId,
          },
          new Date(),
        ),
      ).rejects.toThrow('injected completion transition failure');
    } finally {
      await db.query(
        'DROP TRIGGER reject_recommendation_completion ON recommendation_runs',
      );
      await db.query(
        `DROP FUNCTION ${schema}.reject_recommendation_completion()`,
      );
    }
    await expect(
      repository.findById(meetupId, faulted.id),
    ).resolves.toMatchObject({
      status: 'RUNNING',
      candidates: [],
      memberFeatures: [],
      places: [],
    });
    await expect(
      db.query('SELECT id FROM outbox_events WHERE id = $1', [eventId]),
    ).resolves.toEqual([]);
  });

  it('records idempotent display/feedback receipts without recomputing a recommendation', async () => {
    const feedbackRun = run();
    const feedbackCandidateId = randomUUID();
    const key = 'google-places:feedback';
    await repository.create(feedbackRun);
    await repository.complete(
      feedbackRun.id,
      {
        candidates: [
          {
            ...candidate(feedbackRun.id, feedbackCandidateId),
            canonicalCandidateKey: key,
          },
        ],
        memberFeatures: [
          {
            ...memberFeature(
              feedbackRun.id,
              feedbackCandidateId,
              participantId,
            ),
            canonicalCandidateKey: key,
            rankingUtility: 0.7,
            staticDurationSeconds: null,
          },
        ],
        places: [place(feedbackRun.id, feedbackCandidateId, key, 1)],
        effectiveK: 1,
        warnings: [],
        randomSeed: 'feedback-seed',
        routeBatchCount: 1,
        routeElementCount: 1,
        routingPreferenceEffective: 'TRAFFIC_UNAWARE',
        weatherPolicyEffective: 'OFF',
        readyEventId: randomUUID(),
      },
      new Date(),
    );
    const feedback = new RecordRecommendationFeedbackUseCase(
      new TypeOrmRecommendationFeedbackLedger(db),
    );
    const impression = {
      eventId: randomUUID(),
      canonicalCandidateKey: key,
      rank: 1,
      shownAt: new Date().toISOString(),
    };
    await expect(
      feedback.impression(actorId, meetupId, feedbackRun.id, impression),
    ).resolves.toMatchObject({ idempotent: false });
    await expect(
      feedback.impression(actorId, meetupId, feedbackRun.id, impression),
    ).resolves.toMatchObject({ idempotent: true });
    await expect(
      feedback.impression(actorId, meetupId, feedbackRun.id, {
        ...impression,
        eventId: randomUUID(),
      }),
    ).resolves.toMatchObject({ eventId: impression.eventId, idempotent: true });
    await expect(
      feedback.impression(actorId, meetupId, feedbackRun.id, {
        ...impression,
        rank: 2,
      }),
    ).rejects.toMatchObject({ code: 'RECOMMENDATION_EVENT_ID_REUSED' });
    await expect(
      feedback.feedback(actorId, meetupId, feedbackRun.id, {
        eventId: randomUUID(),
        eventType: 'PLACE_VOTED',
        canonicalCandidateKey: key,
        occurredAt: new Date().toISOString(),
      }),
    ).resolves.toMatchObject({ idempotent: false });
    await expect(
      feedback.feedback(actorId, meetupId, feedbackRun.id, {
        eventId: randomUUID(),
        eventType: 'NAVIGATION_OPENED',
        canonicalCandidateKey: 'google-places:not-shown',
        occurredAt: new Date().toISOString(),
      }),
    ).rejects.toMatchObject({ code: 'RECOMMENDATION_CANDIDATE_NOT_FOUND' });
    expect(await repository.findById(meetupId, feedbackRun.id)).toMatchObject({
      status: 'COMPLETED',
      places: [expect.objectContaining({ canonicalCandidateKey: key })],
    });
  });

  it('builds a redacted, deterministic offline dataset from PostgreSQL snapshots and the feedback ledger', async () => {
    const offlineRun = run({
      requestedAt: new Date('2026-10-30T12:00:00.000Z'),
    });
    const candidateId = randomUUID();
    const key = 'google-places:offline-cafe';
    await repository.create(offlineRun);
    await repository.complete(
      offlineRun.id,
      {
        candidates: [
          {
            ...candidate(offlineRun.id, candidateId),
            canonicalCandidateKey: key,
            providerPlaceId: 'private-provider-id',
            name: 'Private candidate name',
          },
        ],
        memberFeatures: [
          {
            ...memberFeature(offlineRun.id, candidateId, participantId),
            canonicalCandidateKey: key,
            rankingUtility: 0.7,
            staticDurationSeconds: 280,
          },
        ],
        places: [place(offlineRun.id, candidateId, key, 1)],
        effectiveK: 1,
        warnings: ['OPENING_CONTEXT_UNKNOWN'],
        randomSeed: 'offline-seed',
        routeBatchCount: 1,
        routeElementCount: 1,
        routingPreferenceEffective: 'TRAFFIC_UNAWARE',
        weatherPolicyEffective: 'OFF',
        readyEventId: randomUUID(),
      },
      new Date('2026-10-30T12:00:01.000Z'),
    );
    const ledger = new RecordRecommendationFeedbackUseCase(
      new TypeOrmRecommendationFeedbackLedger(db),
    );
    const shownEventId = randomUUID();
    await ledger.impression(actorId, meetupId, offlineRun.id, {
      eventId: shownEventId,
      canonicalCandidateKey: key,
      rank: 1,
      shownAt: '2026-10-30T12:01:00.000Z',
    });
    await ledger.feedback(actorId, meetupId, offlineRun.id, {
      eventId: randomUUID(),
      eventType: 'PLACE_VOTED',
      canonicalCandidateKey: key,
      occurredAt: '2026-10-30T12:02:00.000Z',
    });
    const source = new TypeOrmOfflineEvaluationSource(db);
    const buildInput = {
      from: new Date('2026-10-30T11:59:00.000Z'),
      to: new Date('2026-10-30T12:30:00.000Z'),
      generatedAt: new Date('2026-11-01T00:00:00.000Z'),
    };
    const builder = new OfflineDatasetBuilderService(
      source,
      'postgres-test-salt',
    );
    const first = await builder.build(buildInput);
    const second = await builder.build(buildInput);
    const row = first.rows.find((value) => value.runId === offlineRun.id);
    expect(row).toMatchObject({
      canonicalCandidateKey: key,
      label: 2,
      groupSize: 1,
      category: 'cafe',
      algorithmVersion: 'recommendation-engine-v1',
      configVersion: 'recommendation-config-dev-v1',
    });
    expect(row?.participantPseudonym).not.toContain(participantId);
    expect(JSON.stringify(row)).not.toContain('private-provider-id');
    expect(JSON.stringify(row)).not.toContain('Private candidate name');
    expect(first.manifest.contentSha256).toBe(second.manifest.contentSha256);
    await db.query(
      `INSERT INTO recommendation_run_holds (run_id, reason) VALUES ($1, 'evaluation')`,
      [offlineRun.id],
    );
    await expect(
      db.query(
        `SELECT reason FROM recommendation_run_holds WHERE run_id = $1`,
        [offlineRun.id],
      ),
    ).resolves.toEqual([{ reason: 'evaluation' }]);
  });

  it('seeds a deterministic 120-run synthetic matrix and evaluates thousands of persisted exposure rows', async () => {
    const matrix = buildSyntheticOfflineMatrix();
    const syntheticParticipants = Array.from({ length: 5 }, (_, index) =>
      stableUuid(81, index + 1),
    );
    await db.query(
      `INSERT INTO user_accounts (id, email, display_name, created_at, updated_at)
       SELECT value::uuid, value || '@synthetic.invalid', 'Synthetic', NOW(), NOW()
       FROM unnest($1::text[]) AS value
       ON CONFLICT (id) DO NOTHING`,
      [syntheticParticipants],
    );
    await db.query(
      `INSERT INTO meetup_participants (id, meetup_id, user_id, status, invited_by_id, responded_at, joined_at)
       SELECT value::uuid, $1, value::uuid, 'accepted', $2, NOW(), NOW()
       FROM unnest($3::text[]) AS value
       ON CONFLICT (id) DO NOTHING`,
      [meetupId, actorId, syntheticParticipants],
    );
    const impressions: RecommendationImpressionEntity[] = [];
    const feedback: RecommendationFeedbackEventEntity[] = [];
    for (const fixture of matrix) {
      const runId = stableUuid(82, fixture.runIndex + 1);
      const syntheticRun = run({
        id: runId,
        requestId: stableUuid(83, fixture.runIndex + 1),
        requestedK: SYNTHETIC_SHOWN_PER_MEMBER,
        algorithmVersion: fixture.algorithmVersion,
        configVersion: fixture.configVersion,
        requestedAt: fixture.requestedAt,
        scheduledAtSnapshot: new Date(
          fixture.requestedAt.getTime() + 9 * 60 * 60 * 1000,
        ),
      });
      await repository.create(syntheticRun);
      const memberIds = syntheticParticipants.slice(0, fixture.groupSize);
      const candidates = fixture.categories.map((category, candidateIndex) => {
        const candidateId = stableUuid(
          84 + fixture.runIndex,
          candidateIndex + 1,
        );
        return {
          ...candidate(runId, candidateId),
          canonicalCandidateKey: `synthetic:${fixture.runIndex}:${candidateIndex}`,
          providerPlaceId: `redacted-provider-${fixture.runIndex}-${candidateIndex}`,
          name: `Synthetic ${category} ${candidateIndex}`,
          providerTypes: [category],
          sourceCategories: [category],
          finalRank: candidateIndex + 1,
          rating0To5: 4.9 - candidateIndex / 10,
          avgEtaSeconds: 240 + candidateIndex * 90,
          maxEtaSeconds: 300 + candidateIndex * 120,
          scheduledOpeningStatus:
            candidateIndex === 0 ? ('UNKNOWN' as const) : ('OPEN' as const),
        };
      });
      const features = memberIds.flatMap((participant, participantIndex) =>
        candidates.map((candidateRow, candidateIndex) => ({
          ...memberFeature(runId, candidateRow.id, participant),
          id: stableUuid(
            100 + fixture.runIndex,
            participantIndex * SYNTHETIC_CANDIDATES_PER_RUN +
              candidateIndex +
              1,
          ),
          canonicalCandidateKey: candidateRow.canonicalCandidateKey,
          etaSeconds: candidateRow.avgEtaSeconds + participantIndex * 15,
          distanceMeters: 400 + candidateIndex * 100,
          staticDurationSeconds: candidateRow.avgEtaSeconds,
          travelUtility: 0.9 - candidateIndex * 0.08,
          preferenceUtility:
            candidateIndex === 4 ? 0.1 : 0.8 - candidateIndex * 0.05,
          placeQualityUtility: 0.8,
          memberUtility: 0.85 - candidateIndex * 0.07,
          rankingUtility: 0.85 - candidateIndex * 0.07,
        })),
      );
      const places = candidates.map((candidateRow, candidateIndex) => ({
        ...place(
          runId,
          candidateRow.id,
          candidateRow.canonicalCandidateKey,
          candidateIndex + 1,
        ),
        groupUtility: 0.85 - candidateIndex * 0.07,
        candidateLeastMiseryUtility: 0.75 - candidateIndex * 0.07,
        avgEtaSeconds: candidateRow.avgEtaSeconds,
        maxEtaSeconds: candidateRow.maxEtaSeconds,
        scheduledOpeningStatus: candidateRow.scheduledOpeningStatus,
      }));
      await repository.complete(
        runId,
        {
          candidates,
          memberFeatures: features,
          places,
          effectiveK: 5,
          warnings:
            fixture.runIndex % 10 === 0 ? ['SYNTHETIC_MISSING_CONTEXT'] : [],
          randomSeed: `synthetic-seed-${fixture.runIndex}`,
          routeBatchCount: 1,
          routeElementCount: features.length,
          routingPreferenceEffective: 'TRAFFIC_UNAWARE',
          weatherPolicyEffective: 'OFF',
          readyEventId: stableUuid(200, fixture.runIndex + 1),
        },
        new Date(fixture.requestedAt.getTime() + 1_000),
      );
      for (const [participantIndex, participant] of memberIds.entries()) {
        for (let rank = 1; rank <= SYNTHETIC_SHOWN_PER_MEMBER; rank += 1) {
          const candidateRow = candidates[rank - 1]!;
          impressions.push({
            eventId: stableUuid(
              300 + fixture.runIndex,
              participantIndex * SYNTHETIC_SHOWN_PER_MEMBER + rank,
            ),
            runId,
            meetupParticipantId: participant,
            canonicalCandidateKey: candidateRow.canonicalCandidateKey,
            rank,
            payloadHash: 'b'.repeat(64),
            shownAt: new Date(fixture.requestedAt.getTime() + rank * 1_000),
            createdAt: fixture.requestedAt,
          });
        }
        feedback.push({
          eventId: stableUuid(500 + fixture.runIndex, participantIndex * 3 + 1),
          runId,
          meetupParticipantId: participant,
          eventType: 'PLACE_VOTED',
          canonicalCandidateKey: candidates[1]!.canonicalCandidateKey,
          fromCanonicalCandidateKey: null,
          payloadHash: 'c'.repeat(64),
          occurredAt: new Date(fixture.requestedAt.getTime() + 10_000),
          metadata: {},
          createdAt: fixture.requestedAt,
        });
        feedback.push({
          eventId: stableUuid(500 + fixture.runIndex, participantIndex * 3 + 2),
          runId,
          meetupParticipantId: participant,
          eventType: 'NAVIGATION_OPENED',
          canonicalCandidateKey: candidates[2]!.canonicalCandidateKey,
          fromCanonicalCandidateKey: null,
          payloadHash: 'd'.repeat(64),
          occurredAt: new Date(fixture.requestedAt.getTime() + 11_000),
          metadata: {},
          createdAt: fixture.requestedAt,
        });
      }
      feedback.push({
        eventId: stableUuid(500 + fixture.runIndex, 99),
        runId,
        meetupParticipantId: null,
        eventType: 'MEETUP_PLACE_SELECTED',
        canonicalCandidateKey: candidates[0]!.canonicalCandidateKey,
        fromCanonicalCandidateKey: null,
        payloadHash: 'e'.repeat(64),
        occurredAt: new Date(fixture.requestedAt.getTime() + 12_000),
        metadata: {},
        createdAt: fixture.requestedAt,
      });
    }
    await db.getRepository(RecommendationImpressionEntity).insert(impressions);
    await db.getRepository(RecommendationFeedbackEventEntity).insert(feedback);
    const source = new TypeOrmOfflineEvaluationSource(db);
    const input = {
      from: new Date('2026-01-01T00:00:00.000Z'),
      to: new Date('2026-04-01T00:00:00.000Z'),
      generatedAt: new Date('2026-04-02T00:00:00.000Z'),
    };
    const dataset = await new OfflineDatasetBuilderService(
      source,
      'matrix-salt',
    ).build(input);
    const expectedMemberFeatures = matrix.reduce(
      (total, fixture) =>
        total + fixture.groupSize * SYNTHETIC_CANDIDATES_PER_RUN,
      0,
    );
    const expectedImpressions = matrix.reduce(
      (total, fixture) =>
        total + fixture.groupSize * SYNTHETIC_SHOWN_PER_MEMBER,
      0,
    );
    expect(expectedMemberFeatures).toBeGreaterThanOrEqual(2_000);
    expect(expectedImpressions).toBeGreaterThanOrEqual(1_000);
    const matrixRunIds = new Set(
      matrix.map((fixture) => stableUuid(82, fixture.runIndex + 1)),
    );
    expect(
      dataset.rows.filter((row) => matrixRunIds.has(row.runId)),
    ).toHaveLength(expectedImpressions);
    expect(
      dataset.rows.some((row) => row.canonicalCandidateKey.endsWith(':5')),
    ).toBe(false);
    expect(dataset.rows.some((row) => row.label === 3)).toBe(true);
    expect(dataset.rows.some((row) => row.label === 2)).toBe(true);
    expect(dataset.rows.some((row) => row.label === 1)).toBe(true);
    expect(dataset.rows.some((row) => row.label === 0)).toBe(true);
    expect(dataset.dataQuality.notShownCandidateCount).toBeGreaterThanOrEqual(
      SYNTHETIC_OFFLINE_RUN_COUNT,
    );
    const report = await createOfflineEvaluator(
      source,
      RECOMMENDATION_CONFIG_DEV_V1,
    ).evaluate({ ...input, k: 5 });
    expect(report.map((entry) => entry.strategy)).toEqual([
      'min-sum',
      'min-max',
      'fair-pareto-v1',
    ]);
    report.forEach((entry) => {
      expect(entry.status).toBe('OK');
      expect(Object.keys(entry.breakdown.groupSize)).toEqual(
        expect.arrayContaining(['2', '3', '5']),
      );
      expect(Object.keys(entry.breakdown.category)).toEqual(
        expect.arrayContaining([
          'bar',
          'cafe',
          'movie_theater',
          'park',
          'restaurant',
        ]),
      );
      expect(
        Object.keys(entry.breakdown.algorithmConfigVersion).sort(),
      ).toEqual(
        [
          ...new Set(
            matrix.map((row) => `${row.algorithmVersion}:${row.configVersion}`),
          ),
        ].sort(),
      );
    });
  }, 120_000);

  it('dry-runs and concurrently cleans only expired unprotected run roots', async () => {
    const expiredOne = run();
    const expiredTwo = run();
    const protectedRun = run();
    await Promise.all([
      repository.create(expiredOne),
      repository.create(expiredTwo),
      repository.create(protectedRun),
    ]);
    await Promise.all([
      repository.fail(expiredOne.id, 'PLACE_SEARCH_UNAVAILABLE', new Date()),
      repository.fail(expiredTwo.id, 'PLACE_SEARCH_UNAVAILABLE', new Date()),
      repository.fail(protectedRun.id, 'PLACE_SEARCH_UNAVAILABLE', new Date()),
    ]);
    await db.query(
      `UPDATE recommendation_runs SET completed_at = '2000-01-01T00:00:00Z'
       WHERE id = ANY($1::uuid[])`,
      [[expiredOne.id, expiredTwo.id, protectedRun.id]],
    );
    await db.query(
      `INSERT INTO recommendation_run_holds (run_id, reason)
       VALUES ($1, 'legal_hold')`,
      [protectedRun.id],
    );
    const retention = new RunRecommendationSnapshotRetentionUseCase(
      new TypeOrmRecommendationSnapshotRetention(db),
    );
    const policy = {
      version: 'fixture-retention-v1',
      failedBefore: new Date('2001-01-01T00:00:00Z'),
      unusedCompletedBefore: new Date('2001-01-01T00:00:00Z'),
      engagedBefore: new Date('2001-01-01T00:00:00Z'),
      batchSize: 10,
      enabled: true,
    };
    await expect(retention.execute(policy, true)).resolves.toMatchObject({
      deleted: 0,
      eligible: 2,
      protected: 1,
      dryRun: true,
    });
    const results = await Promise.all([
      retention.execute(policy, false),
      retention.execute(policy, false),
    ]);
    expect(results.reduce((total, result) => total + result.deleted, 0)).toBe(
      2,
    );
    await expect(
      repository.findById(meetupId, expiredOne.id),
    ).resolves.toBeNull();
    await expect(
      repository.findById(meetupId, expiredTwo.id),
    ).resolves.toBeNull();
    await expect(
      repository.findById(meetupId, protectedRun.id),
    ).resolves.toMatchObject({
      id: protectedRun.id,
    });
  });
});

function candidate(runId: string, id: string) {
  return {
    id,
    runId,
    canonicalCandidateKey: 'google-places:faulted',
    provider: 'google-places',
    providerPlaceId: 'faulted',
    name: 'Faulted',
    latitude: 10.7,
    longitude: 106.7,
    providerTypes: ['cafe'],
    sourceCategories: ['cafe'],
    sourcePages: [1],
    filterStatus: 'ELIGIBLE' as const,
    filterReason: null,
    createdAt: new Date(),
    normalizedTags: ['cafe'],
    rating0To5: 4,
    userRatingCount: 10,
    finalRank: 1,
    groupUtility: 0.7,
    candidateLeastMiseryUtility: 0.6,
    paretoLevel: 1,
    inclusionProbability: 1,
    avgEtaSeconds: 300,
    maxEtaSeconds: 300,
    etaRangeSeconds: 0,
    scheduledOpeningStatus: 'OPEN' as const,
    openingEvidence: null,
  };
}

function memberFeature(
  runId: string,
  candidateId: string,
  participantId: string,
) {
  return {
    id: randomUUID(),
    runId,
    candidateId,
    participantId,
    canonicalCandidateKey: 'google-places:faulted',
    etaSeconds: 300,
    distanceMeters: 1000,
    matchedTags: [],
    missingFlags: [],
    travelUtility: 0.7,
    preferenceUtility: 0.7,
    placeQualityUtility: 0.7,
    memberUtility: 0.7,
    routeStatus: 'OK' as const,
    createdAt: new Date(),
  };
}

function place(
  runId: string,
  candidateId: string,
  canonicalCandidateKey: string,
  rank: number,
): RecommendationPlaceSnapshot {
  return {
    id: randomUUID(),
    runId,
    candidateId,
    canonicalCandidateKey,
    rank,
    groupUtility: 0.7,
    candidateLeastMiseryUtility: 0.6,
    paretoLevel: 1,
    inclusionProbability: 1,
    avgEtaSeconds: 300,
    maxEtaSeconds: 300,
    etaRangeSeconds: 0,
    scheduledOpeningStatus: 'OPEN',
    openingEvidence: null,
    explanation: {
      summaryCode: 'FAIR_PARETO_RANKED',
      facts: [
        { key: 'rank', value: rank, unit: 'COUNT', source: 'ENGINE' },
        { key: 'avgEtaSeconds', value: 300, unit: 'SECOND', source: 'ROUTES' },
      ],
      warnings: [],
    },
    createdAt: new Date(),
  };
}

async function assertResultSchema(db: DataSource, schema: string) {
  const columns = await db.query<Array<{ column_name: string }>>(
    `SELECT column_name FROM information_schema.columns
      WHERE table_schema = $1 AND table_name = 'recommendation_places'`,
    [schema],
  );
  expect(columns.map((row) => row.column_name)).toEqual(
    expect.arrayContaining([
      'run_id',
      'candidate_id',
      'rank',
      'group_utility',
      'candidate_least_misery_utility',
      'explanation',
    ]),
  );
}

async function assertTemporalSchema(db: DataSource, schema: string) {
  const columns = await db.query<
    Array<{
      table_name: string;
      column_name: string;
      data_type: string;
      is_nullable: 'YES' | 'NO';
    }>
  >(
    `SELECT table_name, column_name, data_type, is_nullable
       FROM information_schema.columns
      WHERE table_schema = $1
        AND (
          (table_name = 'recommendation_runs' AND column_name IN (
            'provider_request_options_version', 'opening_filter',
            'opening_evaluator_version', 'requested_at', 'scheduled_at_snapshot'
          ))
          OR (table_name = 'recommendation_candidates' AND column_name IN (
            'scheduled_opening_status', 'opening_evidence'
          ))
        )
      ORDER BY table_name, column_name`,
    [schema],
  );
  expect(columns).toEqual([
    {
      table_name: 'recommendation_candidates',
      column_name: 'opening_evidence',
      data_type: 'jsonb',
      is_nullable: 'YES',
    },
    {
      table_name: 'recommendation_candidates',
      column_name: 'scheduled_opening_status',
      data_type: 'character varying',
      is_nullable: 'YES',
    },
    {
      table_name: 'recommendation_runs',
      column_name: 'opening_evaluator_version',
      data_type: 'character varying',
      is_nullable: 'NO',
    },
    {
      table_name: 'recommendation_runs',
      column_name: 'opening_filter',
      data_type: 'character varying',
      is_nullable: 'NO',
    },
    {
      table_name: 'recommendation_runs',
      column_name: 'provider_request_options_version',
      data_type: 'character varying',
      is_nullable: 'NO',
    },
    {
      table_name: 'recommendation_runs',
      column_name: 'requested_at',
      data_type: 'timestamp with time zone',
      is_nullable: 'NO',
    },
    {
      table_name: 'recommendation_runs',
      column_name: 'scheduled_at_snapshot',
      data_type: 'timestamp with time zone',
      is_nullable: 'NO',
    },
  ]);
  const constraints = await db.query<Array<{ conname: string }>>(
    `SELECT conname
       FROM pg_constraint
      WHERE connamespace = $1::regnamespace
        AND conname IN (
          'chk_recommendation_runs_opening_filter',
          'chk_recommendation_candidates_scheduled_opening'
        )
      ORDER BY conname`,
    [schema],
  );
  expect(constraints).toEqual([
    { conname: 'chk_recommendation_candidates_scheduled_opening' },
    { conname: 'chk_recommendation_runs_opening_filter' },
  ]);
}
