import { createHash, randomUUID } from 'node:crypto';
import type { MomentCommentCreatedV1 } from '../../../shared-kernel/application/integration-event.contract';
import { extname } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { FriendshipReader } from '../../friends/application/public/friendship-reader';
import { UserDirectory } from '../../auth/application/public/user-directory';
import { MeetupMembershipReader } from '../../meetups/application/public/meetup-membership-reader';
import { MomentError, momentError } from '../domain/errors/moment.error';
import type { MomentsConfigPort } from './ports/moments-config.port';
import type {
  MomentMediaStoragePort,
  MomentResourceType,
  MomentStoredFile,
} from './ports/moment-media-storage.port';
import {
  type MomentsPersistencePort,
  type MomentsQueryPort,
} from './ports/moments-persistence.port';
import {
  canViewMoment,
  MOMENT_LIMITS,
  type MomentAudience,
} from '../domain/moment-policy';

const MAX_FILES = MOMENT_LIMITS.attachments;
const MAX_PHOTO_BYTES = MOMENT_LIMITS.photoBytes;
const MAX_VIDEO_BYTES = MOMENT_LIMITS.videoBytes;
const MAX_TOTAL_BYTES = MOMENT_LIMITS.totalBytes;
const MAX_VIDEO_SECONDS = MOMENT_LIMITS.videoDurationSeconds;
const URL_TTL_SECONDS = MOMENT_LIMITS.mediaUrlTtlSeconds;
const MAX_PAGE_SIZE = MOMENT_LIMITS.pageSize;
const allowed = new Map<
  string,
  { mime: string; kind: 'photo' | 'video'; resourceType: 'image' | 'video' }
>([
  ['.jpg', { mime: 'image/jpeg', kind: 'photo', resourceType: 'image' }],
  ['.jpeg', { mime: 'image/jpeg', kind: 'photo', resourceType: 'image' }],
  ['.png', { mime: 'image/png', kind: 'photo', resourceType: 'image' }],
  ['.webp', { mime: 'image/webp', kind: 'photo', resourceType: 'image' }],
  ['.mp4', { mime: 'video/mp4', kind: 'video', resourceType: 'video' }],
  ['.webm', { mime: 'video/webm', kind: 'video', resourceType: 'video' }],
]);

export interface MomentUpload {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  size: number;
}

export class MomentsService {
  constructor(
    private readonly db: MomentsPersistencePort,
    private readonly config: MomentsConfigPort,
    private readonly storage: MomentMediaStoragePort,
    private readonly memberships: MeetupMembershipReader,
    private readonly friendships: FriendshipReader,
    private readonly users: UserDirectory,
  ) {}

  capabilities() {
    return {
      maxAttachments: MAX_FILES,
      maxPhotoBytes: MAX_PHOTO_BYTES,
      maxVideoBytes: MAX_VIDEO_BYTES,
      maxTotalBytes: MAX_TOTAL_BYTES,
      maxVideoDurationSeconds: MAX_VIDEO_SECONDS,
      // Keep the capability endpoint and create path fail-closed when a
      // deployment has not loaded the feature flag.
      videoEnabled: this.config.videoEnabled(),
      supportedPhotoTypes: ['image/jpeg', 'image/png', 'image/webp'],
      supportedVideoTypes: ['video/mp4', 'video/webm'],
      mediaUrlTtlSeconds: URL_TTL_SECONDS,
    };
  }

