import { createHash } from 'node:crypto';
import { MomentError } from '../domain/errors/moment.error';
import type { FriendshipReader } from '../../friends/application/public/friendship-reader';
import type { UserDirectory } from '../../auth/application/public/user-directory';
import type { MeetupMembershipReader } from '../../meetups/application/public/meetup-membership-reader';
import type { MomentMediaStoragePort } from './ports/moment-media-storage.port';
import type {
  MomentsPersistencePort,
  MomentsQueryPort,
} from './ports/moments-persistence.port';
import { MomentsService } from './moments.service';

const commentReads = {
  findPublishedCommentPost: jest.fn(),
  listCommentRows: jest.fn(),
};

const commentWrites = {
  lockPublishedPost: jest.fn(),
  lockActiveComment: jest.fn(),
  insertComment: jest.fn(),
  updateComment: jest.fn(),
  deleteComment: jest.fn(),
  setCommentLike: jest.fn(),
  commentReactions: jest.fn(),
};

describe('MomentsService create idempotency', () => {
  it('replays an already-created video post after video is rolled back', async () => {
    const postId = '11111111-1111-4111-8111-111111111111';
    const authorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const meetupId = '22222222-2222-4222-8222-222222222222';
    const clientRequestId = '44444444-4444-4444-8444-444444444444';
    const content = 'Road trip';
    const file = {
      buffer: Buffer.from('video'),
      originalName: 'clip.mp4',
      mimeType: 'video/mp4',
      size: 5,
    };
    const hash = createHash('sha256')
      .update(
        JSON.stringify({
          meetupId,
          content,
          audience: 'members',
          files: [['video/mp4', 5, 'abc123']],
        }),
      )
      .digest('hex');
    const transaction = jest.fn();
    const db: MomentsPersistencePort = {
      ...commentReads,
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT id,request_hash,status FROM moment_posts'))
          return [{ id: postId, request_hash: hash, status: 'ready' }];
        if (sql.includes('SELECT p.id,p.meetup_id,p.author_id'))
          return [
            {
              id: postId,
              meetup_id: meetupId,
              author_id: authorId,
              content,
              audience: 'members',
              created_at: new Date('2026-12-01T10:00:00.000Z'),
              like_count: 0,
              comment_count: 0,
              liked_by_me: false,
            },
          ];
        if (sql.includes('SELECT id,post_id,position,kind,mime_type'))
          return [];
        throw new Error(`Unexpected query: ${sql}`);
      }),
      transaction,
    };
    const memberships = {
      areAcceptedInMomentMeetup: jest.fn().mockResolvedValue(true),
    } as unknown as MeetupMembershipReader;
    const users = {
      findActiveByIds: jest
        .fn()
        .mockResolvedValue([
          { id: authorId, displayName: 'Author', avatarUrl: null },
        ]),
    } as unknown as UserDirectory;
    const upload = jest.fn();
    const storage = { upload } as unknown as MomentMediaStoragePort;
    const service = new MomentsService(
      db,
      { videoEnabled: jest.fn().mockReturnValue(false) },
      storage,
      memberships,
      {} as FriendshipReader,
      users,
    );
    jest.spyOn(service as any, 'validateFiles').mockResolvedValue([
      {
        file,
        kind: 'video',
        resourceType: 'video',
        mimeType: 'video/mp4',
        size: 5,
        fingerprint: 'abc123',
      },
    ]);

    const result = await service.create({
      actorId: authorId,
      meetupId,
      clientRequestId,
      content,
      files: [file],
    });

    expect(result.id).toBe(postId);
    expect(upload).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it('does not replay a request from a different meetup', async () => {
    const postId = '11111111-1111-4111-8111-111111111111';
    const authorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const firstMeetupId = '22222222-2222-4222-8222-222222222222';
    const secondMeetupId = '33333333-3333-4333-8333-333333333333';
    const clientRequestId = '44444444-4444-4444-8444-444444444444';
    let storedHash: string | undefined;
    const manager: MomentsQueryPort = {
      ...commentWrites,
      query: jest.fn((sql: string, parameters?: unknown[]) => {
        if (sql.includes('INSERT INTO moment_posts'))
          storedHash = parameters?.[4] as string;
        return Promise.resolve([]);
      }),
      addOutbox: jest.fn().mockResolvedValue(undefined),
    };
    const transaction = jest.fn();
    const db: MomentsPersistencePort = {
      ...commentReads,
      query: jest.fn(async (sql: string) => {
        if (sql.includes('SELECT id,request_hash,status FROM moment_posts')) {
          return storedHash
            ? [{ id: postId, request_hash: storedHash, status: 'ready' }]
            : [];
        }
        if (sql.includes('SELECT p.id,p.meetup_id,p.author_id')) {
          return [
            {
              id: postId,
              meetup_id: firstMeetupId,
              author_id: authorId,
              content: 'Coffee after work',
              audience: 'members',
              created_at: new Date('2026-12-01T10:00:00.000Z'),
              like_count: 0,
              comment_count: 0,
              liked_by_me: false,
            },
          ];
        }
        if (sql.includes('SELECT id,post_id,position,kind,mime_type'))
          return [];
        throw new Error(`Unexpected query: ${sql}`);
      }),
      transaction: (work) => {
        transaction();
        return work(manager);
      },
    };
    const memberships = {
      areAcceptedInMomentMeetup: jest.fn().mockResolvedValue(true),
    } as unknown as MeetupMembershipReader;
    const users = {
      findActiveByIds: jest
        .fn()
        .mockResolvedValue([
          { id: authorId, displayName: 'Author', avatarUrl: null },
        ]),
    } as unknown as UserDirectory;
    const service = new MomentsService(
      db,
      { videoEnabled: jest.fn().mockReturnValue(false) },
      {} as MomentMediaStoragePort,
      memberships,
      {} as FriendshipReader,
      users,
    );

    await service.create({
      actorId: authorId,
      meetupId: firstMeetupId,
      clientRequestId,
      content: 'Coffee after work',
      files: [],
    });

    await expect(
      service.create({
        actorId: authorId,
        meetupId: secondMeetupId,
        clientRequestId,
        content: 'Coffee after work',
        files: [],
      }),
    ).rejects.toMatchObject({
      code: 'MOMENT_CONFLICT',
    } satisfies Partial<MomentError>);
    expect(transaction).toHaveBeenCalledTimes(1);
  });
});

