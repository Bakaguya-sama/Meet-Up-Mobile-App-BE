import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddDeviceTokenLocale1792490000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE device_tokens
        ADD COLUMN locale varchar(10) NOT NULL DEFAULT 'en',
        ADD CONSTRAINT chk_device_tokens_locale CHECK (locale IN ('vi', 'en'))
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE device_tokens
        DROP CONSTRAINT chk_device_tokens_locale,
        DROP COLUMN locale
    `);
  }
}