  async create(input: {
    actorId: string;
    meetupId: string;
    clientRequestId: string;
    content?: string;
    audience?: MomentAudience;
    files: MomentUpload[];
  }) {
    const actorId = input.actorId.toLowerCase();
    const meetupId = input.meetupId.toLowerCase();
    const clientRequestId = input.clientRequestId.toLowerCase();
    const content = input.content?.trim() || null;
    const audience = input.audience ?? 'members';
    if (!content && !input.files.length)
      throw momentError.invalidInput(
        'A moment needs text or at least one file',
      );
    if (content && content.length > MOMENT_LIMITS.textLength)
      throw momentError.invalidInput(
        'Moment text cannot exceed 2000 characters',
      );
    if (!['members', 'friends'].includes(audience))
      throw momentError.invalidInput('Invalid moment audience');
    if (
      !(await this.memberships.areAcceptedInMomentMeetup(meetupId, [actorId]))
    )
      throw momentError.forbidden('Only current accepted members can post');
    const validated = await this.validateFiles(input.files);
    const requestHash = createHash('sha256')
      .update(
        JSON.stringify({
          meetupId,
          content,
          audience,
          files: validated.map((f) => [f.mimeType, f.size, f.fingerprint]),
        }),
      )
      .digest('hex');
    const existing = (await this.db.query(
      `SELECT id,request_hash,status FROM moment_posts WHERE author_id=$1 AND client_request_id=$2`,
      [actorId, clientRequestId],
    )) as { id: string; request_hash: string; status: string }[];
    if (existing[0]) {
      if (existing[0].request_hash !== requestHash)
        throw momentError.conflict(
          'clientRequestId was already used for different content',
        );
      if (existing[0].status !== 'ready')
        throw momentError.conflict(
          'The original moment request did not complete',
        );
      return this.getPost(actorId, existing[0].id);
    }
    // Rollback disables new video posts, but must not break an idempotent
    // replay of a post that was already committed while video was enabled.
    if (
      !this.config.videoEnabled() &&
      validated.some((file) => file.kind === 'video')
    )
      throw momentError.invalidInput(
        'Video moments are temporarily unavailable',
      );

    const uploaded: Array<{
      file: MomentStoredFile;
      item: (typeof validated)[number];
    }> = [];
    // Each retry gets its own object keys so a delayed cleanup from a failed
    // attempt can never delete the successful retry's assets.
    const uploadAttemptId = randomUUID();
    const postId = randomUUID();
    try {
      for (const [position, item] of validated.entries()) {
        let file: MomentStoredFile;
        try {
          file = await this.storage.upload({
            buffer: item.file.buffer,
            fileName: item.file.originalName,
            resourceType: item.resourceType,
            key: `moments/${actorId}/${clientRequestId}/${uploadAttemptId}/${position}-${item.fingerprint}`,
          });
        } catch (error) {
          if (
            error instanceof MomentError &&
            error.code === 'MOMENT_MEDIA_UNAVAILABLE'
          )
            throw error;
          throw momentError.mediaUnavailable('Moment media upload failed');
        }
        if (
          item.kind === 'video' &&
          (!file.durationSeconds || file.durationSeconds > MAX_VIDEO_SECONDS)
        ) {
          uploaded.push({ file, item });
          throw momentError.invalidInput(
            `Videos must be ${MAX_VIDEO_SECONDS} seconds or shorter`,
          );
        }
        if (item.kind === 'video' && !file.thumbnailUrl) {
          uploaded.push({ file, item });
          throw momentError.mediaUnavailable(
            'Video thumbnail processing failed',
          );
        }
        uploaded.push({ file, item });
      }
      if (
        !(await this.memberships.areAcceptedInMomentMeetup(meetupId, [actorId]))
      )
        throw momentError.forbidden(
          'Meetup membership changed while the files were uploading',
        );
      await this.db.transaction(async (manager) => {
        await manager.query(
          `INSERT INTO moment_posts (id,meetup_id,author_id,client_request_id,request_hash,content,audience,status,created_at,updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,'ready',now(),now())`,
          [
            postId,
            meetupId,
            actorId,
            clientRequestId,
            requestHash,
            content,
            audience,
          ],
        );
        for (const [position, { file, item }] of uploaded.entries()) {
          await manager.query(
            `INSERT INTO moment_attachments (id,post_id,position,kind,storage_key,resource_type,format,mime_type,byte_size,duration_seconds,thumbnail_url,created_at)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())`,
            [
              randomUUID(),
              postId,
              position,
              item.kind,
              file.key,
              file.resourceType,
              file.format,
              item.mimeType,
              file.bytes,
              file.durationSeconds ?? null,
              file.thumbnailUrl ?? null,
            ],
          );
        }
        await manager.query(
          `DELETE FROM moment_media_cleanup WHERE storage_key = ANY($1::varchar[])`,
          [uploaded.map(({ file }) => file.key)],
        );
      });
    } catch (error) {
      const duplicate = (await this.db.query(
        `SELECT id,request_hash,status FROM moment_posts WHERE author_id=$1 AND client_request_id=$2`,
        [actorId, clientRequestId],
      )) as { id: string; request_hash: string; status: string }[];
      if (
        duplicate[0]?.request_hash === requestHash &&
        duplicate[0].status === 'ready'
      ) {
        // Another concurrent retry committed the canonical post. This request
        // uploaded under a distinct attempt key, so those assets are orphans.
        if (uploaded.length)
          await this.enqueueCleanup(uploaded.map(({ file }) => file));
        return this.getPost(actorId, duplicate[0].id);
      }
      if (uploaded.length)
        await this.enqueueCleanup(uploaded.map(({ file }) => file));
      throw error;
    }
    return this.getPost(actorId, postId);
  }

  async listAlbum(
    actorId: string,
    meetupId: string,
    cursor?: string,
    limit = 20,
  ) {
    const actor = actorId.toLowerCase();
    const meetup = meetupId.toLowerCase();
    this.validateLimit(limit);
    if (!(await this.memberships.areAcceptedInMomentMeetup(meetup, [actor])))
      throw momentError.forbidden('Moment album is not available');
    return this.listPosts(`p.meetup_id=$1`, [meetup], actor, cursor, limit);
  }

  async listFeed(actorId: string, cursor?: string, limit = 20) {
    const actor = actorId.toLowerCase();
    this.validateLimit(limit);
    const friends = await this.friendships.acceptedFriendIds(actor);
    const visibleAuthors = [...new Set(friends)];
    if (!visibleAuthors.length) return { items: [], nextCursor: null };
    return this.listPosts(
      `p.author_id=ANY($1::uuid[]) AND p.audience='friends'`,
      [visibleAuthors],
      actor,
      cursor,
      limit,
    );
  }

  async getPost(actorId: string, postId: string) {
    const rows = (await this.db.query(
      `SELECT p.id,p.meetup_id,p.author_id,p.content,p.audience,p.publication_status,p.created_at,
              (SELECT count(*)::int FROM moment_reactions r WHERE r.post_id=p.id) AS like_count,
              (SELECT count(*)::int FROM moment_comments c WHERE c.post_id=p.id AND c.deleted_at IS NULL) AS comment_count,
              EXISTS(SELECT 1 FROM moment_reactions r WHERE r.post_id=p.id AND r.user_id=$2) AS liked_by_me
         FROM moment_posts p WHERE p.id=$1 AND p.status='ready'
           AND (p.publication_status='published' OR p.author_id=$2)`,
      [postId.toLowerCase(), actorId.toLowerCase()],
    )) as MomentRow[];
    if (!rows[0] || !(await this.canRead(actorId, rows[0])))
      throw momentError.notFound('Moment not found');
    return this.attachmentsFor([rows[0]]).then(([item]) => item);
  }

  async delete(actorId: string, postId: string): Promise<void> {
    const actor = actorId.toLowerCase();
    const post = (await this.db.query(
      `SELECT id,author_id,status FROM moment_posts WHERE id=$1`,
      [postId.toLowerCase()],
    )) as { id: string; author_id: string; status: string }[];
    if (!post[0]) throw momentError.notFound('Moment not found');
    if (post[0].author_id !== actor)
      throw momentError.forbidden('Only the author can delete this moment');
    if (post[0].status === 'deleted') return;
    const deleted = await this.db.transaction(async (manager) => {
      const locked = (await manager.query(
        `SELECT author_id,status FROM moment_posts WHERE id=$1 FOR UPDATE`,
        [post[0].id],
      )) as Array<{ author_id: string; status: string }>;
      if (!locked[0]) throw momentError.notFound('Moment not found');
      if (locked[0].author_id !== actor)
        throw momentError.forbidden('Only the author can delete this moment');
      if (locked[0].status === 'deleted') return false;
      if (locked[0].status !== 'ready')
        throw momentError.conflict(
          'Moment cannot be deleted in its current state',
        );

      // Locking the post first serializes deletion with attachment edits. Read
      // attachments after acquiring that lock so cleanup includes any edit
      // that committed while this delete was waiting.
      const files = (await manager.query(
        `SELECT storage_key,resource_type,format FROM moment_attachments WHERE post_id=$1`,
        [post[0].id],
      )) as CleanupRow[];
      for (const file of files) await this.insertCleanup(manager, file);
      await manager.query(
        `UPDATE moment_posts SET status='deleted',deleted_at=now(),updated_at=now() WHERE id=$1`,
        [post[0].id],
      );
      return true;
    });
    if (deleted) await this.retryCleanup();
  }