describe('MomentsService deletion serialization', () => {
  it('locks the post before selecting attachments for cleanup', async () => {
    const postId = '11111111-1111-4111-8111-111111111111';
    const authorId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const statements: string[] = [];
    const manager: MomentsQueryPort = {
      ...commentWrites,
      query: jest.fn((sql: string) => {
        statements.push(sql);
        if (sql.includes('SELECT author_id,status FROM moment_posts'))
          return Promise.resolve([{ author_id: authorId, status: 'ready' }]);
        if (sql.includes('SELECT storage_key,resource_type,format'))
          return Promise.resolve([
            {
              storage_key: 'moments/post/attachment',
              resource_type: 'image',
              format: 'jpg',
            },
          ]);
        return Promise.resolve([]);
      }),
      addOutbox: jest.fn().mockResolvedValue(undefined),
    };
    const db: MomentsPersistencePort = {
      ...commentReads,
      query: jest.fn((sql: string) => {
        if (sql.includes('SELECT id,author_id,status FROM moment_posts'))
          return Promise.resolve([
            { id: postId, author_id: authorId, status: 'ready' },
          ]);
        return Promise.resolve([]);
      }),
      transaction: async <T>(work: (query: MomentsQueryPort) => Promise<T>) =>
        work(manager),
    };
    const service = new MomentsService(
      db,
      { videoEnabled: () => false },
      {
        delete: jest.fn().mockResolvedValue(undefined),
      } as unknown as MomentMediaStoragePort,
      {} as MeetupMembershipReader,
      {} as FriendshipReader,
      {} as UserDirectory,
    );

    await service.delete(authorId, postId);

    const lockIndex = statements.findIndex((sql) =>
      sql.includes('SELECT author_id,status FROM moment_posts'),
    );
    const attachmentIndex = statements.findIndex((sql) =>
      sql.includes('SELECT storage_key,resource_type,format'),
    );
    expect(lockIndex).toBeGreaterThanOrEqual(0);
    expect(attachmentIndex).toBeGreaterThan(lockIndex);
  });
});
