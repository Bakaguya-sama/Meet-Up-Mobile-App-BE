import type { MigrationInterface, QueryRunner } from 'typeorm';

export class DropTaxonomyRolloutColumns1792380000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE activity_tags DROP COLUMN e1_only, DROP COLUMN diverse_only
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE activity_tags
        ADD COLUMN e1_only boolean NOT NULL DEFAULT false,
        ADD COLUMN diverse_only boolean NOT NULL DEFAULT false;
      UPDATE activity_tags
      SET e1_only = true, diverse_only = id BETWEEN 32 AND 47
      WHERE id BETWEEN 20 AND 47;
    `);
  }
}
