import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TypeOrmTransactionalOutbox } from '../../../../../infrastructure/outbox/persistence/typeorm-outbox.port';
import type {
  MomentCommentRow,
  MomentPostAccess,
  MomentsPersistencePort,
  MomentsQueryPort,
} from '../../../application/ports/moments-persistence.port';

@Injectable()
export class TypeOrmMomentsPersistence implements MomentsPersistencePort {
  constructor(private readonly dataSource: DataSource) {}

  query(sql: string, parameters?: unknown[]): Promise<unknown> {
    return this.dataSource.query(sql, parameters);
  }

  async findPublishedCommentPost(commentId: string) {
    const [post] = await this.dataSource.query<MomentPostAccess[]>(
      `SELECT p.id,p.meetup_id,p.author_id,p.audience
       FROM moment_comments c JOIN moment_posts p ON p.id=c.post_id
       WHERE c.id=$1 AND c.deleted_at IS NULL AND p.status='ready' AND p.publication_status='published'`,
      [commentId],
    );
    return post;
  }

  listCommentRows({
    postId,
    actorId,
    cursor,
    limit,
  }: Parameters<MomentsPersistencePort['listCommentRows']>[0]) {
    return this.dataSource.query<MomentCommentRow[]>(
      `SELECT c.id,c.post_id,c.author_id,c.content,c.created_at,c.parent_comment_id,c.deleted_at,
              to_char(c.created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time,
              CASE WHEN parent.deleted_at IS NOT NULL THEN
                json_build_object('id',parent.id,'created_at',parent.created_at)
              END AS deleted_parent,
              (SELECT count(*)::int FROM moment_comment_reactions r WHERE r.comment_id=c.id) AS like_count,
              EXISTS(SELECT 1 FROM moment_comment_reactions r WHERE r.comment_id=c.id AND r.user_id=$5) AS liked_by_me
       FROM moment_comments c
       LEFT JOIN moment_comments parent ON parent.id=c.parent_comment_id AND parent.post_id=c.post_id
       WHERE c.post_id=$1 AND (
         c.deleted_at IS NULL OR (c.parent_comment_id IS NULL AND EXISTS (
           SELECT 1 FROM moment_comments r
           WHERE r.parent_comment_id=c.id AND r.post_id=c.post_id AND r.deleted_at IS NULL
         ))
       )
         AND ($2::timestamptz IS NULL OR (c.created_at,c.id)<($2::timestamptz,$3::uuid))
       ORDER BY c.created_at DESC,c.id DESC LIMIT $4`,
      [postId, cursor?.createdAt ?? null, cursor?.id ?? null, limit, actorId],
    );
  }

  transaction<T>(work: (manager: MomentsQueryPort) => Promise<T>): Promise<T> {
    return this.dataSource.transaction((manager) =>
      work({
        query: (sql, parameters) => manager.query(sql, parameters),
        lockPublishedPost: async (postId) => {
          const [post] = await manager.query<MomentPostAccess[]>(
            `SELECT id,meetup_id,author_id,audience FROM moment_posts
             WHERE id=$1 AND status='ready' AND publication_status='published' FOR UPDATE`,
            [postId],
          );
          return post;
        },
        lockActiveComment: async (postId, commentId) => {
          const [comment] = await manager.query<MomentCommentRow[]>(
            `SELECT id,post_id,author_id,content,created_at,parent_comment_id
             FROM moment_comments WHERE post_id=$1 AND id=$2 AND deleted_at IS NULL FOR UPDATE`,
            [postId, commentId],
          );
          return comment;
        },
        insertComment: async ({ id, postId, authorId, content, parentId }) => {
          const [comment] = await manager.query<MomentCommentRow[]>(
            `INSERT INTO moment_comments (id,post_id,author_id,content,parent_comment_id,created_at,updated_at)
             VALUES ($1,$2,$3,$4,$5,now(),now()) RETURNING id,post_id,author_id,content,created_at,parent_comment_id`,
            [id, postId, authorId, content, parentId],
          );
          return comment;
        },
        updateComment: async (id, content) => {
          await manager.query(
            'UPDATE moment_comments SET content=$2,updated_at=now() WHERE id=$1',
            [id, content],
          );
        },
        deleteComment: async (id) => {
          await manager.query(
            "UPDATE moment_comments SET content='',deleted_at=now(),updated_at=now() WHERE id=$1",
            [id],
          );
        },
        setCommentLike: async (id, actorId, liked) => {
          await manager.query(
            liked
              ? 'INSERT INTO moment_comment_reactions (comment_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING'
              : 'DELETE FROM moment_comment_reactions WHERE comment_id=$1 AND user_id=$2',
            [id, actorId],
          );
        },
        commentReactions: async (id, actorId) => {
          const [counts] = await manager.query<
            Array<{ like_count: number; liked_by_me: boolean }>
          >(
            `SELECT count(*)::int AS like_count,
                    EXISTS(SELECT 1 FROM moment_comment_reactions WHERE comment_id=$1 AND user_id=$2) AS liked_by_me
             FROM moment_comment_reactions WHERE comment_id=$1`,
            [id, actorId],
          );
          return counts;
        },
        addOutbox: (event, delivery) =>
          new TypeOrmTransactionalOutbox(manager).add(event, delivery),
      }),
    );
  }
}
