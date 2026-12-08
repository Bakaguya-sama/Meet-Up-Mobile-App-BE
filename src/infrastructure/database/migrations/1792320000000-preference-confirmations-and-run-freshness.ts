import type { MigrationInterface, QueryRunner } from 'typeorm';

export class PreferenceConfirmationsAndRunFreshness1792320000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE meetup_preference_confirmations (
        meetup_id uuid NOT NULL,
        actor_id uuid NOT NULL,
        suggestion_id uuid NOT NULL,
        payload_hash char(64) NOT NULL,
        response jsonb NOT NULL,
        PRIMARY KEY (meetup_id, actor_id, suggestion_id),
        FOREIGN KEY (meetup_id, actor_id) REFERENCES meetup_participants(meetup_id, user_id) ON DELETE CASCADE
      );
      ALTER TABLE recommendation_runs ADD COLUMN preference_fingerprint char(64);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE recommendation_runs DROP COLUMN preference_fingerprint;
      DROP TABLE meetup_preference_confirmations;
    `);
  }
}