  async updateContent(actorId: string, postId: string, content: string) {
    const actor = actorId.toLowerCase();
    const post = await this.readablePost(actor, postId, true);
    if (post.author_id !== actor)
      throw momentError.forbidden('Only the author can edit this moment');
    if (
      !(await this.memberships.areAcceptedInMomentMeetup(post.meetup_id, [
        actor,
      ]))
    )
      throw momentError.forbidden('Current meetup membership is required');
    const text = content.trim();
    if (text.length > MOMENT_LIMITS.textLength)
      throw momentError.invalidInput(
        'Moment text cannot exceed 2000 characters',
      );
    await this.db.transaction(async (manager) => {
      const locked = (await manager.query(
        `SELECT status FROM moment_posts WHERE id=$1 AND author_id=$2 FOR UPDATE`,
        [post.id, actor],
      )) as Array<{ status: string }>;
      if (!locked[0] || locked[0].status !== 'ready')
        throw momentError.notFound('Moment not found');
      const attachmentRows = (await manager.query(
        `SELECT count(*)::int AS count FROM moment_attachments WHERE post_id=$1`,
        [post.id],
      )) as Array<{ count: number }>;
      if (!text && Number(attachmentRows[0]?.count ?? 0) === 0)
        throw momentError.invalidInput(
          'A moment needs text or at least one file',
        );
      await manager.query(
        `UPDATE moment_posts SET content=$2,updated_at=now() WHERE id=$1 AND status='ready'`,
        [post.id, text || null],
      );
    });
    return this.getPost(actor, post.id);
  }

  async addAttachments(actorId: string, postId: string, files: MomentUpload[]) {
    const actor = actorId.toLowerCase();
    const post = await this.readablePost(actor, postId, true);
    if (post.author_id !== actor)
      throw momentError.forbidden('Only the author can edit this moment');
    if (
      !(await this.memberships.areAcceptedInMomentMeetup(post.meetup_id, [
        actor,
      ]))
    )
      throw momentError.forbidden('Current meetup membership is required');
    if (!files.length)
      throw momentError.invalidInput('At least one file is required');
    const validated = await this.validateFiles(files);
    const current = (await this.db.query(
      `SELECT count(*)::int AS count,coalesce(sum(byte_size),0)::int AS bytes FROM moment_attachments WHERE post_id=$1`,
      [post.id],
    )) as Array<{ count: number; bytes: number }>;
    if (Number(current[0]?.count ?? 0) + validated.length > MAX_FILES)
      throw momentError.invalidInput(
        `At most ${MAX_FILES} files are allowed per moment`,
      );
    if (
      Number(current[0]?.bytes ?? 0) +
        validated.reduce((sum, item) => sum + item.size, 0) >
      MAX_TOTAL_BYTES
    )
      throw momentError.invalidInput(
        'Moment files exceed the 50 MB total limit',
      );
    if (
      !this.config.videoEnabled() &&
      validated.some((item) => item.kind === 'video')
    )
      throw momentError.invalidInput(
        'Video moments are temporarily unavailable',
      );
    const uploaded: Array<{
      file: MomentStoredFile;
      item: (typeof validated)[number];
    }> = [];
    try {
      for (const item of validated) {
        let file: MomentStoredFile;
        try {
          file = await this.storage.upload({
            buffer: item.file.buffer,
            fileName: item.file.originalName,
            resourceType: item.resourceType,
            key: `moments/${actor}/${post.id}/edit-${randomUUID()}-${item.fingerprint}`,
          });
        } catch (error) {
          if (
            error instanceof MomentError &&
            error.code === 'MOMENT_MEDIA_UNAVAILABLE'
          )
            throw error;
          throw momentError.mediaUnavailable('Moment media upload failed');
        }
        if (
          item.kind === 'video' &&
          (!file.durationSeconds || file.durationSeconds > MAX_VIDEO_SECONDS)
        ) {
          uploaded.push({ file, item });
          throw momentError.invalidInput(
            `Videos must be ${MAX_VIDEO_SECONDS} seconds or shorter`,
          );
        }
        if (item.kind === 'video' && !file.thumbnailUrl) {
          uploaded.push({ file, item });
          throw momentError.mediaUnavailable(
            'Video thumbnail processing failed',
          );
        }
        uploaded.push({ file, item });
      }
      if (
        !(await this.memberships.areAcceptedInMomentMeetup(post.meetup_id, [
          actor,
        ]))
      )
        throw momentError.forbidden(
          'Meetup membership changed while the files were uploading',
        );
      await this.db.transaction(async (manager) => {
        const locked = (await manager.query(
          `SELECT author_id,status FROM moment_posts WHERE id=$1 FOR UPDATE`,
          [post.id],
        )) as Array<{
          author_id: string;
          status: string;
        }>;
        const current = (await manager.query(
          `SELECT COUNT(*)::int AS count,COALESCE(SUM(byte_size),0)::int AS bytes
           FROM moment_attachments WHERE post_id=$1`,
          [post.id],
        )) as Array<{
          count: number;
          bytes: number;
        }>;
        const lockedPost = locked[0];
        const currentAttachments = current[0];
        if (
          !lockedPost ||
          lockedPost.status !== 'ready' ||
          lockedPost.author_id !== actor
        )
          throw momentError.notFound('Moment not found');
        if (
          Number(currentAttachments?.count ?? 0) + uploaded.length >
            MAX_FILES ||
          Number(currentAttachments?.bytes ?? 0) +
            uploaded.reduce((sum, item) => sum + item.item.size, 0) >
            MAX_TOTAL_BYTES
        )
          throw momentError.conflict(
            'Moment changed while its attachments were uploading; retry the edit',
          );
        const countRows = (await manager.query(
          `SELECT coalesce(max(position),-1)::int AS last_position FROM moment_attachments WHERE post_id=$1`,
          [post.id],
        )) as Array<{ last_position: number }>;
        let position = Number(countRows[0]?.last_position ?? -1) + 1;
        for (const { file, item } of uploaded) {
          await manager.query(
            `INSERT INTO moment_attachments (id,post_id,position,kind,storage_key,resource_type,format,mime_type,byte_size,duration_seconds,thumbnail_url,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,now())`,
            [
              randomUUID(),
              post.id,
              position++,
              item.kind,
              file.key,
              file.resourceType,
              file.format,
              item.mimeType,
              file.bytes,
              file.durationSeconds ?? null,
              file.thumbnailUrl ?? null,
            ],
          );
        }
      });
    } catch (error) {
      if (uploaded.length)
        await this.enqueueCleanup(uploaded.map(({ file }) => file));
      throw error;
    }
    return this.getPost(actor, post.id);
  }

