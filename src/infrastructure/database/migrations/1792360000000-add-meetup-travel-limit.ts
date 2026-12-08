import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMeetupTravelLimit1792360000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE meetup_participants
        ADD COLUMN max_travel_seconds integer CHECK (max_travel_seconds BETWEEN 1 AND 10800);
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE meetup_participants IN ACCESS EXCLUSIVE MODE;
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM meetup_participants WHERE max_travel_seconds IS NOT NULL) THEN
          RAISE EXCEPTION 'Preserve existing travel limits and roll back using the E1b shadow flag';
        END IF;
      END $$;
      ALTER TABLE meetup_participants DROP COLUMN max_travel_seconds;
    `);
  }
}
