import type { MigrationInterface, QueryRunner } from 'typeorm';

export class VersionMeetupSchedulesAndCollections1792420000000 implements MigrationInterface {
  async up(query: QueryRunner): Promise<void> {
    await query.query(`
      ALTER TABLE meetup_sessions
        ADD COLUMN schedule_revision integer NOT NULL DEFAULT 0 CHECK (schedule_revision >= 0),
        ADD COLUMN collection_cycle integer NOT NULL DEFAULT 1 CHECK (collection_cycle >= 1);
      ALTER TABLE meetup_time_polls
        DROP CONSTRAINT meetup_time_polls_meetup_id_key,
        ADD COLUMN collection_cycle integer NOT NULL DEFAULT 1 CHECK (collection_cycle >= 1),
        ADD COLUMN start_request_id uuid,
        ADD COLUMN start_request_hash varchar(64),
        ADD UNIQUE (meetup_id, collection_cycle),
        ADD UNIQUE (meetup_id, start_request_id),
        ADD CHECK ((start_request_id IS NULL) = (start_request_hash IS NULL));
      CREATE TABLE meetup_preference_history (
        meetup_id uuid NOT NULL,
        participant_id uuid NOT NULL,
        collection_cycle integer NOT NULL CHECK (collection_cycle >= 1),
        input jsonb NOT NULL,
        latest_confirmation jsonb,
        PRIMARY KEY (meetup_id, participant_id, collection_cycle),
        FOREIGN KEY (meetup_id, participant_id) REFERENCES meetup_participants(meetup_id, id) ON DELETE CASCADE
      );
      ALTER TABLE recommendation_runs
        ADD COLUMN schedule_revision_snapshot integer,
        ADD COLUMN collection_cycle_snapshot integer;
    `);
  }

  async down(query: QueryRunner): Promise<void> {
    await query.query(`
      LOCK TABLE meetup_sessions, meetup_time_polls, meetup_preference_history, recommendation_runs IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM meetup_sessions WHERE collection_cycle > 1 OR schedule_revision > 0)
          OR EXISTS (SELECT 1 FROM meetup_time_polls WHERE collection_cycle > 1)
          OR EXISTS (SELECT 1 FROM meetup_preference_history)
        THEN
          RAISE EXCEPTION 'Versioned scheduling data exists; retain the schema and use compatible application readers';
        END IF;
      END $$;
      ALTER TABLE recommendation_runs DROP COLUMN schedule_revision_snapshot, DROP COLUMN collection_cycle_snapshot;
      DROP TABLE meetup_preference_history;
      ALTER TABLE meetup_time_polls
        DROP COLUMN collection_cycle, DROP COLUMN start_request_id, DROP COLUMN start_request_hash,
        ADD UNIQUE (meetup_id);
      ALTER TABLE meetup_sessions DROP COLUMN schedule_revision, DROP COLUMN collection_cycle;
    `);
  }
}
