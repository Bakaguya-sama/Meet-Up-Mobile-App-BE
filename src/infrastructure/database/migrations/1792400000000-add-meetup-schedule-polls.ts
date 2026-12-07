import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMeetupSchedulePolls1792400000000 implements MigrationInterface {
  async up(query: QueryRunner): Promise<void> {
    await query.query(`
      ALTER TABLE meetup_sessions
        ALTER COLUMN scheduled_at DROP NOT NULL,
        ADD COLUMN preference_deadline_at timestamptz,
        ADD CONSTRAINT chk_meetups_selected_schedule CHECK (
          scheduled_at IS NOT NULL OR status NOT IN ('selected', 'finished')
        );
      CREATE TABLE meetup_time_polls (
        id uuid PRIMARY KEY,
        meetup_id uuid NOT NULL UNIQUE REFERENCES meetup_sessions(id) ON DELETE CASCADE,
        deadline_at timestamptz NOT NULL,
        UNIQUE (id, meetup_id)
      );
      CREATE TABLE meetup_time_options (
        id uuid PRIMARY KEY,
        poll_id uuid NOT NULL REFERENCES meetup_time_polls(id) ON DELETE CASCADE,
        scheduled_at timestamptz NOT NULL,
        UNIQUE (poll_id, id),
        UNIQUE (poll_id, scheduled_at)
      );
      CREATE TABLE meetup_time_votes (
        poll_id uuid NOT NULL,
        meetup_id uuid NOT NULL,
        participant_id uuid NOT NULL,
        option_id uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (poll_id, participant_id, option_id),
        FOREIGN KEY (poll_id, meetup_id) REFERENCES meetup_time_polls(id, meetup_id) ON DELETE CASCADE,
        FOREIGN KEY (poll_id, option_id) REFERENCES meetup_time_options(poll_id, id) ON DELETE CASCADE,
        FOREIGN KEY (meetup_id, participant_id) REFERENCES meetup_participants(meetup_id, id) ON DELETE CASCADE
      );
    `);
  }

  async down(query: QueryRunner): Promise<void> {
    await query.query(`
      LOCK TABLE meetup_sessions, meetup_time_polls IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT 1 FROM meetup_time_polls)
          OR EXISTS (SELECT 1 FROM meetup_sessions WHERE scheduled_at IS NULL OR preference_deadline_at IS NOT NULL)
        THEN
          RAISE EXCEPTION 'Schedule data exists; roll back the application with compatible readers and retain the schema';
        END IF;
      END $$;
      DROP TABLE meetup_time_votes;
      DROP TABLE meetup_time_options;
      DROP TABLE meetup_time_polls;
      ALTER TABLE meetup_sessions
        DROP CONSTRAINT chk_meetups_selected_schedule,
        DROP COLUMN preference_deadline_at,
        ALTER COLUMN scheduled_at SET NOT NULL;
    `);
  }
}
