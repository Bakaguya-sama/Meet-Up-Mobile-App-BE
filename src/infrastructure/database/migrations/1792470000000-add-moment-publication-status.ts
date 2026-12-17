import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMomentPublicationStatus1792470000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE moment_posts
        ADD COLUMN publication_status varchar(16) NOT NULL DEFAULT 'published'
        CHECK (publication_status IN ('published', 'hidden'));
      CREATE INDEX idx_moment_publication_status
        ON moment_posts (publication_status, created_at DESC, id DESC)
        WHERE status = 'ready';
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP INDEX idx_moment_publication_status;
      ALTER TABLE moment_posts DROP COLUMN publication_status;
    `);
  }
}