  async deleteAttachment(
    actorId: string,
    postId: string,
    attachmentId: string,
  ) {
    const actor = actorId.toLowerCase();
    const rows = (await this.db.query(
      `SELECT p.id,p.author_id,p.content,p.meetup_id,a.id AS attachment_id,a.storage_key,a.resource_type,a.format,
         (SELECT count(*)::int FROM moment_attachments WHERE post_id=p.id) AS attachment_count
       FROM moment_posts p JOIN moment_attachments a ON a.post_id=p.id
       WHERE p.id=$1 AND a.id=$2 AND p.status='ready'`,
      [postId.toLowerCase(), attachmentId.toLowerCase()],
    )) as Array<{
      id: string;
      author_id: string;
      content: string | null;
      meetup_id: string;
      attachment_id: string;
      storage_key: string;
      resource_type: 'image' | 'video';
      format: string;
      attachment_count: number;
    }>;
    const row = rows[0];
    if (!row) throw momentError.notFound('Moment attachment not found');
    if (row.author_id !== actor)
      throw momentError.forbidden('Only the author can edit this moment');
    if (
      !(await this.memberships.areAcceptedInMomentMeetup(row.meetup_id, [
        actor,
      ]))
    )
      throw momentError.forbidden('Current meetup membership is required');
    await this.db.transaction(async (manager) => {
      const locked = (await manager.query(
        `SELECT id,author_id,status,content FROM moment_posts WHERE id=$1 FOR UPDATE`,
        [row.id],
      )) as Array<{
        id: string;
        author_id: string;
        status: string;
        content: string | null;
      }>;
      if (
        !locked[0] ||
        locked[0].status !== 'ready' ||
        locked[0].author_id !== actor
      )
        throw momentError.notFound('Moment not found');
      const attachments = (await manager.query(
        `SELECT id,storage_key,resource_type,format FROM moment_attachments
         WHERE id=$1 AND post_id=$2 FOR UPDATE`,
        [row.attachment_id, row.id],
      )) as CleanupRow[];
      if (!attachments[0])
        throw momentError.notFound('Moment attachment not found');
      const counts = (await manager.query(
        `SELECT count(*)::int AS count FROM moment_attachments WHERE post_id=$1`,
        [row.id],
      )) as Array<{ count: number }>;
      if (Number(counts[0]?.count ?? 0) <= 1 && !locked[0].content)
        throw momentError.invalidInput(
          'A moment needs text or at least one file',
        );
      await this.insertCleanup(manager, attachments[0]);
      await manager.query(`DELETE FROM moment_attachments WHERE id=$1`, [
        attachments[0].id,
      ]);
    });
    await this.retryCleanup();
    return this.getPost(actor, row.id);
  }

  async setAudience(actorId: string, postId: string, audience: MomentAudience) {
    const actor = actorId.toLowerCase();
    if (!['members', 'friends'].includes(audience))
      throw momentError.invalidInput('Invalid moment audience');
    const post = (await this.db.query(
      `SELECT id,meetup_id,author_id FROM moment_posts WHERE id=$1 AND status='ready'`,
      [postId.toLowerCase()],
    )) as { id: string; meetup_id: string; author_id: string }[];
    if (!post[0]) throw momentError.notFound('Moment not found');
    if (post[0].author_id !== actor)
      throw momentError.forbidden(
        'Only the author can change this moment audience',
      );
    if (
      !(await this.memberships.areAcceptedInMomentMeetup(post[0].meetup_id, [
        actor,
      ]))
    )
      throw momentError.forbidden('Current meetup membership is required');
    await this.db.query(
      `UPDATE moment_posts SET audience=$2,updated_at=now() WHERE id=$1 AND status='ready'`,
      [post[0].id, audience],
    );
    return this.getPost(actor, post[0].id);
  }

  async setPublicationStatus(
    actorId: string,
    postId: string,
    status: 'published' | 'hidden',
  ) {
    const actor = actorId.toLowerCase();
    const posts = (await this.db.query(
      `SELECT id,meetup_id,author_id FROM moment_posts WHERE id=$1 AND status='ready'`,
      [postId.toLowerCase()],
    )) as Array<{ id: string; meetup_id: string; author_id: string }>;
    const post = posts[0];
    if (!post) throw momentError.notFound('Moment not found');
    if (post.author_id !== actor)
      throw momentError.forbidden(
        'Only the author can change this moment status',
      );
    if (
      !(await this.memberships.areAcceptedInMomentMeetup(post.meetup_id, [
        actor,
      ]))
    )
      throw momentError.forbidden('Current meetup membership is required');
    if (!['published', 'hidden'].includes(status))
      throw momentError.invalidInput('Invalid moment status');
    await this.db.query(
      `UPDATE moment_posts SET publication_status=$2,updated_at=now() WHERE id=$1 AND status='ready'`,
      [post.id, status],
    );
    return this.getPost(actor, post.id);
  }

