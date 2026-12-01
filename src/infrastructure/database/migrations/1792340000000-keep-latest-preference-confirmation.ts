import type { MigrationInterface, QueryRunner } from 'typeorm';

export class KeepLatestPreferenceConfirmation1792340000000
  implements MigrationInterface
{
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE meetup_participants ADD COLUMN latest_preference_confirmation jsonb;
      -- The former table cannot order receipts. Keep only unambiguous singletons.
      WITH legacy AS (
        SELECT *, count(*) OVER (PARTITION BY meetup_id, actor_id) AS receipt_count
        FROM meetup_preference_confirmations
      )
      UPDATE meetup_participants AS participant
      SET latest_preference_confirmation = jsonb_build_object(
        'suggestionId', legacy.suggestion_id,
        'payloadHash', legacy.payload_hash,
        'response', legacy.response
      )
      FROM legacy
      WHERE legacy.receipt_count = 1
        AND participant.meetup_id = legacy.meetup_id
        AND participant.user_id = legacy.actor_id;
      DROP TABLE meetup_preference_confirmations;
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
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
      INSERT INTO meetup_preference_confirmations
        (meetup_id, actor_id, suggestion_id, payload_hash, response)
      SELECT meetup_id, user_id, (latest_preference_confirmation->>'suggestionId')::uuid,
        latest_preference_confirmation->>'payloadHash', latest_preference_confirmation->'response'
      FROM meetup_participants
      WHERE latest_preference_confirmation IS NOT NULL;
      ALTER TABLE meetup_participants DROP COLUMN latest_preference_confirmation;
    `);
  }
}
