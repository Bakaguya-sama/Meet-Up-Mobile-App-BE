import { SendFriendRequestUseCase } from './send-friend-request.use-case';
import type { FriendshipStorePort } from '../ports/persistence/friendship-store.port';
import type { FriendUserDirectoryPort } from '../ports/user-directory.port';
import { FriendshipError } from '../../domain/errors/friendship.error';
import { Friendship } from '../../domain/aggregates/friendship.aggregate';

describe('SendFriendRequestUseCase', () => {
  const alice = 'aaaaaaaa-0000-4000-8000-000000000001';
  const bob = 'bbbbbbbb-0000-4000-8000-000000000002';
  let store: jest.Mocked<FriendshipStorePort>;
  let users: jest.Mocked<FriendUserDirectoryPort>;
  let useCase: SendFriendRequestUseCase;

  beforeEach(() => {
    store = {
      insert: jest.fn(),
      updateLocked: jest.fn(),
      findForUsers: jest.fn(),
      findExcludedDiscoverUserIds: jest.fn(),
      list: jest.fn(),
    };
    store.findForUsers.mockResolvedValue([]);
    users = {
      search: jest.fn(),
      listDiscoverable: jest.fn(),
      findActiveByIds: jest
        .fn()
        .mockResolvedValue(
          [alice, bob].map((id) => ({ id, displayName: id, avatarUrl: null })),
        ),
      findActiveByPublicHandle: jest.fn(),
    };
    useCase = new SendFriendRequestUseCase(store, users);
  });

  it('creates a pending request for two active accounts', async () => {
    const result = await useCase.execute({ actorId: alice, recipientId: bob });
    expect(result).toMatchObject({
      status: 'pending',
      requestedById: alice,
      userAId: alice,
      userBId: bob,
      respondedAt: null,
    });
    expect(store.insert.mock.calls).toHaveLength(1);
  });

  it('does not persist an invitation to a missing, locked or deleted account', async () => {
    users.findActiveByIds.mockResolvedValue([
      { id: alice, displayName: 'Alice', avatarUrl: null },
    ]);
    await expect(
      useCase.execute({ actorId: alice, recipientId: bob }),
    ).rejects.toMatchObject({ code: 'FRIEND_USER_NOT_FOUND' });
    expect(store.insert.mock.calls).toHaveLength(0);
  });

  it('rejects self requests before querying other contexts', async () => {
    await expect(
      useCase.execute({ actorId: alice, recipientId: alice.toUpperCase() }),
    ).rejects.toMatchObject({ code: 'SELF_FRIENDSHIP' });
    expect(users.findActiveByIds.mock.calls).toHaveLength(0);
    expect(store.insert.mock.calls).toHaveLength(0);
  });

  it('preserves a duplicate conflict from the atomic store operation', async () => {
    store.insert.mockRejectedValue(
      new FriendshipError('FRIENDSHIP_ALREADY_EXISTS', 'Already exists'),
    );
    await expect(
      useCase.execute({ actorId: bob, recipientId: alice }),
    ).rejects.toMatchObject({ code: 'FRIENDSHIP_ALREADY_EXISTS' });
  });

  it('returns the same-direction pending row when a concurrent insert wins', async () => {
    const raced = {
      id: 'cccccccc-0000-4000-8000-000000000003',
      userAId: alice,
      userBId: bob,
      requestedById: alice,
      status: 'pending' as const,
      requestedAt: new Date(),
      respondedAt: null,
      updatedAt: new Date(),
    };
    store.insert.mockRejectedValue(
      new FriendshipError('FRIENDSHIP_ALREADY_EXISTS', 'Already exists'),
    );
    store.findForUsers.mockResolvedValueOnce([]).mockResolvedValueOnce([raced]);

    await expect(
      useCase.execute({ actorId: alice, recipientId: bob }),
    ).resolves.toEqual(raced);
  });

  it('reuses a rejected pair when the person who rejected starts a new request', async () => {
    const old = {
      id: 'cccccccc-0000-4000-8000-000000000003',
      userAId: alice,
      userBId: bob,
      requestedById: alice,
      status: 'rejected' as const,
      requestedAt: new Date('2026-01-01T00:00:00.000Z'),
      respondedAt: new Date('2026-01-02T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    };
    store.findForUsers.mockResolvedValue([old]);
    store.updateLocked.mockImplementation((_id, change) => {
      const friendship = Friendship.restore(old);
      change(friendship);
      return Promise.resolve(friendship.snapshot());
    });

    const result = await useCase.execute({ actorId: bob, recipientId: alice });

    expect(result).toMatchObject({
      id: old.id,
      requestedById: bob,
      status: 'pending',
      respondedAt: null,
    });
    expect(store.insert.mock.calls).toHaveLength(0);
    expect(store.updateLocked.mock.calls).toEqual([
      [old.id, expect.any(Function)],
    ]);
  });

  it('does not let the rejected requester immediately resend', async () => {
    const old = {
      id: 'cccccccc-0000-4000-8000-000000000003',
      userAId: alice,
      userBId: bob,
      requestedById: alice,
      status: 'rejected' as const,
      requestedAt: new Date('2026-01-01T00:00:00.000Z'),
      respondedAt: new Date('2026-01-02T00:00:00.000Z'),
      updatedAt: new Date('2026-01-02T00:00:00.000Z'),
    };
    store.findForUsers.mockResolvedValue([old]);
    store.updateLocked.mockImplementation((_id, change) => {
      const friendship = Friendship.restore(old);
      change(friendship);
      return Promise.resolve(friendship.snapshot());
    });

    await expect(
      useCase.execute({ actorId: alice, recipientId: bob }),
    ).rejects.toMatchObject({ code: 'FRIENDSHIP_RETRY_NOT_ALLOWED' });
  });
});
