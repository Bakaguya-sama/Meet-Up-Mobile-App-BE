import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  Inject,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { FriendshipReader } from '../../friends/application/public/friendship-reader';
import { UserDirectory } from '../../auth/application/public/user-directory';
import { MeetupMembershipReader } from '../../meetups/application/public/meetup-membership-reader';
import {
  FILE_STORAGE,
  type FileResourceType,
  type FileStoragePort,
  type StoredFile,
} from '../../../infrastructure/files/file-storage.port';
import {
  MOMENTS_PERSISTENCE,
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

@Injectable()
export class MomentsService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(MomentsService.name);
  private cleanupTimer?: NodeJS.Timeout;

  constructor(
    @Inject(MOMENTS_PERSISTENCE) private readonly db: MomentsPersistencePort,
    private readonly config: ConfigService,
    @Inject(FILE_STORAGE) private readonly storage: FileStoragePort,
    private readonly memberships: MeetupMembershipReader,
    private readonly friendships: FriendshipReader,
    private readonly users: UserDirectory,
  ) {}

  onApplicationBootstrap(): void {
    this.cleanupTimer = setInterval(() => {
      void this.retryCleanup().catch(() =>
        this.logger.warn('Moment media cleanup retry failed'),
      );
    }, 30_000);
    this.cleanupTimer.unref();
    void this.retryCleanup().catch(() =>
      this.logger.warn('Moment media cleanup retry failed'),
    );
  }

  onApplicationShutdown(): void {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  capabilities() {
    return {
      maxAttachments: MAX_FILES,
      maxPhotoBytes: MAX_PHOTO_BYTES,
      maxVideoBytes: MAX_VIDEO_BYTES,
      maxTotalBytes: MAX_TOTAL_BYTES,
      maxVideoDurationSeconds: MAX_VIDEO_SECONDS,
      // Keep the capability endpoint and create path fail-closed when a
      // deployment has not loaded the feature flag.
      videoEnabled: this.config.get<boolean>('moments.videoEnabled') ?? false,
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
      throw new BadRequestException('A moment needs text or at least one file');
    if (content && content.length > MOMENT_LIMITS.textLength)
      throw new BadRequestException(
        'Moment text cannot exceed 2000 characters',
      );
    if (!['members', 'friends'].includes(audience))
      throw new BadRequestException('Invalid moment audience');
    if (
      !(await this.memberships.areAcceptedInMomentMeetup(meetupId, [actorId]))
    )
      throw new ForbiddenException('Only current accepted members can post');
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
        throw new ConflictException(
          'clientRequestId was already used for different content',
        );
      if (existing[0].status !== 'ready')
        throw new ConflictException(
          'The original moment request did not complete',
        );
      return this.getPost(actorId, existing[0].id);
    }
    // Rollback disables new video posts, but must not break an idempotent
    // replay of a post that was already committed while video was enabled.
    if (
      !this.config.get<boolean>('moments.videoEnabled') &&
      validated.some((file) => file.kind === 'video')
    )
      throw new BadRequestException(
        'Video moments are temporarily unavailable',
      );

    const uploaded: Array<{
      file: StoredFile;
      item: (typeof validated)[number];
    }> = [];
    // Each retry gets its own object keys so a delayed cleanup from a failed
    // attempt can never delete the successful retry's assets.
    const uploadAttemptId = randomUUID();
    let postId = randomUUID();
    try {
      for (const [position, item] of validated.entries()) {
        let file: StoredFile;
        try {
          file = await this.storage.upload({
            buffer: item.file.buffer,
            fileName: item.file.originalName,
            resourceType: item.resourceType,
            key: `moments/${actorId}/${clientRequestId}/${uploadAttemptId}/${position}-${item.fingerprint}`,
          });
        } catch (error) {
          if (error instanceof ServiceUnavailableException) throw error;
          throw new ServiceUnavailableException('Moment media upload failed');
        }
        if (
          item.kind === 'video' &&
          (!file.durationSeconds || file.durationSeconds > MAX_VIDEO_SECONDS)
        ) {
          uploaded.push({ file, item });
          throw new BadRequestException(
            `Videos must be ${MAX_VIDEO_SECONDS} seconds or shorter`,
          );
        }
        if (item.kind === 'video' && !file.thumbnailUrl) {
          uploaded.push({ file, item });
          throw new ServiceUnavailableException(
            'Video thumbnail processing failed',
          );
        }
        uploaded.push({ file, item });
      }
      if (
        !(await this.memberships.areAcceptedInMomentMeetup(meetupId, [actorId]))
      )
        throw new ForbiddenException(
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
      throw new ForbiddenException('Moment album is not available');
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
      `SELECT p.id,p.meetup_id,p.author_id,p.content,p.audience,p.created_at,
              (SELECT count(*)::int FROM moment_reactions r WHERE r.post_id=p.id) AS like_count,
              (SELECT count(*)::int FROM moment_comments c WHERE c.post_id=p.id AND c.deleted_at IS NULL) AS comment_count,
              EXISTS(SELECT 1 FROM moment_reactions r WHERE r.post_id=p.id AND r.user_id=$2) AS liked_by_me
         FROM moment_posts p WHERE p.id=$1 AND p.status='ready'`,
      [postId.toLowerCase(), actorId.toLowerCase()],
    )) as MomentRow[];
    if (!rows[0] || !(await this.canRead(actorId, rows[0])))
      throw new NotFoundException('Moment not found');
    return this.attachmentsFor([rows[0]]).then(([item]) => item);
  }

  async delete(actorId: string, postId: string): Promise<void> {
    const actor = actorId.toLowerCase();
    const post = (await this.db.query(
      `SELECT id,author_id,status FROM moment_posts WHERE id=$1`,
      [postId.toLowerCase()],
    )) as { id: string; author_id: string; status: string }[];
    if (!post[0]) throw new NotFoundException('Moment not found');
    if (post[0].author_id !== actor)
      throw new ForbiddenException('Only the author can delete this moment');
    if (post[0].status === 'deleted') return;
    await this.db.transaction(async (manager) => {
      const files = (await manager.query(
        `SELECT storage_key,resource_type,format FROM moment_attachments WHERE post_id=$1`,
        [post[0].id],
      )) as CleanupRow[];
      for (const file of files) await this.insertCleanup(manager, file);
      await manager.query(
        `UPDATE moment_posts SET status='deleted',deleted_at=now(),updated_at=now() WHERE id=$1`,
        [post[0].id],
      );
    });
    await this.retryCleanup();
  }

  async setAudience(actorId: string, postId: string, audience: MomentAudience) {
    const actor = actorId.toLowerCase();
    if (!['members', 'friends'].includes(audience))
      throw new BadRequestException('Invalid moment audience');
    const post = (await this.db.query(
      `SELECT id,meetup_id,author_id FROM moment_posts WHERE id=$1 AND status='ready'`,
      [postId.toLowerCase()],
    )) as { id: string; meetup_id: string; author_id: string }[];
    if (!post[0]) throw new NotFoundException('Moment not found');
    if (post[0].author_id !== actor)
      throw new ForbiddenException(
        'Only the author can change this moment audience',
      );
    if (
      !(await this.memberships.areAcceptedInMomentMeetup(post[0].meetup_id, [
        actor,
      ]))
    )
      throw new ForbiddenException('Current meetup membership is required');
    await this.db.query(
      `UPDATE moment_posts SET audience=$2,updated_at=now() WHERE id=$1 AND status='ready'`,
      [post[0].id, audience],
    );
    return this.getPost(actor, post[0].id);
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
      `SELECT id,post_id,author_id,content,created_at FROM moment_comments
       WHERE post_id=$1 AND deleted_at IS NULL
         AND ($2::timestamptz IS NULL OR (created_at,id)<($2::timestamptz,$3::uuid))
       ORDER BY created_at DESC,id DESC LIMIT $4`,
      [post.id, decoded?.createdAt ?? null, decoded?.id ?? null, limit + 1],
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
    const text = content.trim();
    if (!text || text.length > MOMENT_LIMITS.commentLength)
      throw new BadRequestException(
        `Comment must be 1 to ${MOMENT_LIMITS.commentLength} characters`,
      );
    const id = randomUUID();
    const rows = (await this.db.query(
      `INSERT INTO moment_comments (id,post_id,author_id,content,created_at) VALUES ($1,$2,$3,$4,now()) RETURNING id,post_id,author_id,content,created_at`,
      [id, post.id, actorId.toLowerCase(), text],
    )) as CommentRow[];
    const [author] = await this.users.findActiveByIds([actorId.toLowerCase()]);
    return { ...commentDto(rows[0]), author: author ?? null };
  }

  async deleteComment(actorId: string, commentId: string): Promise<void> {
    const actor = actorId.toLowerCase();
    const rows = (await this.db.query(
      `SELECT c.id,c.author_id,p.author_id AS post_author,p.meetup_id,p.audience FROM moment_comments c JOIN moment_posts p ON p.id=c.post_id WHERE c.id=$1 AND c.deleted_at IS NULL AND p.status='ready'`,
      [commentId.toLowerCase()],
    )) as {
      id: string;
      author_id: string;
      post_author: string;
      meetup_id: string;
      audience: 'members' | 'friends';
    }[];
    if (!rows[0]) throw new NotFoundException('Comment not found');
    if (!(await this.canRead(actor, rows[0])))
      throw new NotFoundException('Comment not found');
    if (rows[0].author_id !== actor && rows[0].post_author !== actor)
      throw new ForbiddenException(
        'Only the comment or post author can delete this comment',
      );
    await this.db.query(
      `UPDATE moment_comments SET deleted_at=now() WHERE id=$1`,
      [rows[0].id],
    );
  }

  async mediaUrl(actorId: string, attachmentId: string) {
    const rows = (await this.db.query(
      `SELECT a.storage_key,a.resource_type,a.format,a.byte_size,p.id AS post_id,p.meetup_id,p.author_id,p.audience,p.status
       FROM moment_attachments a JOIN moment_posts p ON p.id=a.post_id WHERE a.id=$1`,
      [attachmentId.toLowerCase()],
    )) as MediaRow[];
    const row = rows[0];
    if (!row || row.status !== 'ready' || !(await this.canRead(actorId, row)))
      throw new NotFoundException('Media not found');
    const resourceType = row.resource_type as FileResourceType;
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
      `SELECT a.thumbnail_url,p.meetup_id,p.author_id,p.audience,p.status
       FROM moment_attachments a JOIN moment_posts p ON p.id=a.post_id WHERE a.id=$1`,
      [attachmentId.toLowerCase()],
    )) as Array<
      Pick<
        MediaRow,
        'thumbnail_url' | 'meetup_id' | 'author_id' | 'audience' | 'status'
      >
    >;
    const item = rows[0];
    if (
      !item ||
      item.status !== 'ready' ||
      !item.thumbnail_url ||
      !(await this.canRead(actorId, item))
    )
      throw new NotFoundException('Moment thumbnail not found');
    const thumbnailUrl = new URL(item.thumbnail_url);
    if (
      thumbnailUrl.protocol !== 'https:' ||
      !['res.cloudinary.com'].includes(thumbnailUrl.hostname)
    )
      throw new ServiceUnavailableException(
        'Moment thumbnail provider is invalid',
      );
    let response: Response;
    try {
      response = await fetch(thumbnailUrl, {
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new ServiceUnavailableException('Moment thumbnail is unavailable');
    }
    if (!response.ok)
      throw new ServiceUnavailableException('Moment thumbnail is unavailable');
    if (
      !response.headers
        .get('content-type')
        ?.toLowerCase()
        .startsWith('image/jpeg')
    )
      throw new ServiceUnavailableException(
        'Moment thumbnail format is invalid',
      );
    const maxThumbnailBytes = 2 * 1024 * 1024;
    const declaredSize = Number(response.headers.get('content-length') ?? 0);
    if (declaredSize > maxThumbnailBytes)
      throw new ServiceUnavailableException(
        'Moment thumbnail exceeded its size limit',
      );
    if (!response.body)
      throw new ServiceUnavailableException('Moment thumbnail is unavailable');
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
          throw new ServiceUnavailableException(
            'Moment thumbnail exceeded its size limit',
          );
        }
        chunks.push(value);
      }
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new ServiceUnavailableException('Moment thumbnail is unavailable');
    } finally {
      reader.releaseLock();
    }
    const bytes = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
    const actualType = await fileTypeFromBuffer(bytes);
    if (!actualType || actualType.mime !== 'image/jpeg')
      throw new ServiceUnavailableException(
        'Moment thumbnail format is invalid',
      );
    return bytes;
  }

  private async readablePost(actorId: string, postId: string) {
    const rows = (await this.db.query(
      `SELECT id,meetup_id,author_id,audience FROM moment_posts WHERE id=$1 AND status='ready'`,
      [postId.toLowerCase()],
    )) as MomentRow[];
    if (!rows[0] || !(await this.canRead(actorId, rows[0])))
      throw new NotFoundException('Moment not found');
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
      `SELECT p.id,p.meetup_id,p.author_id,p.content,p.audience,p.created_at,
              (SELECT count(*)::int FROM moment_reactions r WHERE r.post_id=p.id) AS like_count,
              (SELECT count(*)::int FROM moment_comments c WHERE c.post_id=p.id AND c.deleted_at IS NULL) AS comment_count,
              EXISTS(SELECT 1 FROM moment_reactions r WHERE r.post_id=p.id AND r.user_id=$${actorArg}) AS liked_by_me
         FROM moment_posts p WHERE p.status='ready' AND ${where}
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
      throw new BadRequestException(`At most ${MAX_FILES} files are allowed`);
    if (files.reduce((sum, file) => sum + file.size, 0) > MAX_TOTAL_BYTES)
      throw new BadRequestException(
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
        throw new BadRequestException(
          'File type, extension, or size is invalid',
        );
      const detected = await fileTypeFromBuffer(file.buffer);
      if (!detected || detected.mime !== rule.mime)
        throw new BadRequestException(
          'File signature does not match its declared type',
        );
      const max = rule.kind === 'video' ? MAX_VIDEO_BYTES : MAX_PHOTO_BYTES;
      if (!file.size || file.size > max)
        throw new BadRequestException(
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
      throw new BadRequestException(
        `limit must be between 1 and ${MAX_PAGE_SIZE}`,
      );
  }

  private async enqueueCleanup(files: StoredFile[]) {
    for (const file of files) {
      try {
        await this.db.query(
          `INSERT INTO moment_media_cleanup (storage_key,resource_type,format) VALUES ($1,$2,$3) ON CONFLICT (storage_key,resource_type) DO NOTHING`,
          [file.key, file.resourceType, file.format],
        );
      } catch {
        this.logger.error('Could not persist a moment media cleanup record');
      }
    }
  }

  private async insertCleanup(manager: MomentsQueryPort, file: CleanupRow) {
    await manager.query(
      `INSERT INTO moment_media_cleanup (storage_key,resource_type,format) VALUES ($1,$2,$3) ON CONFLICT (storage_key,resource_type) DO NOTHING`,
      [file.storage_key, file.resource_type, file.format],
    );
  }

  private async retryCleanup() {
    const due = (await this.db.query(
      `SELECT id,storage_key,resource_type,format FROM moment_media_cleanup WHERE next_attempt_at<=now() ORDER BY id LIMIT 50`,
    )) as CleanupRow[];
    for (const item of due) {
      try {
        await this.storage.delete({
          provider: 'cloudinary',
          key: item.storage_key,
          resourceType: item.resource_type as FileResourceType,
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
  thumbnail_url: string | null;
}

function encodeCursor(row: MomentRow | CommentRow): string {
  return Buffer.from(
    JSON.stringify({
      createdAt: new Date(row.created_at!).toISOString(),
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
    throw new BadRequestException('Invalid pagination cursor');
  }
}
function commentDto(row: CommentRow) {
  return {
    id: row.id,
    postId: row.post_id,
    authorId: row.author_id,
    content: row.content,
    createdAt: new Date(row.created_at).toISOString(),
  };
}
