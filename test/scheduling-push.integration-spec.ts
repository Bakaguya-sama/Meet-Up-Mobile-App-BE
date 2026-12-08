import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { DataSource } from 'typeorm';
import { PushNotificationAdapter } from '../src/bounded-contexts/notifications/infrastructure/adapters/push-notification.adapter';
import type { ChatNotificationReader } from '../src/bounded-contexts/chat/application/public/chat-notification-reader';
import type { MeetupMembershipReader } from '../src/bounded-contexts/meetups/application/public/meetup-membership-reader';
import type { FcmNotificationMessage } from '../src/bounded-contexts/notifications/infrastructure/firebase/fcm-messaging.client';
import type { StoredDeviceToken } from '../src/bounded-contexts/notifications/application/ports/device-token-store.port';
import { PushDeliveryInProgressError } from '../src/bounded-contexts/notifications/application/ports/push-notification.port';
import { TrackPushDelivery } from '../src/bounded-contexts/notifications/infrastructure/persistence/typeorm/track-push-delivery';
import { MeetupScheduleReader } from '../src/bounded-contexts/meetups/application/public/meetup-schedule-reader';
import type { MeetupStorePort } from '../src/bounded-contexts/meetups/application/ports/persistence/meetup-store.port';
import { CreateOutboxEventsTable1760000006000 } from '../src/infrastructure/database/migrations/1760000006000-create-outbox-events-table';
import { RenameNotificationDeliveries1792440000000 } from '../src/infrastructure/database/migrations/1792440000000-rename-notification-deliveries';
import { ScheduleOutboxPushDelivery1792430000000 } from '../src/infrastructure/database/migrations/1792430000000-schedule-outbox-push-delivery';
import { OutboxDispatcher } from '../src/infrastructure/outbox/outbox-dispatcher.service';
import { OutboxWorkerService } from '../src/infrastructure/outbox/outbox-worker.service';
import { OutboxEventTypeOrmEntity } from '../src/infrastructure/outbox/persistence/outbox-event.typeorm-entity';
import { TypeOrmTransactionalOutbox } from '../src/infrastructure/outbox/persistence/typeorm-outbox.port';
import type {
  IntegrationEvent,
  MeetupScheduleNotificationV1,
} from '../src/shared-kernel/application/integration-event.contract';

