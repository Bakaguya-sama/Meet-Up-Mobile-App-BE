import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLockedPublicMessage1792460000000
  implements MigrationInterface
{
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE user_accounts ADD COLUMN locked_public_message varchar(300)',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE user_accounts DROP COLUMN locked_public_message',
    );
  }
}