  async setLike(actorId: string, postId: string, liked: boolean) {
    const post = await this.readablePost(actorId, postId);
    const actor = actorId.toLowerCase();
    if (liked) {
      await this.db.query(
        `INSERT INTO moment_reactions (post_id,user_id,reaction,created_at) VALUES ($1,$2,'like',now()) ON CONFLICT (post_id,user_id) DO NOTHING`,
        [post.id, actor],
      );
    } else {
      await this.db.query(
        `DELETE FROM moment_reactions WHERE post_id=$1 AND user_id=$2`,
        [post.id, actor],
      );
    }
    return this.getPost(actor, post.id);
  }

  async listComments(
    actorId: string,
    postId: string,
    cursor?: string,
    limit = 30,
  ) {
    const post = await this.readablePost(actorId, postId);
    this.validateLimit(limit);
    const decoded = decodeCursor(cursor);
    const rows = (await this.db.query(
      `SELECT c.id,c.post_id,c.author_id,c.content,c.created_at,c.parent_comment_id,
              (SELECT count(*)::int FROM moment_comment_reactions r WHERE r.comment_id=c.id) AS like_count,
              EXISTS(SELECT 1 FROM moment_comment_reactions r WHERE r.comment_id=c.id AND r.user_id=$5) AS liked_by_me
       FROM moment_comments c
       WHERE post_id=$1 AND deleted_at IS NULL
         AND ($2::timestamptz IS NULL OR (c.created_at,c.id)<($2::timestamptz,$3::uuid))
       ORDER BY c.created_at DESC,c.id DESC LIMIT $4`,
      [
        post.id,
        decoded?.createdAt ?? null,
        decoded?.id ?? null,
        limit + 1,
        actorId.toLowerCase(),
      ],
    )) as CommentRow[];
    const page = rows.slice(0, limit);
    const authors = await this.users.findActiveByIds([
      ...new Set(page.map((row) => row.author_id)),
    ]);
    const authorsById = new Map(authors.map((author) => [author.id, author]));
    return {
      items: page.map((row) => ({
        ...commentDto(row),
        author: authorsById.get(row.author_id) ?? null,
      })),
      nextCursor:
        rows.length > limit ? encodeCursor(page[page.length - 1]) : null,
    };
  }

  async addComment(actorId: string, postId: string, content: string) {
    const post = await this.readablePost(actorId, postId);
    const comment = await this.insertComment({
      actorId,
      postId: post.id,
      content,
      postAuthorId: post.author_id,
    });
    return comment;
  }

  async addReply(actorId: string, commentId: string, content: string) {
    const parents = (await this.db.query(
      `SELECT c.id,c.post_id,c.author_id,c.parent_comment_id,p.author_id AS post_author,p.meetup_id,p.audience
       FROM moment_comments c JOIN moment_posts p ON p.id=c.post_id
       WHERE c.id=$1 AND c.deleted_at IS NULL AND p.status='ready'
         AND p.publication_status='published'`,
      [commentId.toLowerCase()],
    )) as Array<{
      id: string;
      post_id: string;
      author_id: string;
      parent_comment_id: string | null;
      post_author: string;
      meetup_id: string;
      audience: 'members' | 'friends';
    }>;
    const parent = parents[0];
    if (!parent || !(await this.canRead(actorId, parent)))
      throw momentError.notFound('Comment not found');
    if (parent.parent_comment_id)
      throw momentError.invalidInput(
        'Replies can only target a top-level comment',
      );
    return this.insertComment({
      actorId,
      postId: parent.post_id,
      parentCommentId: parent.id,
      content,
      recipientId: parent.author_id,
      postAuthorId: parent.post_author,
    });
  }

  private async insertComment(input: {
    actorId: string;
    postId: string;
    content: string;
    parentCommentId?: string;
    recipientId?: string;
    postAuthorId: string;
  }) {
    const text = input.content.trim();
    if (!text || text.length > MOMENT_LIMITS.commentLength)
      throw momentError.invalidInput(
        `Comment must be 1 to ${MOMENT_LIMITS.commentLength} characters`,
      );
    const id = randomUUID();
    const actor = input.actorId.toLowerCase();
    const rows = await this.db.transaction(async (manager) => {
      const inserted = (await manager.query(
        `INSERT INTO moment_comments (id,post_id,author_id,content,parent_comment_id,created_at,updated_at)
         VALUES ($1,$2,$3,$4,$5,now(),now()) RETURNING id,post_id,author_id,content,created_at,parent_comment_id`,
        [id, input.postId, actor, text, input.parentCommentId ?? null],
      )) as CommentRow[];
      const recipientId = input.recipientId ?? input.postAuthorId;
      if (recipientId !== actor) {
        const event: MomentCommentCreatedV1 = {
          eventId: randomUUID(),
          eventName: 'MomentCommentCreated.v1',
          occurredAt: new Date().toISOString(),
          postId: input.postId,
          commentId: id,
          authorUserId: actor,
          recipientUserId: recipientId,
          ...(input.parentCommentId && {
            parentCommentId: input.parentCommentId,
          }),
        };
        await manager.addOutbox(event, {
          destination: 'realtime',
          recipientIds: [recipientId],
        });
        await manager.addOutbox(
          { ...event, eventId: randomUUID() },
          { destination: 'push', recipientIds: [recipientId] },
        );
      }
      return inserted;
    });
    const [author] = await this.users.findActiveByIds([actor]);
    return { ...commentDto(rows[0]), author: author ?? null };
  }

