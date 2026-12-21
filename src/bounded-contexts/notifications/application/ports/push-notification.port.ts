export class PushDeliveryInProgressError extends Error {}

export const PUSH_NOTIFICATION = Symbol('PUSH_NOTIFICATION');

export type PushData = {
  type: string;
  meetupId?: string;
  placeId?: string;
  friendId?: string;
  conversationId?: string;
  messageId?: string;
  peerId?: string;
  postId?: string;
  commentId?: string;
  notificationId?: string;
};

export interface PushNotificationPort {
  send(input: {
    recipientId: string;
    title: string;
    body: string;
    data: PushData;
    eventId: string;
    trackDevices?: boolean;
  }): Promise<void>;
}
