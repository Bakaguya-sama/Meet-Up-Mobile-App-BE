import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AddUnfriendedFriendshipStatus1792470000000
  implements MigrationInterface
{
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "ALTER TYPE friendship_status ADD VALUE IF NOT EXISTS 'unfriended'",
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE friendships SET status='rejected' WHERE status='unfriended';
      CREATE TYPE friendship_status_old AS ENUM ('pending', 'accepted', 'rejected', 'blocked');
      ALTER TABLE friendships ALTER COLUMN status TYPE friendship_status_old USING status::text::friendship_status_old;
      DROP TYPE friendship_status;
      ALTER TYPE friendship_status_old RENAME TO friendship_status;
    `);
  }
}