  async updateComment(actorId: string, commentId: string, content: string) {
    const actor = actorId.toLowerCase();
    const text = content.trim();
    if (!text || text.length > MOMENT_LIMITS.commentLength)
      throw momentError.invalidInput(
        `Comment must be 1 to ${MOMENT_LIMITS.commentLength} characters`,
      );
    const rows = (await this.db.query(
      `SELECT c.id,c.post_id,c.author_id,c.content,c.created_at,c.parent_comment_id,p.meetup_id,p.audience
       FROM moment_comments c JOIN moment_posts p ON p.id=c.post_id
       WHERE c.id=$1 AND c.deleted_at IS NULL AND p.status='ready'
         AND p.publication_status='published'`,
      [commentId.toLowerCase()],
    )) as Array<
      CommentRow & { meetup_id: string; audience: 'members' | 'friends' }
    >;
    const comment = rows[0];
    if (!comment || !(await this.canRead(actor, comment)))
      throw momentError.notFound('Comment not found');
    if (comment.author_id !== actor)
      throw momentError.forbidden(
        'Only the comment author can edit this comment',
      );
    await this.db.query(
      `UPDATE moment_comments SET content=$2,updated_at=now() WHERE id=$1`,
      [comment.id, text],
    );
    const reactions = (await this.db.query(
      `SELECT count(*)::int AS like_count,
              EXISTS(SELECT 1 FROM moment_comment_reactions WHERE comment_id=$1 AND user_id=$2) AS liked_by_me
       FROM moment_comment_reactions WHERE comment_id=$1`,
      [comment.id, actor],
    )) as Array<{ like_count: number; liked_by_me: boolean }>;
    const [author] = await this.users.findActiveByIds([actor]);
    return {
      ...commentDto({
        ...comment,
        content: text,
        like_count: reactions[0]?.like_count ?? 0,
        liked_by_me: reactions[0]?.liked_by_me ?? false,
      }),
      author: author ?? null,
    };
  }

