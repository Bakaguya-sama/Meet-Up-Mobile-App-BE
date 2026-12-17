import type { MigrationInterface, QueryRunner } from 'typeorm';

export class ExtendMomentsInteractions1792460000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE moment_comments
        ADD COLUMN parent_comment_id uuid REFERENCES moment_comments(id) ON DELETE SET NULL,
        ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
      CREATE INDEX idx_moment_comment_replies ON moment_comments (parent_comment_id, created_at, id) WHERE deleted_at IS NULL;
      CREATE TABLE moment_comment_reactions (
        comment_id uuid NOT NULL REFERENCES moment_comments(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES user_accounts(id),
        created_at timestamptz NOT NULL DEFAULT now(),
        PRIMARY KEY (comment_id, user_id)
      );
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE moment_comment_reactions;
      DROP INDEX idx_moment_comment_replies;
      ALTER TABLE moment_comments DROP COLUMN updated_at, DROP COLUMN parent_comment_id;
    `);
  }
}
