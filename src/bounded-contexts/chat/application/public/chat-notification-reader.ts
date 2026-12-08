import type { FriendshipReader } from '../../../friends/application/public/friendship-reader';
import type { DirectChatStore } from '../ports/direct-chat-store.port';

export class ChatNotificationReader {
  constructor(
    private readonly direct: DirectChatStore,
    private readonly friendships: FriendshipReader,
  ) {}

  async canNotifyDirect(input: {
    senderUserId: string;
    recipientUserId: string;
    conversationId: string;
  }): Promise<boolean> {
    return (
      (await this.friendships.areAccepted(
        input.senderUserId,
        input.recipientUserId,
      )) &&
      this.direct.hasConversation(
        input.recipientUserId,
        input.senderUserId,
        input.conversationId,
      )
    );
  }
}
