import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMoments1792450000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TYPE moment_audience AS ENUM ('members', 'friends');
      CREATE TYPE moment_post_status AS ENUM ('uploading', 'ready', 'deleted');
      CREATE TYPE moment_attachment_kind AS ENUM ('photo', 'video');
      CREATE TABLE moment_posts (
        id uuid PRIMARY KEY,
        meetup_id uuid NOT NULL REFERENCES meetup_sessions(id) ON DELETE CASCADE,
        author_id uuid NOT NULL REFERENCES user_accounts(id),
        client_request_id uuid NOT NULL,
        request_hash varchar(64) NOT NULL,
        content varchar(2000),
        audience moment_audience NOT NULL DEFAULT 'members',
        status moment_post_status NOT NULL DEFAULT 'uploading',
        created_at timestamptz NOT NULL,
        updated_at timestamptz NOT NULL,
        deleted_at timestamptz,
        CONSTRAINT uq_moment_author_request UNIQUE (author_id, client_request_id)
      );
      CREATE INDEX idx_moment_meetup_feed ON moment_posts (meetup_id, created_at DESC, id DESC) WHERE status = 'ready';
      CREATE INDEX idx_moment_author_feed ON moment_posts (author_id, created_at DESC, id DESC) WHERE status = 'ready' AND audience = 'friends';
      CREATE TABLE moment_attachments (
        id uuid PRIMARY KEY,
        post_id uuid NOT NULL REFERENCES moment_posts(id) ON DELETE CASCADE,
        position integer NOT NULL,
        kind moment_attachment_kind NOT NULL,
        storage_key varchar(512) NOT NULL,
        resource_type varchar(16) NOT NULL CHECK (resource_type IN ('image','video')),
        format varchar(32) NOT NULL,
        mime_type varchar(100) NOT NULL,
        byte_size integer NOT NULL CHECK (byte_size > 0),
        duration_seconds numeric(9,3),
        thumbnail_url text,
        created_at timestamptz NOT NULL,
        CONSTRAINT uq_moment_attachment_position UNIQUE (post_id, position)
      );
      CREATE TABLE moment_reactions (
        post_id uuid NOT NULL REFERENCES moment_posts(id) ON DELETE CASCADE,
        user_id uuid NOT NULL REFERENCES user_accounts(id),
        reaction varchar(16) NOT NULL DEFAULT 'like' CHECK (reaction = 'like'),
        created_at timestamptz NOT NULL,
        PRIMARY KEY (post_id, user_id)
      );
      CREATE TABLE moment_comments (
        id uuid PRIMARY KEY,
        post_id uuid NOT NULL REFERENCES moment_posts(id) ON DELETE CASCADE,
        author_id uuid NOT NULL REFERENCES user_accounts(id),
        content varchar(1000) NOT NULL,
        created_at timestamptz NOT NULL,
        deleted_at timestamptz
      );
      CREATE INDEX idx_moment_comments_page ON moment_comments (post_id, created_at, id) WHERE deleted_at IS NULL;
      CREATE TABLE moment_media_cleanup (
        id bigserial PRIMARY KEY,
        storage_key varchar(512) NOT NULL,
        resource_type varchar(16) NOT NULL CHECK (resource_type IN ('image','video')),
        format varchar(32) NOT NULL,
        attempts integer NOT NULL DEFAULT 0,
        next_attempt_at timestamptz NOT NULL DEFAULT now(),
        last_error varchar(500),
        created_at timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT uq_moment_cleanup_asset UNIQUE (storage_key, resource_type)
      );
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DROP TABLE moment_media_cleanup;
      DROP TABLE moment_comments;
      DROP TABLE moment_reactions;
      DROP TABLE moment_attachments;
      DROP TABLE moment_posts;
      DROP TYPE moment_attachment_kind;
      DROP TYPE moment_post_status;
      DROP TYPE moment_audience;
    `);
  }
}
