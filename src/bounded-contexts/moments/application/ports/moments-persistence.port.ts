export const MOMENTS_PERSISTENCE = Symbol('MOMENTS_PERSISTENCE');
import type { IntegrationEvent } from '../../../../shared-kernel/application/integration-event.contract';
import type { OutboxPort } from '../../../../shared-kernel/application/outbox.port';

export interface MomentPostAccess {
  id: string;
  meetup_id: string;
  author_id: string;
  audience: 'members' | 'friends';
}

export interface MomentCommentRow {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: Date | string;
  parent_comment_id: string | null;
  deleted_at?: Date | string | null;
  like_count?: number;
  liked_by_me?: boolean;
  cursor_time?: string;
  deleted_parent?: { id: string; created_at: string } | null;
}

/** Transactional persistence boundary for the Moments context. */
export interface MomentsQueryPort {
  query(sql: string, parameters?: unknown[]): Promise<unknown>;
  lockPublishedPost(postId: string): Promise<MomentPostAccess | undefined>;
  lockActiveComment(
    postId: string,
    commentId: string,
  ): Promise<MomentCommentRow | undefined>;
  insertComment(input: {
    id: string;
    postId: string;
    authorId: string;
    content: string;
    parentId: string | null;
  }): Promise<MomentCommentRow>;
  updateComment(commentId: string, content: string): Promise<void>;
  deleteComment(commentId: string): Promise<void>;
  setCommentLike(
    commentId: string,
    actorId: string,
    liked: boolean,
  ): Promise<void>;
  commentReactions(
    commentId: string,
    actorId: string,
  ): Promise<{ like_count: number; liked_by_me: boolean }>;
  addOutbox(
    event: IntegrationEvent,
    delivery: Parameters<OutboxPort['add']>[1],
  ): Promise<void>;
}

export interface MomentsPersistencePort extends Pick<
  MomentsQueryPort,
  'query'
> {
  findPublishedCommentPost(
    commentId: string,
  ): Promise<MomentPostAccess | undefined>;
  listCommentRows(input: {
    postId: string;
    actorId: string;
    cursor: { createdAt: string; id: string } | null;
    limit: number;
  }): Promise<MomentCommentRow[]>;
  transaction<T>(work: (manager: MomentsQueryPort) => Promise<T>): Promise<T>;
}