describe('Scheduling push with PostgreSQL, BullMQ and fake FCM', () => {
  const schema = `scheduling_push_${randomUUID().replaceAll('-', '')}`;
  const databaseUrl = process.env.DATABASE_URL;
  let bootstrap: DataSource;
  let db: DataSource;

  beforeAll(async () => {
    if (!databaseUrl || !process.env.REDIS_URL)
      throw new Error('Local PostgreSQL and Redis are required');
    bootstrap = await new DataSource({
      type: 'postgres',
      url: databaseUrl,
    }).initialize();
    await bootstrap.query(`CREATE SCHEMA "${schema}"`);
    db = await new DataSource({
      type: 'postgres',
      url: databaseUrl,
      schema,
      extra: { options: `-c search_path=${schema},public` },
      entities: [OutboxEventTypeOrmEntity],
      migrations: [
        CreateOutboxEventsTable1760000006000,
        ScheduleOutboxPushDelivery1792430000000,
        RenameNotificationDeliveries1792440000000,
      ],
    }).initialize();
    await db.runMigrations();
    await db.undoLastMigration();
    await db.runMigrations();
  });

  afterAll(async () => {
    if (db?.isInitialized) await db.destroy();
    if (bootstrap?.isInitialized) {
      await bootstrap.query(`DROP SCHEMA "${schema}" CASCADE`);
      await bootstrap.destroy();
    }
  });

  function reminder(meetupId = randomUUID()): MeetupScheduleNotificationV1 {
    return {
      eventName: 'MeetupReminderDue.v1',
      eventId: randomUUID(),
      meetupId,
      scheduleRevision: 5,
      occurredAt: new Date().toISOString(),
      scheduledAt: new Date(Date.now() + 30 * 60_000).toISOString(),
    };
  }

  it('renames the existing delivery table in both directions without replacing its rows or constraints', async () => {
    const event = reminder();
    const deliveredDevice = randomUUID();
    const pendingDevice = randomUUID();
    const claimId = randomUUID();
    const claimUntil = new Date(Date.now() + 60_000);
    await new TypeOrmTransactionalOutbox(db.manager).add(event, {
      destination: 'push',
      deliverAfter: new Date(Date.now() + 3_600_000),
    });
    await db.query(
      `INSERT INTO notification_deliveries (outbox_event_id, device_id, status, claim_id, claim_until)
       VALUES ($1, $2, 'delivered', NULL, NULL), ($1, $3, 'pending', $4, $5)`,
      [event.eventId, deliveredDevice, pendingDevice, claimId, claimUntil],
    );
    const tableIdentity = (name: string) =>
      db.query<{ oid: number | null }[]>('SELECT to_regclass($1)::oid AS oid', [
        `${schema}.${name}`,
      ]);
    const original = await tableIdentity('notification_deliveries');
    expect(original[0].oid).not.toBeNull();
    try {
      await db.undoLastMigration();
      expect(await tableIdentity('notification_deliveries')).toEqual([
        { oid: null },
      ]);
      expect(await tableIdentity('outbox_device_deliveries')).toEqual(original);
      expect(
        await db.query(
          'SELECT device_id, status, claim_id, claim_until FROM outbox_device_deliveries WHERE outbox_event_id = $1',
          [event.eventId],
        ),
      ).toEqual(
        expect.arrayContaining([
          {
            device_id: deliveredDevice,
            status: 'delivered',
            claim_id: null,
            claim_until: null,
          },
          {
            device_id: pendingDevice,
            status: 'pending',
            claim_id: claimId,
            claim_until: claimUntil,
          },
        ]),
      );
    } finally {
      await db.runMigrations();
    }
    expect(await tableIdentity('outbox_device_deliveries')).toEqual([
      { oid: null },
    ]);
    expect(await tableIdentity('notification_deliveries')).toEqual(original);
    const send = jest.fn(() => Promise.resolve('delivered' as const));
    await new TrackPushDelivery(db).deliver(
      event.eventId,
      deliveredDevice,
      send,
    );
    expect(send).not.toHaveBeenCalled();
    await expect(
      db.query(
        "INSERT INTO notification_deliveries (outbox_event_id, device_id, status) VALUES ($1, $2, 'pending')",
        [event.eventId, deliveredDevice],
      ),
    ).rejects.toMatchObject({ code: '23505' });
    await db.query('DELETE FROM outbox_events WHERE id = $1', [event.eventId]);
    expect(
      await db.query(
        'SELECT device_id FROM notification_deliveries WHERE outbox_event_id = $1',
        [event.eventId],
      ),
    ).toEqual([]);
  });

  it('rolls back scheduling with the transaction and deduplicates the logical reminder across outbox IDs', async () => {
    const event = reminder();
    await expect(
      db.transaction(async (manager) => {
        await new TypeOrmTransactionalOutbox(manager).add(event, {
          destination: 'push',
        });
        throw new Error('venue mutation failed');
      }),
    ).rejects.toThrow('venue mutation failed');
    const repo = db.getRepository(OutboxEventTypeOrmEntity);
    expect(await repo.findOneBy({ id: event.eventId })).toBeNull();
    const outbox = new TypeOrmTransactionalOutbox(db.manager);
    const deliverAfter = new Date(Date.now() + 3_600_000);
    await Promise.all(
      [event, { ...event, eventId: randomUUID() }].map((copy) =>
        outbox.add(copy, { destination: 'push', deliverAfter }),
      ),
    );
    const rows = await db.query<{ deliver_after: Date }[]>(
      "SELECT deliver_after FROM outbox_events WHERE payload->>'meetupId' = $1",
      [event.meetupId],
    );
    expect(rows).toEqual([{ deliver_after: deliverAfter }]);
    await db.undoLastMigration(); // notification delivery table rename
    try {
      await expect(db.undoLastMigration()).rejects.toThrow(
        'Scheduling or chat delivery data exists',
      );
    } finally {
      await db.runMigrations();
    }
    await db.query(
      "DELETE FROM outbox_events WHERE payload->>'meetupId' = $1",
      [event.meetupId],
    );
  });

  it('recovers an expired lease and makes a committed device result terminal', async () => {
    const event = reminder();
    const deviceId = randomUUID();
    await new TypeOrmTransactionalOutbox(db.manager).add(event, {
      destination: 'push',
    });
    const tracker = new TrackPushDelivery(db);
    await db.query(
      "INSERT INTO notification_deliveries VALUES ($1,$2,'pending',$3,now() + interval '10 seconds')",
      [event.eventId, deviceId, randomUUID()],
    );
    const send = jest.fn(() => Promise.resolve('disabled' as const));
    await expect(
      tracker.deliver(event.eventId, deviceId, send),
    ).rejects.toBeInstanceOf(PushDeliveryInProgressError);
    expect(send).not.toHaveBeenCalled();
    await db.query(
      "UPDATE notification_deliveries SET claim_until = now() - interval '1 second' WHERE outbox_event_id = $1",
      [event.eventId],
    );
    await Promise.all(
      [tracker, new TrackPushDelivery(db)].map((worker) =>
        worker
          .deliver(event.eventId, deviceId, send)
          .catch((error: unknown) => {
            expect(error).toBeInstanceOf(PushDeliveryInProgressError);
          }),
      ),
    );
    await tracker.deliver(event.eventId, deviceId, send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      await db.query(
        'SELECT status FROM notification_deliveries WHERE outbox_event_id = $1',
        [event.eventId],
      ),
    ).toEqual([{ status: 'disabled' }]);
    await db.query('DELETE FROM outbox_events WHERE id = $1', [event.eventId]);
  });

  it('recovers an outbox row after enqueue failure and worker restart', async () => {
    const event = reminder();
    await new TypeOrmTransactionalOutbox(db.manager).add(event, {
      destination: 'push',
    });
    const repo = db.getRepository(OutboxEventTypeOrmEntity);
    const config = new ConfigService({ redis: { url: process.env.REDIS_URL } });
    const dispatch = jest.fn(() => Promise.resolve(undefined));
    const dispatcher = { dispatch } as unknown as OutboxDispatcher;
    const first = new OutboxWorkerService(config, db, dispatcher);
    const enqueue = jest
      .spyOn(first['queue'], 'add')
      .mockRejectedValueOnce(new Error('fixture Redis failure'));
    try {
      await expect(first.onApplicationBootstrap()).rejects.toThrow(
        'fixture Redis failure',
      );
      expect(await repo.findOneByOrFail({ id: event.eventId })).toMatchObject({
        status: 'pending',
        attemptCount: 0,
      });
      expect(dispatch).not.toHaveBeenCalled();
    } finally {
      enqueue.mockRestore();
      await first.onApplicationShutdown();
    }
    const restarted = new OutboxWorkerService(config, db, dispatcher);
    try {
      await restarted.onApplicationBootstrap();
      const deadline = Date.now() + 5_000;
      while (
        (await repo.findOneByOrFail({ id: event.eventId })).status ===
          'pending' &&
        Date.now() < deadline
      )
        await wait(50);
      expect(await repo.findOneByOrFail({ id: event.eventId })).toMatchObject({
        status: 'delivered',
        attemptCount: 1,
      });
      expect(dispatch).toHaveBeenCalledTimes(1);
    } finally {
      await restarted.onApplicationShutdown();
    }
  });

  it.each(['cancelled', 'finished', 'past', 'noVenue'])(
    'skips a reminder when the meetup is %s',
    async (condition) => {
      const event = reminder();
      const store = {
        findById: () =>
          Promise.resolve({
            status:
              condition === 'cancelled' || condition === 'finished'
                ? condition
                : 'selected',
            chosenRecommendationPlaceId:
              condition === 'noVenue' ? null : 'venue',
            scheduleRevision: event.scheduleRevision,
            scheduledAt: new Date(event.scheduledAt),
          }),
      } as unknown as MeetupStorePort;
      const send = jest.fn();
      const reader = new MeetupScheduleReader(store);
      const dispatcher = new OutboxDispatcher(
        { publish: jest.fn() },
        { send },
        reader,
      );
      if (condition === 'past') {
        const outcome = await reader.reminderRecipients(
          event,
          new Date(event.scheduledAt),
        );
        expect(outcome).toEqual({
          recipients: [],
          reason: 'REMINDER_TIME_PASSED',
        });
      } else {
        await expect(dispatcher.dispatch(event, 'push', [])).resolves.toBe(
          'REMINDER_MEETUP_NOT_SELECTED',
        );
      }
      expect(send).not.toHaveBeenCalled();
    },
  );

  it('drains schedule and chat deliveries through BullMQ and routes push independently of Socket', async () => {
    const schedule = reminder();
    const senderUserId = randomUUID();
    const recipientUserId = randomUUID();
    const formerUserId = randomUUID();
    const meetupChat = {
      eventName: 'MeetupChatMessageCreated.v1',
      eventId: randomUUID(),
      occurredAt: schedule.occurredAt,
      meetupId: schedule.meetupId,
      conversationId: randomUUID(),
      messageId: randomUUID(),
      senderUserId,
    } as const;
    const directChat = {
      eventName: 'DirectChatMessageCreated.v1',
      eventId: randomUUID(),
      occurredAt: schedule.occurredAt,
      conversationId: randomUUID(),
      messageId: randomUUID(),
      senderUserId,
      recipientUserId,
    } as const;
    const placeId = randomUUID();
    const deliveries = [
      {
        event: {
          ...schedule,
          eventName: 'MeetupTimeConfirmed.v1',
          eventId: randomUUID(),
        },
        type: 'meetup.time_confirmed',
      },
      {
        event: {
          ...schedule,
          eventName: 'MeetupScheduleChanged.v1',
          eventId: randomUUID(),
        },
        type: 'meetup.schedule_changed',
      },
      {
        event: {
          eventName: 'MeetupCancelled.v1',
          eventId: randomUUID(),
          occurredAt: schedule.occurredAt,
          meetupId: schedule.meetupId,
        },
        type: 'meetup.cancelled',
      },
      {
        event: {
          eventName: 'MeetupFinalized.v1',
          eventId: randomUUID(),
          occurredAt: schedule.occurredAt,
          meetupId: schedule.meetupId,
          scheduledAt: schedule.scheduledAt,
          runId: randomUUID(),
          placeId,
          canonicalCandidateKey: `google:${placeId}`,
        },
        type: 'meetup.finalized',
      },
      { event: meetupChat, type: 'chat.meetup_message' },
      { event: directChat, type: 'chat.direct_message' },
    ] satisfies { event: IntegrationEvent; type: string }[];
    const deviceId = randomUUID();
    const fcmSend = jest
      .fn<Promise<void>, [FcmNotificationMessage]>()
      .mockResolvedValue(undefined);
    const adapter = new PushNotificationAdapter(
      {
        findById: jest.fn(),
        findByFingerprint: jest.fn(),
        save: jest.fn(),
        revoke: jest.fn(),
        listActiveForUser: (userId) =>
          Promise.resolve([
            {
              id: deviceId,
              userId,
              tokenCiphertext: userId,
              tokenFingerprint: userId,
              platform: 'android',
              revokedAt: null,
            },
          ]),
      },
      {
        decrypt: (value) => value,
        encrypt: (value) => value,
        fingerprint: (value) => value,
      },
      { send: fcmSend },
      new TrackPushDelivery(db),
    );
    const publish = jest.fn();
    const dispatcher = new OutboxDispatcher(
      { publish },
      adapter,
      undefined,
      {
        listActiveChatRecipientIds: () =>
          Promise.resolve([senderUserId, recipientUserId]),
      } as unknown as MeetupMembershipReader,
      {
        canNotifyDirect: () => Promise.resolve(true),
      } as unknown as ChatNotificationReader,
    );
    const outbox = new TypeOrmTransactionalOutbox(db.manager);
    for (const { event } of deliveries) {
      const recipientIds =
        event.eventName === 'MeetupChatMessageCreated.v1'
          ? [senderUserId, recipientUserId, formerUserId]
          : [recipientUserId];
      await outbox.add(event, { destination: 'push', recipientIds });
    }
    for (const event of [meetupChat, directChat]) {
      await outbox.add(
        { ...event, eventId: randomUUID() },
        {
          destination: 'realtime',
          recipientIds: [senderUserId, recipientUserId],
        },
      );
    }
    const worker = new OutboxWorkerService(
      new ConfigService({ redis: { url: process.env.REDIS_URL } }),
      db,
      dispatcher,
    );
    try {
      await worker.onApplicationBootstrap();
      const repo = db.getRepository(OutboxEventTypeOrmEntity);
      const deadline = Date.now() + 12_000;
      while (
        (await repo.countBy({ status: 'pending' })) &&
        Date.now() < deadline
      )
        await wait(50);
      expect(await repo.countBy({ status: 'pending' })).toBe(0);
      expect(await repo.countBy({ status: 'failed' })).toBe(0);
      const sent = fcmSend.mock.calls.map(([message]) => message);
      expect(sent.map(({ data }) => data.type).sort()).toEqual(
        deliveries.map(({ type }) => type).sort(),
      );
      expect(sent.every(({ token }) => token === recipientUserId)).toBe(true);
      expect(
        sent.find(({ data }) => data.type === 'chat.meetup_message')?.data,
      ).toEqual({
        type: 'chat.meetup_message',
        meetupId: meetupChat.meetupId,
        conversationId: meetupChat.conversationId,
        messageId: meetupChat.messageId,
        notificationId: meetupChat.eventId,
      });
      expect(
        sent.find(({ data }) => data.type === 'chat.direct_message')?.data,
      ).toEqual({
        type: 'chat.direct_message',
        peerId: senderUserId,
        conversationId: directChat.conversationId,
        messageId: directChat.messageId,
        notificationId: directChat.eventId,
      });
      expect(publish).toHaveBeenCalledTimes(4);
      for (const eventName of ['meetup:chat-message', 'direct:chat-message']) {
        expect(publish).toHaveBeenCalledWith(
          expect.objectContaining({ room: `user:${senderUserId}`, eventName }),
        );
      }
      const tracked = await db.query<
        { outbox_event_id: string; status: string }[]
      >(
        'SELECT outbox_event_id, status FROM notification_deliveries WHERE device_id = $1',
        [deviceId],
      );
      expect(
        tracked.map(({ outbox_event_id }) => outbox_event_id).sort(),
      ).toEqual(
        [
          deliveries[0].event.eventId,
          deliveries[1].event.eventId,
          meetupChat.eventId,
          directChat.eventId,
        ].sort(),
      );
      expect(tracked.every(({ status }) => status === 'delivered')).toBe(true);
    } finally {
      await worker.onApplicationShutdown();
    }
  }, 20_000);

  it('loads due work from SQL, rechecks meetup state and retries only a failing device', async () => {
    const event = reminder();
    const stale = reminder();
    const organizer = randomUUID();
    const former = randomUUID();
    const store = {
      findById: (id: string) =>
        Promise.resolve({
          status: 'selected',
          chosenRecommendationPlaceId: 'fixture',
          scheduleRevision:
            id === event.meetupId
              ? event.scheduleRevision
              : stale.scheduleRevision + 1,
          scheduledAt: new Date(
            id === event.meetupId ? event.scheduledAt : stale.scheduledAt,
          ),
          participants: [
            { status: 'accepted', userId: organizer },
            { status: 'left', userId: former },
          ],
        }),
    } as unknown as MeetupStorePort;
    const tokens: StoredDeviceToken[] = ['first', 'transient', 'invalid'].map(
      (name) => ({
        id: randomUUID(),
        userId: organizer,
        tokenCiphertext: name,
        tokenFingerprint: name,
        platform: 'android',
        revokedAt: null,
      }),
    );
    const sends: string[] = [];
    const revoke = jest.fn();
    const fcm = {
      send: jest.fn(({ token }: { token: string }) => {
        sends.push(token);
        if (
          token === 'transient' &&
          sends.filter((sent) => sent === token).length === 1
        )
          return Promise.reject(new Error('fake provider timeout'));
        if (token === 'invalid')
          return Promise.reject(
            Object.assign(new Error('fake invalid token'), {
              code: 'messaging/invalid-registration-token',
            }),
          );
        return Promise.resolve();
      }),
    };
    const listActiveForUser = jest.fn(() => Promise.resolve(tokens));
    const adapter = new PushNotificationAdapter(
      {
        findById: jest.fn(),
        findByFingerprint: jest.fn(),
        save: jest.fn(),
        listActiveForUser,
        revoke,
      },
      {
        decrypt: (value) => value,
        encrypt: (value) => value,
        fingerprint: (value) => value,
      },
      fcm,
      new TrackPushDelivery(db),
    );
    const outbox = new TypeOrmTransactionalOutbox(db.manager);
    await outbox.add(event, {
      destination: 'push',
      deliverAfter: new Date(Date.now() + 200),
    });
    await outbox.add(stale, { destination: 'push' });
    const worker = new OutboxWorkerService(
      new ConfigService({ redis: { url: process.env.REDIS_URL } }),
      db,
      new OutboxDispatcher(
        { publish: jest.fn() },
        adapter,
        new MeetupScheduleReader(store),
      ),
    );
    try {
      await worker.onApplicationBootstrap();
      const repo = db.getRepository(OutboxEventTypeOrmEntity);
      const deadline = Date.now() + 12_000;
      while (
        (await repo.findOneByOrFail({ id: event.eventId })).status ===
          'pending' &&
        Date.now() < deadline
      )
        await wait(50);
      expect(await repo.findOneByOrFail({ id: event.eventId })).toMatchObject({
        status: 'delivered',
        attemptCount: 2,
      });
      expect(await repo.findOneByOrFail({ id: stale.eventId })).toMatchObject({
        status: 'delivered',
        lastError: 'REMINDER_STALE_SCHEDULE',
      });
      expect(sends.sort()).toEqual([
        'first',
        'invalid',
        'transient',
        'transient',
      ]);
      expect(revoke).toHaveBeenCalledWith(tokens[2].id, expect.any(Date));
      expect(listActiveForUser.mock.calls).toEqual([[organizer], [organizer]]);
      expect(fcm.send).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            type: 'meetup.reminder',
            meetupId: event.meetupId,
            notificationId: event.eventId,
          },
        }),
      );
    } finally {
      await worker.onApplicationShutdown();
    }
  }, 20_000);
});