  async setCommentLike(actorId: string, commentId: string, liked: boolean) {
    const actor = actorId.toLowerCase();
    const rows = (await this.db.query(
      `SELECT c.id,c.post_id,p.meetup_id,p.author_id,p.audience
       FROM moment_comments c JOIN moment_posts p ON p.id=c.post_id
       WHERE c.id=$1 AND c.deleted_at IS NULL AND p.status='ready'
         AND p.publication_status='published'`,
      [commentId.toLowerCase()],
    )) as Array<MomentRow & { post_id: string }>;
    const comment = rows[0];
    if (!comment || !(await this.canRead(actor, comment)))
      throw momentError.notFound('Comment not found');
    if (liked) {
      await this.db.query(
        `INSERT INTO moment_comment_reactions (comment_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
        [comment.id, actor],
      );
    } else {
      await this.db.query(
        `DELETE FROM moment_comment_reactions WHERE comment_id=$1 AND user_id=$2`,
        [comment.id, actor],
      );
    }
    const counts = (await this.db.query(
      `SELECT count(*)::int AS like_count,EXISTS(SELECT 1 FROM moment_comment_reactions WHERE comment_id=$1 AND user_id=$2) AS liked_by_me FROM moment_comment_reactions WHERE comment_id=$1`,
      [comment.id, actor],
    )) as Array<{ like_count: number; liked_by_me: boolean }>;
    return {
      commentId: comment.id,
      likeCount: Number(counts[0]?.like_count ?? 0),
      likedByMe: Boolean(counts[0]?.liked_by_me),
    };
  }

  async deleteComment(actorId: string, commentId: string): Promise<void> {
    const actor = actorId.toLowerCase();
    const rows = (await this.db.query(
      `SELECT c.id,c.author_id,p.author_id AS post_author,p.meetup_id,p.audience FROM moment_comments c JOIN moment_posts p ON p.id=c.post_id WHERE c.id=$1 AND c.deleted_at IS NULL AND p.status='ready' AND p.publication_status='published'`,
      [commentId.toLowerCase()],
    )) as {
      id: string;
      author_id: string;
      post_author: string;
      meetup_id: string;
      audience: 'members' | 'friends';
    }[];
    if (!rows[0]) throw momentError.notFound('Comment not found');
    if (!(await this.canRead(actor, rows[0])))
      throw momentError.notFound('Comment not found');
    if (rows[0].author_id !== actor && rows[0].post_author !== actor)
      throw momentError.forbidden(
        'Only the comment or post author can delete this comment',
      );
    await this.db.query(
      `UPDATE moment_comments SET deleted_at=now(),updated_at=now()
       WHERE id=$1 OR parent_comment_id=$1`,
      [rows[0].id],
    );
  }

  async mediaUrl(actorId: string, attachmentId: string) {
    const rows = (await this.db.query(
      `SELECT a.storage_key,a.resource_type,a.format,a.byte_size,p.id AS post_id,p.meetup_id,p.author_id,p.audience,p.status,p.publication_status
       FROM moment_attachments a JOIN moment_posts p ON p.id=a.post_id WHERE a.id=$1`,
      [attachmentId.toLowerCase()],
    )) as MediaRow[];
    const row = rows[0];
    if (
      !row ||
      row.status !== 'ready' ||
      (row.publication_status !== 'published' &&
        row.author_id !== actorId.toLowerCase()) ||
      !(await this.canRead(actorId, row))
    )
      throw momentError.notFound('Media not found');
    const resourceType = row.resource_type as MomentResourceType;
    const expiresAt = new Date(Date.now() + URL_TTL_SECONDS * 1000);
    return {
      url: await this.storage.createPrivateDownloadUrl(
        {
          provider: 'cloudinary',
          key: row.storage_key,
          resourceType,
          format: row.format,
          bytes: row.byte_size,
        },
        expiresAt,
      ),
      expiresAt: expiresAt.toISOString(),
    };
  }

  async thumbnail(actorId: string, attachmentId: string) {
    const rows = (await this.db.query(
      `SELECT a.thumbnail_url,p.meetup_id,p.author_id,p.audience,p.status,p.publication_status
       FROM moment_attachments a JOIN moment_posts p ON p.id=a.post_id WHERE a.id=$1`,
      [attachmentId.toLowerCase()],
    )) as Array<
      Pick<
        MediaRow,
        | 'thumbnail_url'
        | 'meetup_id'
        | 'author_id'
        | 'audience'
        | 'status'
        | 'publication_status'
      >
    >;
    const item = rows[0];
    if (
      !item ||
      item.status !== 'ready' ||
      (item.publication_status !== 'published' &&
        item.author_id !== actorId.toLowerCase()) ||
      !item.thumbnail_url ||
      !(await this.canRead(actorId, item))
    )
      throw momentError.notFound('Moment thumbnail not found');
    const thumbnailUrl = new URL(item.thumbnail_url);
    if (
      thumbnailUrl.protocol !== 'https:' ||
      !['res.cloudinary.com'].includes(thumbnailUrl.hostname)
    )
      throw momentError.mediaUnavailable(
        'Moment thumbnail provider is invalid',
      );
    let response: Response;
    try {
      response = await fetch(thumbnailUrl, {
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw momentError.mediaUnavailable('Moment thumbnail is unavailable');
    }
    if (!response.ok)
      throw momentError.mediaUnavailable('Moment thumbnail is unavailable');
    if (
      !response.headers
        .get('content-type')
        ?.toLowerCase()
        .startsWith('image/jpeg')
    )
      throw momentError.mediaUnavailable('Moment thumbnail format is invalid');
    const maxThumbnailBytes = 2 * 1024 * 1024;
    const declaredSize = Number(response.headers.get('content-length') ?? 0);
    if (declaredSize > maxThumbnailBytes)
      throw momentError.mediaUnavailable(
        'Moment thumbnail exceeded its size limit',
      );
    if (!response.body)
      throw momentError.mediaUnavailable('Moment thumbnail is unavailable');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        totalBytes += value.byteLength;
        if (totalBytes > maxThumbnailBytes) {
          void reader.cancel().catch(() => undefined);
          throw momentError.mediaUnavailable(
            'Moment thumbnail exceeded its size limit',
          );
        }
        chunks.push(value);
      }
    } catch (error) {
      if (
        error instanceof MomentError &&
        error.code === 'MOMENT_MEDIA_UNAVAILABLE'
      )
        throw error;
      throw momentError.mediaUnavailable('Moment thumbnail is unavailable');
    } finally {
      reader.releaseLock();
    }
    const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
    const actualType = await fileTypeFromBuffer(bytes);
    if (!actualType || actualType.mime !== 'image/jpeg')
      throw momentError.mediaUnavailable('Moment thumbnail format is invalid');
    return bytes;
  }

  private async readablePost(
    actorId: string,
    postId: string,
    includeHiddenForAuthor = false,
  ) {
    const rows = (await this.db.query(
      `SELECT id,meetup_id,author_id,audience FROM moment_posts
       WHERE id=$1 AND status='ready'
         AND (publication_status='published' OR ($3::boolean AND author_id=$2))`,
      [postId.toLowerCase(), actorId.toLowerCase(), includeHiddenForAuthor],
    )) as MomentRow[];
    if (!rows[0] || !(await this.canRead(actorId, rows[0])))
      throw momentError.notFound('Moment not found');
    return rows[0];
  }

  private async canRead(
    actorId: string,
    post: Pick<MomentRow, 'meetup_id' | 'author_id' | 'audience'>,
  ) {
    const isAcceptedMeetupMember =
      await this.memberships.areAcceptedInMomentMeetup(post.meetup_id, [
        actorId.toLowerCase(),
      ]);
    const isAcceptedFriend =
      !isAcceptedMeetupMember && post.audience === 'friends'
        ? await this.friendships.areAccepted(
            post.author_id,
            actorId.toLowerCase(),
          )
        : false;
    return canViewMoment({
      isAcceptedMeetupMember,
      isAcceptedFriend,
      audience: post.audience,
    });
  }

  private async listPosts(
    where: string,
    args: unknown[],
    actorId: string,
    cursor?: string,
    limit = 20,
  ) {
    const decoded = decodeCursor(cursor);
    const actorArg = args.length + 1;
    const cursorArg = actorArg + 1;
    const rows = (await this.db.query(
      `SELECT p.id,p.meetup_id,p.author_id,p.content,p.audience,p.publication_status,p.created_at,
              (SELECT count(*)::int FROM moment_reactions r WHERE r.post_id=p.id) AS like_count,
              (SELECT count(*)::int FROM moment_comments c WHERE c.post_id=p.id AND c.deleted_at IS NULL) AS comment_count,
              EXISTS(SELECT 1 FROM moment_reactions r WHERE r.post_id=p.id AND r.user_id=$${actorArg}) AS liked_by_me
         FROM moment_posts p WHERE p.status='ready' AND p.publication_status='published' AND ${where}
           AND ($${cursorArg}::timestamptz IS NULL OR (p.created_at,p.id)<($${cursorArg}::timestamptz,$${cursorArg + 1}::uuid))
         ORDER BY p.created_at DESC,p.id DESC LIMIT $${cursorArg + 2}`,
      [
        ...args,
        actorId,
        decoded?.createdAt ?? null,
        decoded?.id ?? null,
        limit + 1,
      ],
    )) as MomentRow[];
    const page = rows.slice(0, limit);
    const items = await this.attachmentsFor(page);
    return {
      items,
      nextCursor:
        rows.length > limit ? encodeCursor(page[page.length - 1]) : null,
    };
  }

  private async attachmentsFor(rows: MomentRow[]) {
    if (!rows.length) return [];
    const ids = rows.map((row) => row.id);
    const authors = await this.users.findActiveByIds([
      ...new Set(rows.map((row) => row.author_id)),
    ]);
    const authorsById = new Map(authors.map((author) => [author.id, author]));
    const attachments = (await this.db.query(
      `SELECT id,post_id,position,kind,mime_type,byte_size,duration_seconds,thumbnail_url FROM moment_attachments WHERE post_id=ANY($1::uuid[]) ORDER BY post_id,position`,
      [ids],
    )) as AttachmentRow[];
    const byPost = new Map<string, AttachmentRow[]>();
    for (const file of attachments)
      byPost.set(file.post_id, [...(byPost.get(file.post_id) ?? []), file]);
    return rows.map((row) => ({
      id: row.id,
      author: authorsById.get(row.author_id) ?? null,
      content: row.content ?? null,
      audience: row.audience,
      status: row.publication_status ?? 'published',
      createdAt: new Date(row.created_at).toISOString(),
      likeCount: Number(row.like_count ?? 0),
      commentCount: Number(row.comment_count ?? 0),
      ...(row.liked_by_me !== undefined && {
        likedByMe: Boolean(row.liked_by_me),
      }),
      attachments: (byPost.get(row.id) ?? []).map((file) => ({
        id: file.id,
        position: file.position,
        kind: file.kind,
        mimeType: file.mime_type,
        bytes: file.byte_size,
        durationSeconds:
          file.duration_seconds == null ? null : Number(file.duration_seconds),
        thumbnailAvailable: Boolean(file.thumbnail_url),
      })),
    }));
  }

  private async validateFiles(files: MomentUpload[]) {
    if (files.length > MAX_FILES)
      throw momentError.invalidInput(`At most ${MAX_FILES} files are allowed`);
    if (files.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_BYTES)
      throw momentError.invalidInput(
        'Moment files exceed the 50 MB total limit',
      );
    const result = [];
    for (const file of files) {
      const rule = allowed.get(extname(file.originalName).toLowerCase());
      if (
        !rule ||
        file.mimeType !== rule.mime ||
        file.size !== file.buffer.length
      )
        throw momentError.invalidInput(
          'File type, extension, or size is invalid',
        );
      const detected = await fileTypeFromBuffer(file.buffer);
      if (!detected || detected.mime !== rule.mime)
        throw momentError.invalidInput(
          'File signature does not match its declared type',
        );
      const max = rule.kind === 'video' ? MAX_VIDEO_BYTES : MAX_PHOTO_BYTES;
      if (!file.size || file.size > max)
        throw momentError.invalidInput(
          `Each ${rule.kind} must be between 1 byte and ${max} bytes`,
        );
      result.push({
        file,
        ...rule,
        mimeType: file.mimeType,
        size: file.size,
        fingerprint: createHash('sha256')
          .update(file.buffer)
          .digest('hex')
          .slice(0, 24),
      });
    }
    return result;
  }

  private validateLimit(limit: number) {
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_PAGE_SIZE)
      throw momentError.invalidInput(
        `limit must be between 1 and ${MAX_PAGE_SIZE}`,
      );
  }

  private async enqueueCleanup(files: MomentStoredFile[]) {
    for (const file of files) {
      await this.db.query(
        `INSERT INTO moment_media_cleanup (storage_key,resource_type,format) VALUES ($1,$2,$3) ON CONFLICT (storage_key,resource_type) DO NOTHING`,
        [file.key, file.resourceType, file.format],
      );
    }
  }

  private async insertCleanup(manager: MomentsQueryPort, file: CleanupRow) {
    await manager.query(
      `INSERT INTO moment_media_cleanup (storage_key,resource_type,format) VALUES ($1,$2,$3) ON CONFLICT (storage_key,resource_type) DO NOTHING`,
      [file.storage_key, file.resource_type, file.format],
    );
  }

  async retryCleanup() {
    const due = (await this.db.query(
      `SELECT id,storage_key,resource_type,format FROM moment_media_cleanup WHERE next_attempt_at<=now() ORDER BY id LIMIT 50`,
    )) as CleanupRow[];
    for (const item of due) {
      try {
        await this.storage.delete({
          provider: 'cloudinary',
          key: item.storage_key,
          resourceType: item.resource_type,
          format: item.format,
          bytes: 0,
        });
        await this.db.query(`DELETE FROM moment_media_cleanup WHERE id=$1`, [
          item.id,
        ]);
      } catch {
        await this.db.query(
          `UPDATE moment_media_cleanup SET attempts=attempts+1,next_attempt_at=now()+LEAST(interval '1 hour',interval '5 seconds'*power(2,LEAST(attempts,10))),last_error='storage deletion failed' WHERE id=$1`,
          [item.id],
        );
      }
    }
  }
}

interface MomentRow {
  id: string;
  meetup_id: string;
  author_id: string;
  content?: string | null;
  audience: 'members' | 'friends';
  publication_status?: 'published' | 'hidden';
  created_at: Date | string;
  like_count?: number;
  comment_count?: number;
  liked_by_me?: boolean;
}
interface AttachmentRow {
  id: string;
  post_id: string;
  position: number;
  kind: 'photo' | 'video';
  mime_type: string;
  byte_size: number;
  duration_seconds: number | string | null;
  thumbnail_url: string | null;
}
interface CommentRow {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  created_at: Date | string;
  parent_comment_id?: string | null;
  like_count?: number;
  liked_by_me?: boolean;
}
interface CleanupRow {
  id?: string | number;
  storage_key: string;
  resource_type: 'image' | 'video';
  format: string;
}
interface MediaRow extends MomentRow {
  storage_key: string;
  resource_type: 'image' | 'video';
  format: string;
  byte_size: number;
  status: string;
  publication_status: 'published' | 'hidden';
  thumbnail_url: string | null;
}

function encodeCursor(row: MomentRow | CommentRow): string {
  return Buffer.from(
    JSON.stringify({
      createdAt: new Date(row.created_at).toISOString(),
      id: row.id,
    }),
  ).toString('base64url');
}
function decodeCursor(
  value?: string,
): { createdAt: string; id: string } | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(value, 'base64url').toString('utf8'),
    );
    if (typeof parsed !== 'object' || parsed === null) throw new Error();
    const cursor = parsed as { createdAt?: unknown; id?: unknown };
    if (
      typeof cursor.createdAt !== 'string' ||
      Number.isNaN(Date.parse(cursor.createdAt)) ||
      typeof cursor.id !== 'string'
    )
      throw new Error();
    return { createdAt: cursor.createdAt, id: cursor.id };
  } catch {
    throw momentError.invalidInput('Invalid pagination cursor');
  }
}
function commentDto(row: CommentRow) {
  return {
    id: row.id,
    postId: row.post_id,
    authorId: row.author_id,
    content: row.content,
    createdAt: new Date(row.created_at).toISOString(),
    parentCommentId: row.parent_comment_id ?? null,
    likeCount: Number(row.like_count ?? 0),
    likedByMe: Boolean(row.liked_by_me),
  };
}
