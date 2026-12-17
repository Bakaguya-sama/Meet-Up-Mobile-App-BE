import { AddDirectMeetupPlace1792480000000 } from '../src/infrastructure/database/migrations/1792480000000-add-direct-meetup-place';
import { SetMeetupMemberPreferenceUseCase } from '../src/bounded-contexts/meetups/application/use-cases/set-meetup-member-preference.use-case';
import { RenameNotificationDeliveries1792440000000 } from '../src/infrastructure/database/migrations/1792440000000-rename-notification-deliveries';
import { ScheduleOutboxPushDelivery1792430000000 } from '../src/infrastructure/database/migrations/1792430000000-schedule-outbox-push-delivery';
import { VersionMeetupSchedulesAndCollections1792420000000 } from '../src/infrastructure/database/migrations/1792420000000-version-meetup-schedules-and-collections';
import { FinalizeMeetupTimePolls1792410000000 } from '../src/infrastructure/database/migrations/1792410000000-finalize-meetup-time-polls';
import { AddMeetupSchedulePolls1792400000000 } from '../src/infrastructure/database/migrations/1792400000000-add-meetup-schedule-polls';
import { AddMeetupTravelMode1792390000000 } from '../src/infrastructure/database/migrations/1792390000000-add-meetup-travel-mode';
import { ActivityTagEntity } from '../src/bounded-contexts/auth/infrastructure/persistence/typeorm/entities/activity-tag.typeorm-entity';
import { TypeOrmUserPreferenceRepository } from '../src/bounded-contexts/auth/infrastructure/persistence/typeorm/typeorm-user-preference-repository';
import { DropTaxonomyRolloutColumns1792380000000 } from '../src/infrastructure/database/migrations/1792380000000-drop-taxonomy-rollout-columns';
import { AddDiverseActivityTags1792370000000 } from '../src/infrastructure/database/migrations/1792370000000-add-diverse-activity-tags';
import { AddActivityTaxonomy1792350000000 } from '../src/infrastructure/database/migrations/1792350000000-add-activity-taxonomy';
import { AddMeetupTravelLimit1792360000000 } from '../src/infrastructure/database/migrations/1792360000000-add-meetup-travel-limit';
import { KeepLatestPreferenceConfirmation1792340000000 } from '../src/infrastructure/database/migrations/1792340000000-keep-latest-preference-confirmation';
import { PreferenceCollectionRounds1792330000000 } from '../src/infrastructure/database/migrations/1792330000000-preference-collection-rounds';
import { AddMeetupParticipantBudget1792310000000 } from '../src/infrastructure/database/migrations/1792310000000-add-meetup-participant-budget';
import { PreferenceConfirmationsAndRunFreshness1792320000000 } from '../src/infrastructure/database/migrations/1792320000000-preference-confirmations-and-run-freshness';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { CreateAuthTables1760000001000 } from '../src/infrastructure/database/migrations/1760000001000-create-auth-tables';
import { CreateUserPreferencesTables1760000002000 } from '../src/infrastructure/database/migrations/1760000002000-create-user-preferences-tables';
import { CreateMeetupParticipantPreferencesTable1792070001000 } from '../src/infrastructure/database/migrations/1792070001000-create-meetup-participant-preferences-table';
import { ParticipantPreferenceEntity } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/entities/participant-preference.typeorm-entity';
import { CreateFriendshipsTable1760000003000 } from '../src/infrastructure/database/migrations/1760000003000-create-friendships-table';
import { CreateOutboxEventsTable1760000006000 } from '../src/infrastructure/database/migrations/1760000006000-create-outbox-events-table';
import { CreateMeetupsTables1792070000000 } from '../src/infrastructure/database/migrations/1792070000000-create-meetups-tables';
import { CreateRecommendationRunBaseline1792080000000 } from '../src/infrastructure/database/migrations/1792080000000-create-recommendation-run-baseline';
import { AddRecommendationRankingSnapshots1792090000000 } from '../src/infrastructure/database/migrations/1792090000000-add-recommendation-ranking-snapshots';
import { AddRecommendationTemporalContext1792100000000 } from '../src/infrastructure/database/migrations/1792100000000-add-recommendation-temporal-context';
import { CreateRecommendationResults1792110000000 } from '../src/infrastructure/database/migrations/1792110000000-create-recommendation-results';
import { AddMeetupVoting1792150000000 } from '../src/infrastructure/database/migrations/1792150000000-add-meetup-voting';
import { MeetupTimePollEntity } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/entities/meetup-time-poll.typeorm-entity';
import { MeetupTimeOptionEntity } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/entities/meetup-time-option.typeorm-entity';
import { MeetupEntity } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/entities/meetup.typeorm-entity';
import { ParticipantEntity } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/entities/participant.typeorm-entity';
import { TypeOrmMeetupRepository } from '../src/bounded-contexts/meetups/infrastructure/persistence/typeorm/typeorm-meetup-repository';
import { OutboxEventTypeOrmEntity } from '../src/infrastructure/outbox/persistence/outbox-event.typeorm-entity';
import { Meetup } from '../src/bounded-contexts/meetups/domain/aggregates/meetup.aggregate';
import { isIntegrationEvent } from '../src/shared-kernel/application/integration-event.contract';
import { FriendshipEntity } from '../src/bounded-contexts/friends/infrastructure/persistence/typeorm/entities/friendship.typeorm-entity';
import { TypeOrmFriendshipRepository } from '../src/bounded-contexts/friends/infrastructure/persistence/typeorm/typeorm-friendship-repository';
import { FriendshipReader } from '../src/bounded-contexts/friends/application/public/friendship-reader';
import { UserAccountEntity } from '../src/bounded-contexts/auth/infrastructure/persistence/typeorm/entities/user-account.typeorm-entity';
import { TypeOrmUserDirectory } from '../src/bounded-contexts/auth/infrastructure/persistence/typeorm/typeorm-user-directory';
import { InviteeEligibilityAdapter } from '../src/bounded-contexts/meetups/infrastructure/adapters/invitee-eligibility.adapter';

