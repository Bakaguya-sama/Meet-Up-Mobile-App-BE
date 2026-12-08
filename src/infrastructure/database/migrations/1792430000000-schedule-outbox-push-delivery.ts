import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ScheduleOutboxPushDelivery1792430000000 implements MigrationInterface {
  async up(query: QueryRunner): Promise<void> {
    await query.query(`
      ALTER TABLE outbox_events ADD COLUMN deliver_after timestamptz NOT NULL DEFAULT now();
      UPDATE outbox_events SET deliver_after = created_at WHERE status = 'pending';
      CREATE INDEX idx_outbox_due_pending ON outbox_events (deliver_after, created_at)
        WHERE status = 'pending';
      CREATE UNIQUE INDEX uq_outbox_meetup_reminder_revision
        ON outbox_events ((payload->>'meetupId'), (payload->>'scheduleRevision'))
        WHERE event_name = 'MeetupReminderDue.v1' AND destination = 'push';
      CREATE TABLE outbox_device_deliveries (
        outbox_event_id uuid NOT NULL REFERENCES outbox_events(id) ON DELETE CASCADE,
        device_id uuid NOT NULL,
        status varchar(16) NOT NULL CHECK (status IN ('pending','delivered','disabled','invalid_token')),
        claim_id uuid,
        claim_until timestamptz,
        PRIMARY KEY (outbox_event_id, device_id)
      );
    `);
  }

  async down(query: QueryRunner): Promise<void> {
    await query.query(`
      LOCK TABLE outbox_events, outbox_device_deliveries IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM outbox_device_deliveries)
          OR EXISTS (SELECT 1 FROM outbox_events WHERE event_name IN
            ('MeetupReminderDue.v1', 'MeetupTimeConfirmed.v1', 'MeetupScheduleChanged.v1')
            OR (destination = 'push' AND event_name IN ('MeetupChatMessageCreated.v1', 'DirectChatMessageCreated.v1')))
        THEN RAISE EXCEPTION 'Scheduling or chat delivery data exists; keep the outbox schema';
        END IF;
      END $$;
      DROP TABLE outbox_device_deliveries;
      DROP INDEX uq_outbox_meetup_reminder_revision;
      DROP INDEX idx_outbox_due_pending;
      ALTER TABLE outbox_events DROP COLUMN deliver_after;
    `);
  }
}
