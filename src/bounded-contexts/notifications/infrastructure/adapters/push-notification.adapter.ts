import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  PushDeliveryInProgressError,
  type PushNotificationPort,
} from '../../application/ports/push-notification.port';
import {
  DEVICE_TOKEN_CIPHER,
  type DeviceTokenCipherPort,
} from '../../application/ports/device-token-cipher.port';
import {
  DEVICE_TOKEN_STORE,
  type DeviceTokenStorePort,
  type StoredDeviceToken,
} from '../../application/ports/device-token-store.port';
import {
  FCM_MESSAGING_CLIENT,
  type FcmMessagingClientPort,
} from '../firebase/fcm-messaging.client';
import {
  TrackPushDelivery,
  type PushDeliveryResult,
} from '../persistence/typeorm/track-push-delivery';

@Injectable()
export class PushNotificationAdapter implements PushNotificationPort {
  constructor(
    @Inject(DEVICE_TOKEN_STORE) private readonly tokens: DeviceTokenStorePort,
    @Inject(DEVICE_TOKEN_CIPHER)
    private readonly cipher: DeviceTokenCipherPort,
    @Inject(FCM_MESSAGING_CLIENT)
    private readonly fcm: FcmMessagingClientPort,
    @Optional() private readonly tracked?: TrackPushDelivery,
  ) {}

  async send(
    input: Parameters<PushNotificationPort['send']>[0],
  ): Promise<void> {
    const tokens = await this.tokens.listActiveForUser(input.recipientId);
    const attempts = await Promise.allSettled(
      tokens.map(async (stored) => {
        if (input.trackDevices) {
          if (!this.tracked)
            throw new Error('Tracked push delivery is unavailable');
          await this.tracked.deliver(input.eventId, stored.id, () =>
            this.sendToDevice(input, stored),
          );
        } else {
          await this.sendToDevice(input, stored);
        }
      }),
    );

    if (
      attempts.some(
        (attempt) =>
          attempt.status === 'rejected' &&
          attempt.reason instanceof PushDeliveryInProgressError,
      )
    ) {
      throw new PushDeliveryInProgressError();
    }
    if (attempts.some((attempt) => attempt.status === 'rejected')) {
      // Do not retain FCM messages: providers can include sensitive device details.
      throw new Error('Push notification delivery failed');
    }
  }

  private async sendToDevice(
    input: Parameters<PushNotificationPort['send']>[0],
    stored: StoredDeviceToken,
  ): Promise<PushDeliveryResult> {
    const {
      type,
      meetupId,
      placeId,
      friendId,
      conversationId,
      messageId,
      peerId,
      postId,
      commentId,
      notificationId,
    } = input.data;
    const { title, body } = localizePushMessage(
      type,
      input.title,
      input.body,
      stored.locale,
    );
    try {
      const result = await this.fcm.send({
        token: this.cipher.decrypt(stored.tokenCiphertext),
        title,
        body,
        data: {
          type,
          ...(meetupId && { meetupId }),
          ...(placeId && { placeId }),
          ...(friendId && { friendId }),
          ...(conversationId && { conversationId }),
          ...(messageId && { messageId }),
          ...(peerId && { peerId }),
          ...(postId && { postId }),
          ...(commentId && { commentId }),
          ...(notificationId && { notificationId }),
        },
      });
      return result === 'disabled' ? 'disabled' : 'delivered';
    } catch (error) {
      if (!isInvalidRegistrationToken(error)) throw error;
      await this.tokens.revoke(stored.id, new Date());
      return 'invalid_token';
    }
  }
}

const VIETNAMESE_PUSH_COPY: Record<string, { title: string; body: string }> = {
  'meetup.invited': {
    title: 'Lời mời meetup',
    body: 'Bạn vừa được mời tham gia một meetup.',
  },
  'meetup.updated': {
    title: 'Meetup đã cập nhật',
    body: 'Thông tin meetup của bạn vừa thay đổi.',
  },
  'meetup.time_confirmed': {
    title: 'Đã chốt giờ meetup',
    body: 'Mở meetup để xem giờ hẹn đã xác nhận.',
  },
  'meetup.schedule_changed': {
    title: 'Đã đổi giờ meetup',
    body: 'Mở meetup để xem giờ hẹn mới.',
  },
  'meetup.reminder': {
    title: 'Meetup sắp bắt đầu',
    body: 'Mở meetup để xem thời gian và địa điểm.',
  },
  'meetup.finalized': {
    title: 'Đã chốt địa điểm meetup',
    body: 'Địa điểm chính thức của meetup đã được chốt.',
  },
  'meetup.cancelled': {
    title: 'Meetup đã bị hủy',
    body: 'Meetup của bạn đã bị hủy.',
  },
  'chat.meetup_message': {
    title: 'Tin nhắn mới trong nhóm meetup',
    body: 'Mở cuộc trò chuyện để đọc tin nhắn.',
  },
  'chat.direct_message': {
    title: 'Tin nhắn mới',
    body: 'Mở cuộc trò chuyện để đọc tin nhắn.',
  },
  'nearby.friend': {
    title: 'Bạn bè ở gần',
    body: 'Có bạn bè đang ở gần. Bạn có thể tạo meetup mới.',
  },
  'moment.comment': {
    title: 'Bình luận mới',
    body: 'Có người vừa bình luận bài viết của bạn.',
  },
  'moment.comment_reply': {
    title: 'Phản hồi mới',
    body: 'Có người vừa phản hồi bình luận của bạn.',
  },
};

function localizePushMessage(
  type: string,
  fallbackTitle: string,
  fallbackBody: string,
  locale?: 'vi' | 'en',
): { title: string; body: string } {
  if (locale === 'vi') {
    const localized = VIETNAMESE_PUSH_COPY[type];
    if (localized) return localized;
  }
  return { title: fallbackTitle, body: fallbackBody };
}

function isInvalidRegistrationToken(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return (
    code === 'messaging/registration-token-not-registered' ||
    code === 'messaging/invalid-registration-token'
  );
}
