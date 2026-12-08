import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { PushDeliveryInProgressError } from '../../../application/ports/push-notification.port';

export type PushDeliveryResult = 'delivered' | 'disabled' | 'invalid_token';

@Injectable()
export class TrackPushDelivery {
  constructor(private readonly db: DataSource) {}

  async deliver(
    eventId: string,
    deviceId: string,
    send: () => Promise<PushDeliveryResult>,
  ): Promise<void> {
    const claimId = randomUUID();
    const claimed = await this.db.query<{ claim_id: string }[]>(
      `
      INSERT INTO notification_deliveries AS delivery
        (outbox_event_id, device_id, status, claim_id, claim_until)
      VALUES ($1, $2, 'pending', $3, now() + interval '2 minutes')
      ON CONFLICT (outbox_event_id, device_id) DO UPDATE
        SET claim_id = EXCLUDED.claim_id, claim_until = EXCLUDED.claim_until
        WHERE delivery.status = 'pending' AND
          (delivery.claim_until IS NULL OR delivery.claim_until <= now())
      RETURNING claim_id`,
      [eventId, deviceId, claimId],
    );
    if (!claimed.length) {
      const [current] = await this.db.query<{ status: string }[]>(
        'SELECT status FROM notification_deliveries WHERE outbox_event_id = $1 AND device_id = $2',
        [eventId, deviceId],
      );
      if (current && current.status !== 'pending') return;
      throw new PushDeliveryInProgressError();
    }
    let status: PushDeliveryResult;
    try {
      status = await send();
    } catch (error) {
      await this.finish(eventId, deviceId, claimId, 'pending');
      throw error;
    }
    // Keep the lease if SQL fails after FCM accepts the delivery.
    await this.finish(eventId, deviceId, claimId, status);
  }

  private async finish(
    eventId: string,
    deviceId: string,
    claimId: string,
    status: PushDeliveryResult | 'pending',
  ) {
    const [rows] = await this.db.query<[{ status: string }[], number]>(
      `UPDATE notification_deliveries SET status = $4, claim_id = NULL, claim_until = NULL
        WHERE outbox_event_id = $1 AND device_id = $2 AND claim_id = $3 RETURNING status`,
      [eventId, deviceId, claimId, status],
    );
    if (!rows.length) throw new Error('Push device delivery claim expired');
  }
}
