import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMeetupTravelMode1792390000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE meetup_participants
        ADD COLUMN travel_mode varchar
        CHECK (travel_mode IN ('TWO_WHEELER', 'DRIVE'));
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      LOCK TABLE meetup_participants IN ACCESS EXCLUSIVE MODE;
      DO $$
      BEGIN
        IF EXISTS (SELECT 1 FROM meetup_participants WHERE travel_mode IS NOT NULL) THEN
          RAISE EXCEPTION 'Preserve existing travel modes during rollback';
        END IF;
      END $$;
      ALTER TABLE meetup_participants DROP COLUMN travel_mode;
    `);
  }
}
