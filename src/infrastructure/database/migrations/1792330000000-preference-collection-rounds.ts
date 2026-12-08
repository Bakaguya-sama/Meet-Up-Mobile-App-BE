import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PreferenceCollectionRounds1792330000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE meetup_sessions
        ADD COLUMN preference_collection_status varchar(10) NOT NULL DEFAULT 'COLLECTING'
          CHECK (preference_collection_status IN ('COLLECTING', 'LOCKED')),
        ADD COLUMN preference_round integer NOT NULL DEFAULT 1 CHECK (preference_round > 0),
        ADD COLUMN active_recommendation_run_id uuid,
        ADD CONSTRAINT chk_meetup_preference_run CHECK
          ((preference_collection_status = 'LOCKED') = (active_recommendation_run_id IS NOT NULL));
      ALTER TABLE recommendation_runs
        ADD COLUMN preference_round integer CHECK (preference_round > 0),
        ADD COLUMN round_preference_snapshot jsonb;
      ALTER TABLE votes DROP CONSTRAINT uq_votes_meetup_participant,
        ADD CONSTRAINT uq_votes_run_participant UNIQUE (run_id, meetup_participant_id);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    // Refuse a lossy rollback if the old schema cannot represent recorded votes.
    await queryRunner.query(`
      ALTER TABLE votes DROP CONSTRAINT uq_votes_run_participant,
        ADD CONSTRAINT uq_votes_meetup_participant UNIQUE (meetup_id, meetup_participant_id);
      ALTER TABLE recommendation_runs DROP COLUMN round_preference_snapshot, DROP COLUMN preference_round;
      ALTER TABLE meetup_sessions DROP CONSTRAINT chk_meetup_preference_run,
        DROP COLUMN active_recommendation_run_id, DROP COLUMN preference_round,
        DROP COLUMN preference_collection_status;
    `);
  }
}
