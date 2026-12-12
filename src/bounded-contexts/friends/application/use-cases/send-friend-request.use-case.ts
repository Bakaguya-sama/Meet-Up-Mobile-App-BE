import { randomUUID } from 'node:crypto';
import { Friendship } from '../../domain/aggregates/friendship.aggregate';
import { FriendshipError } from '../../domain/errors/friendship.error';
import type { FriendshipStorePort } from '../ports/persistence/friendship-store.port';
import type { FriendUserDirectoryPort } from '../ports/user-directory.port';
import type { FriendshipDto } from '../dto/friends-response.dto';

export class SendFriendRequestUseCase {
  constructor(
    private readonly store: FriendshipStorePort,
    private readonly users: FriendUserDirectoryPort,
  ) {}

  async execute(input: {
    actorId: string;
    recipientId: string;
  }): Promise<FriendshipDto> {
    const friendship = Friendship.request(
      randomUUID(),
      input.actorId,
      input.recipientId,
      new Date(),
    );
    const state = friendship.snapshot();
    const users = await this.users.findActiveByIds([
      state.userAId,
      state.userBId,
    ]);
    if (users.length !== 2) {
      throw new FriendshipError(
        'FRIEND_USER_NOT_FOUND',
        'An active user account could not be found',
      );
    }
    const existing = await this.store.findForUsers(state.userAId, [
      state.userBId,
    ]);
    if (!existing.length) {
      try {
        await this.store.insert(friendship);
      } catch (error) {
        // A concurrent retry can win the unique-pair insert between our read
        // and write. Treat it as idempotent only when it created the same
        // pending direction; crossed requests must still be resolved by users.
        if (
          !(error instanceof FriendshipError) ||
          error.code !== 'FRIENDSHIP_ALREADY_EXISTS'
        ) {
          throw error;
        }
        const raced = await this.store.findForUsers(state.userAId, [
          state.userBId,
        ]);
        const samePendingRequest = raced.find(
          (candidate) =>
            candidate.status === 'pending' &&
            candidate.requestedById === state.requestedById,
        );
        if (samePendingRequest) return samePendingRequest;
        throw error;
      }
      return friendship.snapshot();
    }

    const current = existing[0];
    if (
      current.status === 'pending' &&
      current.requestedById === state.requestedById
    )
      return current;

    return this.store.updateLocked(current.id, (locked) => {
      locked.requestAgain(state.requestedById, new Date());
    });
  }
}
