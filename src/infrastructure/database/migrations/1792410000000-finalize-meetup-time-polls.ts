import type { MigrationInterface, QueryRunner } from 'typeorm';

export class FinalizeMeetupTimePolls1792410000000 implements MigrationInterface {
  async up(query: QueryRunner): Promise<void> {
    await query.query(`
      ALTER TABLE meetup_sessions ADD COLUMN preference_closed_at timestamptz;
      ALTER TABLE meetup_time_polls
        ADD COLUMN chosen_option_id uuid,
        ADD COLUMN closed_at timestamptz,
        ADD COLUMN finalization_request_hash varchar(64),
        ADD CONSTRAINT fk_meetup_time_poll_chosen_option
          FOREIGN KEY (id, chosen_option_id) REFERENCES meetup_time_options(poll_id, id),
        ADD CONSTRAINT chk_meetup_time_poll_finalization CHECK (
          (closed_at IS NULL) = (chosen_option_id IS NULL)
          AND (closed_at IS NULL) = (finalization_request_hash IS NULL)
        );
    `);
  }

  async down(query: QueryRunner): Promise<void> {
    await query.query(`
      LOCK TABLE meetup_sessions, meetup_time_polls IN ACCESS EXCLUSIVE MODE;
      DO $$ BEGIN
        IF EXISTS (SELECT FROM meetup_time_polls WHERE closed_at IS NOT NULL)
          OR EXISTS (SELECT FROM meetup_sessions WHERE preference_closed_at IS NOT NULL)
        THEN
          RAISE EXCEPTION 'Scheduling decisions exist; retain the schema and use compatible readers';
        END IF;
      END $$;
      ALTER TABLE meetup_time_polls
        DROP CONSTRAINT fk_meetup_time_poll_chosen_option,
        DROP CONSTRAINT chk_meetup_time_poll_finalization,
        DROP COLUMN chosen_option_id,
        DROP COLUMN closed_at,
        DROP COLUMN finalization_request_hash;
      ALTER TABLE meetup_sessions DROP COLUMN preference_closed_at;
    `);
  }
}