const databaseUrl = process.env.DATABASE_URL;
// Each suite still creates an isolated schema in the local DATABASE_URL database.
const integration = databaseUrl ? describe : describe.skip;

integration('Meetup PostgreSQL transactions and migrations', () => {
  const schema = `meetup_test_${randomUUID().replaceAll('-', '')}`;
  const alice = randomUUID(),
    bob = randomUUID(),
    carol = randomUUID();
  let bootstrap: DataSource;
  let db: DataSource;
  let store: TypeOrmMeetupRepository;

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
        ActivityTagEntity,
        MeetupEntity,
        MeetupTimePollEntity,
        MeetupTimeOptionEntity,
        ParticipantEntity,
        ParticipantPreferenceEntity,
        OutboxEventTypeOrmEntity,
        FriendshipEntity,
        UserAccountEntity,
      ],
      migrations: [
        CreateAuthTables1760000001000,
        CreateUserPreferencesTables1760000002000,
        CreateFriendshipsTable1760000003000,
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
      ],
    }).initialize();
    await db.runMigrations();
    // Prove the notification and poll migrations are reversible before inserting fixtures.
    await db.undoLastMigration(); // direct meetup place
    await db.undoLastMigration(); // notification delivery table rename
    await db.undoLastMigration();
    await db.undoLastMigration();
    await db.undoLastMigration();
    await db.runMigrations();
    store = new TypeOrmMeetupRepository(db);
    await seedUsers([alice, bob, carol]);
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    if (bootstrap?.isInitialized) {
      await bootstrap.query(`DROP SCHEMA "${schema}" CASCADE`);
      await bootstrap.destroy();
    }
  });

  async function seedUsers(ids: string[]) {
    await db.query(
      `INSERT INTO user_accounts (id, email, display_name, created_at, updated_at) SELECT id, id::text || '@test.invalid', 'Test', NOW(), NOW() FROM unnest($1::uuid[]) AS id`,
      [ids],
    );
  }
  function aggregate(inviteeIds = [bob]) {
    return Meetup.create(
      {
        id: randomUUID(),
        organizerId: alice,
        organizerParticipantId: randomUUID(),
        title: 'Coffee',
        description: null,
        scheduledAt: new Date(Date.now() + 7200000),
        invitationDeadlineAt: new Date(Date.now() + 3600000),
        placeType: 'cafe',
        searchRadiusM: 5000,
        recommendationMode: 'balanced',
        invitees: inviteeIds.map((userId) => ({ id: randomUUID(), userId })),
      },
      new Date(),
    );
  }
  async function create() {
    const meetup = aggregate();
    await store.insert(meetup);
    return meetup.snapshot().id;
  }
  const deliveries = (id: string) =>
    db
      .getRepository(OutboxEventTypeOrmEntity)
      .createQueryBuilder('event')
      .where("event.payload->>'meetupId' = :id", { id })
      .getMany();

  it('stores poll options atomically, protects their membership, and guards a lossy down migration', async () => {
    const now = new Date();
    const time = (minutes: number) => new Date(now.getTime() + minutes * 60_000);
    const { participants: [host, invitee], ...base } = aggregate().snapshot();
    const pending = (duplicateId = false) => {
      const firstOptionId = randomUUID();
      return Meetup.create({
        ...base,
        id: randomUUID(),
        organizerParticipantId: randomUUID(),
        organizerId: host.userId,
        invitees: [{ id: randomUUID(), userId: invitee.userId }],
        scheduledAt: null,
        preferenceDeadlineAt: time(30),
        timePoll: {
          id: randomUUID(), deadlineAt: time(30),
          options: [
            { id: firstOptionId, scheduledAt: time(90) },
            { id: duplicateId ? firstOptionId : randomUUID(), scheduledAt: time(120) },
          ],
        },
      }, now);
    };
    const rejected = pending(true);
    await expect(store.insert(rejected)).rejects.toMatchObject({ code: '23505' });
    const rejectedId = rejected.snapshot().id;
    expect(await db.query('SELECT id FROM meetup_sessions WHERE id = $1', [rejectedId])).toEqual([]);
    expect(await db.query('SELECT id FROM meetup_participants WHERE meetup_id = $1', [rejectedId])).toEqual([]);
    expect(await deliveries(rejectedId)).toEqual([]);

    const fixedId = await create();
    const meetup = pending();
    const { id, timePoll } = meetup.snapshot();
    await store.insert(meetup);
    try {
      expect(await store.findVisible(id, bob)).toMatchObject({ scheduledAt: null, timePoll });
      const [{ id: wrongMember }] = await db.query('SELECT id FROM meetup_participants WHERE meetup_id = $1 LIMIT 1', [fixedId]);
      const [{ id: member }] = await db.query('SELECT id FROM meetup_participants WHERE meetup_id = $1 AND user_id = $2', [id, bob]);
      const vote = (participantId: string, optionId: string) => db.query(
        'INSERT INTO meetup_time_votes (poll_id, meetup_id, participant_id, option_id) VALUES ($1, $2, $3, $4)',
        [timePoll!.id, id, participantId, optionId],
      );
      await expect(vote(wrongMember, timePoll!.options[0].id)).rejects.toMatchObject({ code: '23503' });
      await vote(member, timePoll!.options[0].id);
      await vote(member, timePoll!.options[1].id);
      await expect(vote(member, timePoll!.options[0].id)).rejects.toMatchObject({ code: '23505' });
      expect((await store.findVisible(id, alice))?.timePollVotes?.counts).toEqual({});
      await store.updateLocked(id, (meetup) => { meetup.acceptViaInviteLink(bob, new Date()); });
      expect((await store.findVisible(id, alice))?.timePollVotes?.counts).toMatchObject({
        [timePoll!.options[0].id]: 1, [timePoll!.options[1].id]: 1,
      });
      expect((await store.findVisible(id, bob))?.timePollVotes?.counts).toBeUndefined();
      await store.updateLocked(id, (meetup) => { meetup.leave(bob, new Date()); });
      expect((await store.findVisible(id, alice))?.timePollVotes?.counts).toEqual({});
      expect(await db.query('SELECT option_id FROM meetup_time_votes WHERE poll_id = $1', [timePoll!.id])).toHaveLength(2);
      await db.undoLastMigration(); // direct meetup place
      await db.undoLastMigration(); // notification delivery table rename
      await db.undoLastMigration(); // scheduled outbox delivery
      await db.undoLastMigration(); // versioned schedules and collections
      await db.undoLastMigration(); // phase 9.2 has no closed data
      try {
        await expect(db.undoLastMigration()).rejects.toThrow('Schedule data exists');
      } finally {
        await db.runMigrations();
      }
      expect((await store.findById(fixedId))?.scheduledAt?.getTime()).toBeGreaterThan(now.getTime());
      expect((await store.findById(id))?.timePoll).toEqual(timePoll);
      await db.query('DELETE FROM meetup_time_votes WHERE poll_id = $1', [timePoll!.id]);
      await db.query('UPDATE meetup_time_polls SET deadline_at = NOW() WHERE id = $1', [timePoll!.id]);
      await db.query('UPDATE meetup_sessions SET invitation_deadline_at = NOW() WHERE id = $1', [id]);
      await store.updateLocked(id, (meetup) => {
        meetup.finalizeTimePoll(alice, { optionId: timePoll!.options[0].id, requestHash: 'a'.repeat(64) }, new Date());
      });
      await db.undoLastMigration(); // direct meetup place
      await db.undoLastMigration(); // notification delivery table rename
      try {
        await expect(db.undoLastMigration()).rejects.toThrow(
          'Scheduling or chat delivery data exists',
        );
      } finally {
        await db.runMigrations();
      }
      expect((await store.findVisible(id, alice))?.timePoll).toMatchObject({
        chosenOptionId: timePoll!.options[0].id,
      });
      expect((await store.findById(id))?.scheduledAt?.getTime()).toBe(
        timePoll!.options[0].scheduledAt.getTime(),
      );
    } finally {
      await db.query(
        "DELETE FROM outbox_events WHERE payload->>'meetupId' = $1",
        [id],
      );
      await db.query('DELETE FROM meetup_sessions WHERE id IN ($1, $2)', [
        id,
        fixedId,
      ]);
    }
  });

  it('checks an expired deadline after acquiring the meetup write lock', async () => {
    const meetupId = await create();
    const holder = db.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    try {
      const [{ pid }] = await holder.query('SELECT pg_backend_pid() AS pid');
      await holder.query('UPDATE meetup_sessions SET preference_deadline_at = NOW() WHERE id = $1', [meetupId]);
      const outcome = store.updateLocked(meetupId, (meetup) => {
        meetup.setParticipantPreferences(bob, [], 200, new Date());
      }).then(
        () => null,
        (error: unknown) => error,
      );
      // Wait for the other connection to reach the locked row while the deadline is uncommitted.
      let waiting = false;
      for (let attempt = 0; attempt < 80 && !waiting; attempt++) {
        const [{ blocked }] = await db.query(
          'SELECT EXISTS (SELECT FROM pg_stat_activity WHERE $1::int = ANY(pg_blocking_pids(pid))) AS blocked',
          [pid],
        );
        waiting = blocked;
        if (!waiting) await new Promise((resolve) => setTimeout(resolve, 25));
      }
      expect(waiting).toBe(true);
      await holder.commitTransaction();
      expect(await outcome).toMatchObject({ code: 'PREFERENCE_DEADLINE_PASSED' });
      expect((await store.findById(meetupId))?.participants.find((member) => member.userId === bob)?.budgetVnd).toBeNull();
    } finally {
      if (holder.isTransactionActive) await holder.rollbackTransaction();
      await holder.release();
      await db.query('DELETE FROM meetup_sessions WHERE id = $1', [meetupId]);
    }
  });

  it('rolls back the poll decision if the combined early closure fails to persist', async () => {
    const at = new Date();
    const after = (minutes: number) => new Date(at.getTime() + minutes * 60_000);
    const deadlineAt = after(30);
    const option = { id: randomUUID(), scheduledAt: after(120) };
    const fixture = Meetup.reconstitute({
      ...aggregate().snapshot(),
      scheduledAt: null,
      preferenceDeadlineAt: deadlineAt,
      timePoll: {
        id: randomUUID(),
        deadlineAt,
        options: [option, { id: randomUUID(), scheduledAt: after(150) }],
      },
    });
    const { id } = fixture.snapshot();
    await store.insert(fixture);
    try {
      await db.query(`ALTER TABLE meetup_sessions ADD CONSTRAINT reject_combined_closure CHECK (id <> '${id}'::uuid OR preference_closed_at IS NULL)`);
      try {
        await expect(store.updateLocked(id, (meetup) => {
          meetup.closePreferenceCollectionEarly(alice, 1, at, { optionId: option.id, requestHash: 'b'.repeat(64) });
        })).rejects.toMatchObject({ code: '23514', constraint: 'reject_combined_closure' });
      } finally {
        await db.query('ALTER TABLE meetup_sessions DROP CONSTRAINT reject_combined_closure');
      }
      const unchanged = await store.findById(id);
      expect(unchanged).toMatchObject({ scheduledAt: null, preferenceClosedAt: null });
      expect(unchanged?.timePoll?.closedAt).toBeUndefined();
      expect(unchanged?.timePoll?.chosenOptionId).toBeUndefined();
      await store.updateLocked(id, (meetup) => {
        meetup.closePreferenceCollectionEarly(alice, 1, at, { optionId: option.id, requestHash: 'b'.repeat(64) });
      });
      expect(await store.findById(id)).toMatchObject({
        preferenceClosedAt: at,
        scheduledAt: option.scheduledAt,
        timePoll: { chosenOptionId: option.id, closedAt: at },
      });
    } finally {
      await db.query(
        "DELETE FROM outbox_events WHERE payload->>'meetupId' = $1",
        [id],
      );
      await db.query('DELETE FROM meetup_sessions WHERE id = $1', [id]);
    }
  });

  it('rolls back archived inputs and the new poll when a restart fails', async () => {
    const meetup = aggregate();
    const state = meetup.snapshot();
    const id = state.id;
    const pollId = randomUUID();
    const now = new Date();
    const deadlineAt = new Date(now.getTime() + 30 * 60_000);
    const poll = {
      id: pollId, deadlineAt,
      options: [120, 130].map((minutes) => ({ id: randomUUID(), scheduledAt: new Date(now.getTime() + minutes * 60_000) })),
      collectionStart: { requestId: randomUUID(), requestHash: 'b'.repeat(64) },
    };
    const restart = () => store.updateLocked(id, (current) => {
      current.startNewCollection(alice, 0, poll, now);
    });
    await store.insert(meetup);
    try {
      await store.updateLocked(id, (current) => { current.setParticipantPreferences(alice, [{ activityTagId: 1, level: 'high' }], 5000, now); });
      await db.query(`ALTER TABLE meetup_sessions ADD CONSTRAINT reject_new_collection CHECK (id <> '${id}'::uuid OR collection_cycle = 1)`);
      try {
        await expect(restart()).rejects.toMatchObject({ code: '23514', constraint: 'reject_new_collection' });
      } finally {
        await db.query('ALTER TABLE meetup_sessions DROP CONSTRAINT reject_new_collection');
      }
      expect(await store.findById(id)).toMatchObject({ collectionCycle: 1, scheduledAt: state.scheduledAt });
      expect(await db.query('SELECT id FROM meetup_time_polls WHERE id = $1', [pollId])).toEqual([]);
      expect(await db.query('SELECT input FROM meetup_preference_history WHERE meetup_id = $1', [id])).toEqual([]);
      expect((await store.findById(id))?.participants.find((member) => member.userId === alice)?.budgetVnd).toBe(5000);
      await restart();
      expect(await store.findById(id)).toMatchObject({ collectionCycle: 2, scheduledAt: null });
      const runner = db.createQueryRunner();
      await runner.startTransaction();
      try {
        await expect(
          new VersionMeetupSchedulesAndCollections1792420000000().down(runner),
        ).rejects.toThrow('Versioned scheduling data exists');
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
      expect(await db.query("SELECT input->>'budgetVnd' AS budget FROM meetup_preference_history WHERE meetup_id = $1 AND participant_id = $2",
        [id, state.participants[0].id])).toEqual([{ budget: '5000' }]);
    } finally {
      await db.query('DELETE FROM meetup_sessions WHERE id = $1', [id]);
    }
  });

  it('serializes an early closure with a competing preference write', async () => {
    const meetup = Meetup.reconstitute({
      ...aggregate().snapshot(),
      preferenceDeadlineAt: new Date(Date.now() + 1_800_000),
    });
    await store.insert(meetup);
    const { id } = meetup.snapshot();
    let ready!: () => void;
    let release!: () => void;
    const locked = new Promise<void>((resolve) => { ready = resolve; });
    const proceed = new Promise<void>((resolve) => { release = resolve; });
    const closing = store.updateLocked(id, async (state) => {
      state.closePreferenceCollectionEarly(alice, 1, new Date());
      ready();
      await proceed;
    });
    try {
      await Promise.race([locked, closing]);
      const preferences = new SetMeetupMemberPreferenceUseCase(store, {
        getActiveTags: async () => [],
        getProfilePreference: async () => null,
      });
      const manual = preferences.execute(bob, id, [], 200).catch((error: unknown) => error);
      const confirmation = preferences.execute(bob, id, [], 300, randomUUID(), 1).catch((error: unknown) => error);
      release();
      await closing;
      for (const outcome of await Promise.all([manual, confirmation])) {
        expect(outcome).toMatchObject({ code: 'PREFERENCE_COLLECTION_CLOSED_EARLY' });
      }
      expect((await store.findById(id))?.participants.find((member) => member.userId === bob)?.budgetVnd).toBeNull();
    } finally {
      release();
      await closing;
      await db.query('DELETE FROM meetup_sessions WHERE id = $1', [id]);
    }
  });

  it('keeps the catalog and saved tags identical before and after dropping rollout metadata', async () => {
    const meetupId = await create();
    const [{ id: participantId }] = await db.query(
      'SELECT id FROM meetup_participants WHERE meetup_id = $1 AND user_id = $2', [meetupId, alice],
    );
    await db.query(
      'INSERT INTO meetup_participant_preferences (meetup_participant_id, activity_tag_id, updated_at) VALUES ($1, 36, NOW())',
      [participantId],
    );
    const catalog = () => new TypeOrmUserPreferenceRepository(db.manager).findActiveActivityTags();
    const current = await catalog();
    expect(current).toHaveLength(29);
    expect(await db.query('SELECT count(*)::int AS count FROM activity_tags')).toEqual([{ count: 34 }]);
    await db.undoLastMigration(); // direct meetup place
    await db.undoLastMigration(); // notification delivery table rename
    await db.undoLastMigration(); // scheduled outbox delivery
    await db.undoLastMigration(); // versioned schedules and collections
    await db.undoLastMigration(); // finalized time polls
    await db.undoLastMigration(); // meetup schedule polls
    await db.undoLastMigration(); // vehicle
    await db.undoLastMigration(); // rollout columns
    try {
      expect(await catalog()).toEqual(current);
      expect(await db.query('SELECT e1_only, diverse_only FROM activity_tags WHERE id IN (1, 20, 36) ORDER BY id')).toEqual([
        { e1_only: false, diverse_only: false },
        { e1_only: true, diverse_only: false },
        { e1_only: true, diverse_only: true },
      ]);
    } finally {
      await db.runMigrations();
    }
    expect(await catalog()).toEqual(current);
    try {
      expect(await db.query(
        'SELECT activity_tag_id FROM meetup_participant_preferences WHERE meetup_participant_id = $1', [participantId],
      )).toEqual([{ activity_tag_id: 36 }]);
    } finally {
      await db.query('DELETE FROM meetup_participant_preferences WHERE meetup_participant_id = $1', [participantId]);
    }
  });

  it('backfills E1 limits as null and prevents lossy schema rollback', async () => {
    const meetupId = await create();
    const [{ id: participantId, max_travel_seconds: initial }] = await db.query(
      'SELECT id, max_travel_seconds FROM meetup_participants WHERE meetup_id = $1 AND user_id = $2',
      [meetupId, alice],
    );
    expect(initial).toBeNull();
    const child = await db.query(
      "SELECT id, parent_activity_tag_id FROM activity_tags WHERE code = 'food_noodles'",
    );
    expect(child).toEqual([{ id: 20, parent_activity_tag_id: 1 }]);
    const set = (limit: number | null) => db.query(
      'UPDATE meetup_participants SET max_travel_seconds = $2 WHERE id = $1', [participantId, limit],
    );
    await expect(set(10801)).rejects.toMatchObject({ driverError: { code: '23514' } });
    const verifyRollbackGuard = async (migration: { down: (runner: ReturnType<DataSource['createQueryRunner']>) => Promise<void> }, message: string) => {
      const runner = db.createQueryRunner();
      await runner.connect();
      await runner.startTransaction();
      try {
        await expect(migration.down(runner)).rejects.toThrow(message);
      } finally {
        await runner.rollbackTransaction();
        await runner.release();
      }
    };
    try {
      await set(10800);
      await verifyRollbackGuard(new AddMeetupTravelLimit1792360000000(), 'Preserve existing travel limits');
      await db.query(
        'INSERT INTO meetup_participant_preferences (meetup_participant_id, activity_tag_id, updated_at) VALUES ($1, 20, NOW())',
        [participantId],
      );
      await verifyRollbackGuard(new AddActivityTaxonomy1792350000000(), 'Use the E1a flag to roll back');
    } finally {
      await set(null);
      await db.query('DELETE FROM meetup_participant_preferences WHERE meetup_participant_id = $1', [participantId]);
    }
  });

  it('checks vehicle values and migrates down and up on PostgreSQL', async () => {
    const meetupId = await create();
    const setMode = (mode: string | null) => db.query(
      'UPDATE meetup_participants SET travel_mode = $2 WHERE meetup_id = $1',
      [meetupId, mode],
    );
    await expect(setMode('BUS')).rejects.toMatchObject({ driverError: { code: '23514' } });
    await setMode('DRIVE');
    const migration = new AddMeetupTravelMode1792390000000();
    const runner = db.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      await expect(migration.down(runner)).rejects.toThrow('Preserve existing travel modes');
      await runner.rollbackTransaction();
      await setMode(null);
      await runner.startTransaction();
      await migration.down(runner);
      await migration.up(runner);
      const rows = await runner.query('SELECT travel_mode FROM meetup_participants WHERE meetup_id = $1', [meetupId]);
      expect(rows).toEqual([{ travel_mode: null }, { travel_mode: null }]);
    } finally {
      if (runner.isTransactionActive) await runner.rollbackTransaction();
      await runner.release();
      await setMode(null);
    }
  });

  it('migrates only unambiguous legacy confirmation receipts and restores them on down', async () => {
    const meetupId = await create();
    const single = randomUUID();
    const first = randomUUID();
    const second = randomUUID();
    const hash = 'a'.repeat(64);
    const response = { meetupId, budgetVnd: 0 };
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
    await db.undoLastMigration();
    await db.query(
      `INSERT INTO meetup_preference_confirmations (meetup_id, actor_id, suggestion_id, payload_hash, response)
       VALUES ($1, $2, $3, $6, $7), ($1, $8, $4, $6, $7), ($1, $8, $5, $6, $7)`,
      [meetupId, alice, single, first, second, hash, response, bob],
    );
    try {
      await db.runMigrations();
      expect(await db.query("SELECT to_regclass('meetup_preference_confirmations') AS table_name"))
        .toEqual([{ table_name: null }]);
      const receipts = await db.query(
        'SELECT user_id, latest_preference_confirmation AS receipt FROM meetup_participants WHERE meetup_id = $1',
        [meetupId],
      );
      expect(receipts).toEqual(expect.arrayContaining([
        { user_id: alice, receipt: { suggestionId: single, payloadHash: hash, response } },
        { user_id: bob, receipt: null },
      ]));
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
      await db.undoLastMigration();
      expect(await db.query(
        'SELECT actor_id, suggestion_id, response FROM meetup_preference_confirmations WHERE meetup_id = $1',
        [meetupId],
      )).toEqual([{ actor_id: alice, suggestion_id: single, response }]);
    } finally {
      await db.runMigrations();
    }
  });

  it('persists and maps fields, participants and valid events together', async () => {
    const id = await create();
    const state = await store.findVisible(id, alice);
    expect(state).toMatchObject({
      id,
      status: 'inviting',
      placeSelectionMode: 'RECOMMENDATION',
      recommendationMode: 'balanced',
      placeType: 'cafe',
    });
    expect(state?.participants).toHaveLength(2);
    const events = await deliveries(id);
    expect(events).toHaveLength(2);
    expect(events.every((event) => isIntegrationEvent(event.payload))).toBe(
      true,
    );
    expect(await store.findVisible(id, carol)).toBeNull();
  });

  it('persists selected preferences, preserves them on reinvite and clears them transactionally', async () => {
    const id = await create();
    await store.updateLocked(id, (meetup) =>
      meetup.respond(bob, 'accepted', new Date()),
    );
    await store.updateLocked(id, (meetup) =>
      meetup.setParticipantPreferences(
        bob,
        [{ activityTagId: 1, level: 'avoid' }],
        undefined,
        new Date(),
      ),
    );
    await store.updateLocked(id, (meetup) => meetup.leave(bob, new Date()));
    await store.updateLocked(id, (meetup) =>
      meetup.invite(alice, [{ id: randomUUID(), userId: bob }], new Date()),
    );
    const member = (await store.findVisible(id, alice))!.participants.find(
      (p) => p.userId === bob,
    )!;
    expect(member.preferences).toMatchObject([
      { activityTagId: 1, level: 'avoid' },
    ]);
    await store.updateLocked(id, (meetup) =>
      meetup.setParticipantPreferences(bob, [], undefined, new Date()),
    );
    expect(
      (await store.findVisible(id, alice))!.participants.find(
        (p) => p.userId === bob,
      )!.preferences,
    ).toEqual([]);
  });

  it('serializes competing accept/reject and emits exactly one response event', async () => {
    const id = await create();
    const results = await Promise.allSettled([
      store.updateLocked(id, (meetup) =>
        meetup.respond(bob, 'accepted', new Date()),
      ),
      store.updateLocked(id, (meetup) =>
        meetup.respond(bob, 'declined', new Date()),
      ),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    expect(
      (await deliveries(id)).filter(
        (event) => event.eventName === 'MeetupMemberChanged.v1',
      ),
    ).toHaveLength(1);
  });

  it('serializes cancellation against acceptance and always revokes active access', async () => {
    const id = await create();
    const results = await Promise.allSettled([
      store.updateLocked(id, (meetup) => meetup.cancel(alice, new Date())),
      store.updateLocked(id, (meetup) =>
        meetup.respond(bob, 'accepted', new Date()),
      ),
    ]);
    expect(results[0].status).toBe('fulfilled');
    expect((await store.findVisible(id, alice))?.status).toBe('cancelled');
    expect(await store.areAcceptedInActiveMeetup(id, [alice, bob])).toBe(false);
  });

  it('rolls back membership if outbox persistence fails', async () => {
    const id = await create();
    await db.query(
      `ALTER TABLE outbox_events ADD CONSTRAINT test_reject_member_event CHECK (event_name <> 'MeetupMemberChanged.v1') NOT VALID`,
    );
    try {
      await expect(
        store.updateLocked(id, (meetup) =>
          meetup.respond(bob, 'accepted', new Date()),
        ),
      ).rejects.toThrow();
      expect(
        (await store.findVisible(id, alice))?.participants.find(
          (p) => p.userId === bob,
        )?.status,
      ).toBe('invited');
      expect(await deliveries(id)).toHaveLength(2);
    } finally {
      await db.query(
        'ALTER TABLE outbox_events DROP CONSTRAINT test_reject_member_event',
      );
    }
  });

  it('rolls back creation and all participants if outbox insertion fails', async () => {
    const meetup = aggregate();
    await db.query(
      `ALTER TABLE outbox_events ADD CONSTRAINT test_reject_create_event CHECK (event_name <> 'MeetupCreated.v1') NOT VALID`,
    );
    try {
      await expect(store.insert(meetup)).rejects.toThrow();
      expect(
        await db
          .getRepository(MeetupEntity)
          .countBy({ id: meetup.snapshot().id }),
      ).toBe(0);
      expect(
        await db
          .getRepository(ParticipantEntity)
          .countBy({ meetupId: meetup.snapshot().id }),
      ).toBe(0);
    } finally {
      await db.query(
        'ALTER TABLE outbox_events DROP CONSTRAINT test_reject_create_event',
      );
    }
  });

  it('serializes reinvitations without duplicate participants or duplicate events', async () => {
    const id = await create();
    await store.updateLocked(id, (meetup) =>
      meetup.respond(bob, 'declined', new Date()),
    );
    const results = await Promise.allSettled(
      Array.from({ length: 2 }, () =>
        store.updateLocked(id, (meetup) =>
          meetup.invite(alice, [{ id: randomUUID(), userId: bob }], new Date()),
        ),
      ),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      await db.getRepository(ParticipantEntity).countBy({ meetupId: id }),
    ).toBe(2);
    expect(
      (await deliveries(id)).filter(
        (row) => row.payload.membershipStatus === 'invited',
      ),
    ).toHaveLength(2);
  });

  it('uses current accepted membership for both people and excludes departed users from reads', async () => {
    const id = await create();
    expect(await store.areAcceptedInActiveMeetup(id, [alice, bob])).toBe(false);
    await store.updateLocked(id, (meetup) =>
      meetup.respond(bob, 'accepted', new Date()),
    );
    expect(await store.areAcceptedInActiveMeetup(id, [alice, bob])).toBe(true);
    expect(await store.areAcceptedInActiveMeetup(id, [alice, carol])).toBe(
      false,
    );
    await store.updateLocked(id, (meetup) => meetup.leave(bob, new Date()));
    expect(await store.areAcceptedInActiveMeetup(id, [alice, bob])).toBe(false);
    expect(await store.findVisible(id, bob)).toBeNull();
    const page = await store.listVisible({
      actorId: bob,
      offset: 0,
      limit: 100,
    });
    expect(page.items.map((item) => item.id)).not.toContain(id);
  });

  it('supports more than 500 invitees without SQL parameter or product limits', async () => {
    const invitees = Array.from({ length: 501 }, () => randomUUID());
    await seedUsers(invitees);
    const meetup = aggregate(invitees);
    await store.insert(meetup);
    expect(
      (await store.findVisible(meetup.snapshot().id, alice))?.participants,
    ).toHaveLength(502);
  });

  it('checks accepted friendships and active accounts through public APIs', async () => {
    const [userAId, userBId] = [alice, bob].sort();
    await db.manager.insert(FriendshipEntity, {
      id: randomUUID(),
      userAId,
      userBId,
      requestedById: alice,
      status: 'accepted',
      requestedAt: new Date(),
      respondedAt: new Date(),
      updatedAt: new Date(),
    });
    const eligibility = new InviteeEligibilityAdapter(
      new FriendshipReader(new TypeOrmFriendshipRepository(db)),
      new TypeOrmUserDirectory(db),
    );
    expect(await eligibility.eligibleIds(alice, [bob, carol])).toEqual([bob]);
    await db.manager.update(UserAccountEntity, bob, { isLocked: true });
    try {
      expect(await eligibility.eligibleIds(alice, [bob])).toEqual([]);
    } finally {
      await db.manager.update(UserAccountEntity, bob, { isLocked: false });
    }
  });

  it('enforces membership uniqueness at database level', async () => {
    const id = await create();
    const participant = await db
      .getRepository(ParticipantEntity)
      .findOneByOrFail({ meetupId: id, userId: bob });
    await expect(
      db.manager.insert(ParticipantEntity, {
        ...participant,
        id: randomUUID(),
      }),
    ).rejects.toMatchObject({ driverError: { code: '23505' } });
  });
});
