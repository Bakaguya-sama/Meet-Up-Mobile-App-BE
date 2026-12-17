import { randomUUID } from 'node:crypto';
import {
  UnauthorizedException,
  type ExecutionContext,
  type INestApplication,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { OutboxEventTypeOrmEntity } from '../src/infrastructure/outbox/persistence/outbox-event.typeorm-entity';
import { configureApp } from '../src/configure-app';
import { AccessTokenGuard } from '../src/presentation/http/guards/access-token.guard';
import { RolesGuard } from '../src/presentation/http/guards/roles.guard';
import { MomentsController } from '../src/bounded-contexts/moments/presentation/http/moments.controller';
import { MomentsService } from '../src/bounded-contexts/moments/application/moments.service';
import { TypeOrmMomentsPersistence } from '../src/bounded-contexts/moments/infrastructure/persistence/typeorm/typeorm-moments-persistence';
import type { MomentMediaStoragePort } from '../src/bounded-contexts/moments/application/ports/moment-media-storage.port';
import type { MomentsQueryPort } from '../src/bounded-contexts/moments/application/ports/moments-persistence.port';
import type { MeetupMembershipReader } from '../src/bounded-contexts/meetups/application/public/meetup-membership-reader';
import type { FriendshipReader } from '../src/bounded-contexts/friends/application/public/friendship-reader';
import type { UserDirectory } from '../src/bounded-contexts/auth/application/public/user-directory';

jest.setTimeout(45_000);

const databaseUrl = process.env.MOMENTS_TEST_DATABASE_URL;
const e2e = databaseUrl ? describe : describe.skip;

e2e('Moments interactions over HTTP and PostgreSQL', () => {
  let app: INestApplication<App>;
  let db: DataSource;
  let persistence: TypeOrmMomentsPersistence;
  const meetupId = randomUUID();
  const [owner, member, ownerFriend, commenterFriend, stranger] = Array.from(
    { length: 5 },
    () => randomUUID(),
  );
  const members = new Set<string>([owner, member]);
  const fixturePosts = new Set<string>();
  const uploads: jest.Mocked<MomentMediaStoragePort> = {
    upload: jest.fn<
      ReturnType<MomentMediaStoragePort['upload']>,
      Parameters<MomentMediaStoragePort['upload']>
    >(async (input) => ({
      provider: 'cloudinary',
      key: input.key,
      resourceType: input.resourceType,
      format: input.resourceType === 'image' ? 'jpg' : 'mp4',
      bytes: input.buffer.length,
      ...(input.resourceType === 'video' && {
        durationSeconds: 5,
        thumbnailUrl: 'https://res.cloudinary.com/test.jpg',
      }),
    })),
    delete: jest
      .fn<
        ReturnType<MomentMediaStoragePort['delete']>,
        Parameters<MomentMediaStoragePort['delete']>
      >()
      .mockResolvedValue(undefined),
    createPrivateDownloadUrl: jest
      .fn<
        ReturnType<MomentMediaStoragePort['createPrivateDownloadUrl']>,
        Parameters<MomentMediaStoragePort['createPrivateDownloadUrl']>
      >()
      .mockResolvedValue('https://res.cloudinary.com/test'),
  };

  beforeAll(async () => {
    db = await new DataSource({
      type: 'postgres',
      url: databaseUrl,
      ssl: databaseUrl?.includes('sslmode=require'),
      entities: [OutboxEventTypeOrmEntity],
    }).initialize();
    persistence = new TypeOrmMomentsPersistence(db);
    for (const id of [owner, member, ownerFriend, commenterFriend, stranger]) {
      await db.query(
        "INSERT INTO user_accounts (id,email,display_name,created_at,updated_at) VALUES ($1,$2,'fixture',now(),now())",
        [id, id + '@test.invalid'],
      );
    }
    await db.query(
      `INSERT INTO meetup_sessions
      (id,organizer_id,title,scheduled_at,invitation_deadline_at,search_radius_m,place_type,recommendation_mode,status,created_at,updated_at)
      VALUES($1,$2,'Interaction fixture',now()+interval '2 hours',now()+interval '1 hour',1000,'cafe','balanced','inviting',now(),now())`,
      [meetupId, owner],
    );
    const friendship = (a: string, b: string) =>
      (a === owner && b === ownerFriend) ||
      (a === ownerFriend && b === owner) ||
      (a === member && b === commenterFriend) ||
      (a === commenterFriend && b === member);
    const fixture = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 30 }])],
      controllers: [MomentsController],
      providers: [
        {
          provide: ConfigService,
          useValue: new ConfigService({
            app: { apiPrefix: 'api/v1', swaggerEnabled: false },
          }),
        },
        {
          provide: MomentsService,
          useValue: new MomentsService(
            persistence,
            { videoEnabled: () => true },
            uploads,
            {
              areAcceptedInMomentMeetup: async (_id: string, users: string[]) =>
                users.every((id) => members.has(id)),
            } as MeetupMembershipReader,
            {
              areAccepted: async (a: string, b: string) => friendship(a, b),
              acceptedFriendIds: async (actor: string) =>
                [owner, member, ownerFriend, commenterFriend].filter((user) =>
                  friendship(actor, user),
                ),
            } as FriendshipReader,
            {
              findActiveByIds: async (ids: string[]) =>
                ids.map((id) => ({
                  id,
                  displayName: 'fixture',
                  avatarUrl: null,
                })),
            } as UserDirectory,
          ),
        },
      ],
    })
      .overrideGuard(AccessTokenGuard)
      .useValue({
        canActivate: (context: ExecutionContext) => {
          const http = context.switchToHttp().getRequest();
          const id = http.headers.authorization?.slice(7);
          if (!id) throw new UnauthorizedException();
          http.user = { id, role: 'user' };
          return true;
        },
      })
      .overrideGuard(RolesGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = fixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    if (db?.isInitialized) {
      try {
        await db.query(
          "DELETE FROM outbox_events WHERE payload->>'postId'=ANY($1::text[])",
          [[...fixturePosts]],
        );
        await db.query('DELETE FROM chat_conversations WHERE meetup_id=$1', [
          meetupId,
        ]);
        await db.query('DELETE FROM meetup_sessions WHERE id=$1', [meetupId]);
        await db.query('DELETE FROM user_accounts WHERE id=ANY($1::uuid[])', [
          [owner, member, ownerFriend, commenterFriend, stranger],
        ]);
      } finally {
        await db.destroy();
      }
    }
  });

  const api = () => request(app.getHttpServer());
  const auth = (id: string) => 'Bearer ' + id;
  const momentPath = (id: string) => '/api/v1/moments/' + id;
  const commentPath = (id: string) => '/api/v1/moments/comments/' + id;
  const album = '/api/v1/meetups/' + meetupId + '/moments';
  const comment = (id: string, actor: string, content = 'Parent') =>
    api()
      .post(momentPath(id) + '/comments')
      .set('Authorization', auth(actor))
      .send({ content });
  const reply = (id: string, actor: string) =>
    api()
      .post(commentPath(id) + '/replies')
      .set('Authorization', auth(actor))
      .send({ content: 'Reply' });
  const list = (id: string, actor: string) =>
    api()
      .get(momentPath(id) + '/comments')
      .set('Authorization', auth(actor));
  const hide = (id: string, status = 'hidden') =>
    api()
      .put(momentPath(id) + '/status')
      .set('Authorization', auth(owner))
      .send({ status });

  async function seedPost(audience: 'friends' | 'members' = 'friends') {
    const id = randomUUID();
    fixturePosts.add(id);
    await db.query(
      `INSERT INTO moment_posts(id,meetup_id,author_id,client_request_id,request_hash,content,audience,status,created_at,updated_at)
      VALUES($1,$2,$3,$4,$5,'Old text',$6,'ready',now(),now())`,
      [id, meetupId, owner, randomUUID(), 'b'.repeat(64), audience],
    );
    return id;
  }

  it('publishes the comment page and mutation requests in OpenAPI', () => {
    const docs = SwaggerModule.createDocument(
      app,
      new DocumentBuilder().build(),
    );
    const paths = docs.paths;
    expect(
      paths['/api/v1/moments/{postId}/comments'].get?.responses['200'],
    ).toMatchObject({
      content: {
        'application/json': {
          schema: {
            required: ['items', 'parentPlaceholders', 'nextCursor'],
            properties: {
              parentPlaceholders: {
                items: {
                  properties: {
                    isDeleted: { enum: [true] },
                    content: { nullable: true },
                  },
                },
              },
            },
          },
        },
      },
    });
    expect(docs.components?.schemas?.ChangeMomentStatusRequest).toMatchObject({
      properties: { status: { enum: ['published', 'hidden'] } },
    });
    expect(
      paths['/api/v1/moments/{postId}/attachments'].post?.requestBody,
    ).toMatchObject({
      content: {
        'multipart/form-data': {
          schema: {
            properties: {
              files: {
                type: 'array',
                items: { type: 'string', format: 'binary' },
              },
            },
          },
        },
      },
    });
  });

  it('checks post visibility against its author and moderation against the comment author', async () => {
    const post = await seedPost();
    const parent = (await comment(post, member).expect(201)).body;
    const denied = [commenterFriend, stranger];
    for (const actor of denied) {
      await reply(parent.id, actor).expect(404);
      await api()
        .patch(commentPath(parent.id))
        .set('Authorization', auth(actor))
        .send({ content: 'edit' })
        .expect(404);
      await api()
        .delete(commentPath(parent.id))
        .set('Authorization', auth(actor))
        .expect(404);
      await api()
        .put(commentPath(parent.id) + '/like')
        .set('Authorization', auth(actor))
        .expect(404);
      await api()
        .delete(commentPath(parent.id) + '/like')
        .set('Authorization', auth(actor))
        .expect(404);
    }
    const child = (await reply(parent.id, ownerFriend).expect(201)).body;
    expect(child).toMatchObject({
      parentCommentId: parent.id,
      authorId: ownerFriend,
      isDeleted: false,
    });
    await reply(child.id, member).expect(400);
    await api()
      .patch(commentPath(child.id))
      .set('Authorization', auth(owner))
      .send({ content: 'edit' })
      .expect(403);
    await api()
      .patch(commentPath(child.id))
      .set('Authorization', auth(ownerFriend))
      .send({ content: 'edited' })
      .expect(200)
      .expect(({ body }) => expect(body.content).toBe('edited'));
    for (let i = 0; i < 2; i++) {
      await api()
        .put(commentPath(parent.id) + '/like')
        .set('Authorization', auth(ownerFriend))
        .expect(200, {
          commentId: parent.id,
          likeCount: 1,
          likedByMe: true,
        });
    }
    await api()
      .delete(commentPath(parent.id) + '/like')
      .set('Authorization', auth(ownerFriend))
      .expect(200, {
        commentId: parent.id,
        likeCount: 0,
        likedByMe: false,
      });
    const deliveries = await db.query(
      "SELECT destination,recipient_ids FROM outbox_events WHERE payload->>'commentId'=$1 ORDER BY destination",
      [child.id],
    );
    expect(deliveries).toEqual([
      { destination: 'push', recipient_ids: [member] },
      { destination: 'realtime', recipient_ids: [member] },
    ]);
    const privatePost = await seedPost('members');
    await comment(privatePost, ownerFriend).expect(404);
    await comment(privatePost, member).expect(201);
  });

  it('keeps living replies and supplies the empty parent across cursors', async () => {
    const post = await seedPost();
    const parent = (await comment(post, member, 'Private old text').expect(201))
      .body;
    const first = (await reply(parent.id, owner).expect(201)).body;
    const second = (await reply(parent.id, ownerFriend).expect(201)).body;
    // Keep every timestamp within the same millisecond while preserving ordering.
    await db.query(
      `UPDATE moment_comments SET created_at=CASE id
      WHEN $1::uuid THEN '2026-12-17 10:00:00.000001+00'::timestamptz
      WHEN $2::uuid THEN '2026-12-17 10:00:00.000002+00'::timestamptz
      ELSE '2026-12-17 10:00:00.000003+00'::timestamptz END WHERE post_id=$3`,
      [parent.id, first.id, post],
    );
    await api()
      .delete(commentPath(parent.id))
      .set('Authorization', auth(member))
      .expect(200, { deleted: true });
    const [saved] = await db.query(
      'SELECT content,deleted_at FROM moment_comments WHERE id=$1',
      [parent.id],
    );
    expect(saved).toMatchObject({ content: '', deleted_at: expect.any(Date) });
    const placeholder = {
      id: parent.id,
      content: null,
      authorId: null,
      parentCommentId: null,
      isDeleted: true,
    };
    let cursor: string | undefined;
    for (const id of [second.id, first.id, parent.id]) {
      const { body } = await list(post, owner)
        .query({ limit: 1, ...(cursor && { cursor }) })
        .expect(200);
      expect(body.items).toHaveLength(1);
      if (id === parent.id) {
        expect(body.items[0]).toMatchObject(placeholder);
        expect(body.parentPlaceholders).toEqual([]);
      } else {
        expect(body.items[0]).toMatchObject({
          id,
          parentCommentId: parent.id,
          isDeleted: false,
        });
        expect(body.parentPlaceholders).toMatchObject([placeholder]);
      }
      cursor = body.nextCursor;
    }
    expect(cursor).toBeNull();
    await reply(parent.id, owner).expect(404);
    await api()
      .patch(commentPath(parent.id))
      .set('Authorization', auth(member))
      .send({ content: 'edit' })
      .expect(404);
    await api()
      .put(commentPath(parent.id) + '/like')
      .set('Authorization', auth(owner))
      .expect(404);
    await api()
      .delete(commentPath(parent.id) + '/like')
      .set('Authorization', auth(owner))
      .expect(404);
    await api()
      .get(momentPath(post))
      .set('Authorization', auth(owner))
      .expect(200)
      .expect(({ body }) => expect(body.commentCount).toBe(2));
    // Owner moderation can delete a reply written by someone else.
    await api()
      .delete(commentPath(second.id))
      .set('Authorization', auth(owner))
      .expect(200);
    await api()
      .patch(commentPath(first.id))
      .set('Authorization', auth(owner))
      .send({ content: 'edited reply' })
      .expect(200);
    await api()
      .put(commentPath(first.id) + '/like')
      .set('Authorization', auth(member))
      .expect(200);
    await api()
      .delete(commentPath(first.id))
      .set('Authorization', auth(owner))
      .expect(200);
    await list(post, owner).expect(200, {
      items: [],
      parentPlaceholders: [],
      nextCursor: null,
    });
  });

  it('allows the author to find a hidden post in the album and publish it again', async () => {
    const post = await seedPost();
    const parent = (await comment(post, member).expect(201)).body;
    await hide(post)
      .expect(200)
      .expect(({ body }) => expect(body.status).toBe('hidden'));
    await api()
      .get(album)
      .set('Authorization', auth(owner))
      .expect(200)
      .expect(({ body }) =>
        expect(body.items).toContainEqual(
          expect.objectContaining({ id: post, status: 'hidden' }),
        ),
      );
    await api()
      .get(album)
      .set('Authorization', auth(member))
      .expect(200)
      .expect(({ body }) =>
        expect(body.items).not.toContainEqual(
          expect.objectContaining({ id: post }),
        ),
      );
    await api()
      .get('/api/v1/moments/feed')
      .set('Authorization', auth(ownerFriend))
      .expect(200)
      .expect(({ body }) =>
        expect(body.items).not.toContainEqual(
          expect.objectContaining({ id: post }),
        ),
      );
    await api()
      .get(momentPath(post))
      .set('Authorization', auth(owner))
      .expect(200);
    await api()
      .get(momentPath(post))
      .set('Authorization', auth(ownerFriend))
      .expect(404);
    await reply(parent.id, owner).expect(404);
    await list(post, owner).expect(404);
    members.delete(owner);
    try {
      await api().get(album).set('Authorization', auth(owner)).expect(403);
      await hide(post, 'published').expect(403);
    } finally {
      members.add(owner);
    }
    await hide(post, 'published').expect(200);
    await api()
      .get(momentPath(post))
      .set('Authorization', auth(ownerFriend))
      .expect(200);
  });

  async function pauseBeforePostLock() {
    let started!: () => void;
    let resume!: () => void;
    const reached = new Promise<void>((resolve) => {
      started = resolve;
    });
    const released = new Promise<void>((resolve) => {
      resume = resolve;
    });
    const transaction = persistence.transaction.bind(persistence);
    const pause = jest
      .spyOn(persistence, 'transaction')
      .mockImplementationOnce(
        <T>(work: (manager: MomentsQueryPort) => Promise<T>) =>
          transaction((manager) =>
            work({
              ...manager,
              lockPublishedPost: async (id) => {
                started();
                await released;
                return manager.lockPublishedPost(id);
              },
            }),
          ),
      );
    return { reached, resume, restore: () => pause.mockRestore() };
  }

  it.each(['reply', 'edit', 'like', 'hide'] as const)(
    'rechecks %s at the locked write',
    async (operation) => {
      const post = await seedPost();
      const parent = (await comment(post, member).expect(201)).body;
      const count = (sql: string) => db.query(sql, [post]);
      const outboxCount =
        "SELECT count(*)::int AS count FROM outbox_events WHERE payload->>'postId'=$1";
      const before = await count(outboxCount);
      const gate = await pauseBeforePostLock();
      const action =
        operation === 'reply'
          ? reply(parent.id, ownerFriend)
          : operation === 'edit'
            ? api()
                .patch(commentPath(parent.id))
                .set('Authorization', auth(member))
                .send({ content: 'late edit' })
            : operation === 'like'
              ? api()
                  .put(commentPath(parent.id) + '/like')
                  .set('Authorization', auth(owner))
              : comment(post, ownerFriend, 'late comment');
      const pending = action.then((response) => response);
      try {
        await Promise.race([
          gate.reached,
          pending.then(() => {
            throw Error('Request did not reach the write lock');
          }),
        ]);
        if (operation === 'hide') await hide(post).expect(200);
        else
          await api()
            .delete(commentPath(parent.id))
            .set('Authorization', auth(member))
            .expect(200);
      } finally {
        gate.resume();
        gate.restore();
      }
      expect((await pending).status).toBe(404);
      expect(await count(outboxCount)).toEqual(before);
      expect(
        await count('SELECT content FROM moment_comments WHERE post_id=$1'),
      ).toEqual([{ content: operation === 'hide' ? 'Parent' : '' }]);
      expect(
        await db.query(
          'SELECT count(*)::int AS count FROM moment_comment_reactions WHERE comment_id=$1',
          [parent.id],
        ),
      ).toEqual([{ count: 0 }]);
    },
  );

  it('retains post editing and queues storage cleanup for added photos and videos', async () => {
    const post = await seedPost();
    await api()
      .patch(momentPath(post))
      .set('Authorization', auth(member))
      .send({ content: 'forbidden' })
      .expect(403);
    await api()
      .patch(momentPath(post))
      .set('Authorization', auth(owner))
      .send({ content: 'edited post' })
      .expect(200);
    const jpeg = Buffer.from(
      'ffd8ffe000104a46494600010100000100010000ffd9',
      'hex',
    );
    const mp4 = Buffer.from(
      '000000186674797069736f6d0000020069736f6d69736f32',
      'hex',
    );
    const added = await api()
      .post(momentPath(post) + '/attachments')
      .set('Authorization', auth(owner))
      .attach('files', jpeg, {
        filename: 'photo.jpg',
        contentType: 'image/jpeg',
      })
      .attach('files', mp4, { filename: 'clip.mp4', contentType: 'video/mp4' })
      .expect(201);
    expect(
      added.body.attachments.map((file: { kind: string }) => file.kind),
    ).toEqual(['photo', 'video']);
    const [photo, video] = added.body.attachments;
    const { key: storageKey } = await uploads.upload.mock.results[0].value;
    try {
      uploads.delete.mockRejectedValueOnce(new Error('Storage unavailable'));
      await api()
        .delete(momentPath(post) + '/attachments/' + photo.id)
        .set('Authorization', auth(owner))
        .expect(200)
        .expect(({ body }) =>
          expect(body.attachments).toMatchObject([{ id: video.id }]),
        );
      expect(
        await db.query(
          'SELECT attempts FROM moment_media_cleanup WHERE storage_key=$1',
          [storageKey],
        ),
      ).toEqual([{ attempts: 1 }]);
      await api()
        .patch(momentPath(post))
        .set('Authorization', auth(owner))
        .send({ content: '' })
        .expect(200);
      await api()
        .delete(momentPath(post) + '/attachments/' + video.id)
        .set('Authorization', auth(owner))
        .expect(400);
      await api()
        .patch(momentPath(post))
        .set('Authorization', auth(owner))
        .send({ content: 'kept' })
        .expect(200);
      await api()
        .delete(momentPath(post) + '/attachments/' + video.id)
        .set('Authorization', auth(owner))
        .expect(200);
    } finally {
      await db.query('DELETE FROM moment_media_cleanup WHERE storage_key=$1', [
        await storageKey,
      ]);
    }
  });
});
