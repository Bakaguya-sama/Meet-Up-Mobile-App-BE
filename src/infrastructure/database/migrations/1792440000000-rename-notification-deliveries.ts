import type { MigrationInterface, QueryRunner } from 'typeorm';

export class RenameNotificationDeliveries1792440000000 implements MigrationInterface {
  async up(query: QueryRunner): Promise<void> {
    await query.query(
      'ALTER TABLE outbox_device_deliveries RENAME TO notification_deliveries',
    );
  }

  async down(query: QueryRunner): Promise<void> {
    await query.query(
      'ALTER TABLE notification_deliveries RENAME TO outbox_device_deliveries',
    );
  }
}
