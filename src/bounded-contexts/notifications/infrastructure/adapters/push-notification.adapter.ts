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
      notificationId,
    } = input.data;
    try {
      const result = await this.fcm.send({
        token: this.cipher.decrypt(stored.tokenCiphertext),
        title: input.title,
        body: input.body,
        data: {
          type,
          ...(meetupId && { meetupId }),
          ...(placeId && { placeId }),
          ...(friendId && { friendId }),
          ...(conversationId && { conversationId }),
          ...(messageId && { messageId }),
          ...(peerId && { peerId }),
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

function isInvalidRegistrationToken(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return (
    code === 'messaging/registration-token-not-registered' ||
    code === 'messaging/invalid-registration-token'
  );
}
