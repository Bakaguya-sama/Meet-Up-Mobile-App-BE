import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import Redis from 'ioredis';
import { DataSource, LessThanOrEqual } from 'typeorm';
import { isIntegrationEvent } from '../../shared-kernel/application/integration-event.contract';
import { PushDeliveryInProgressError } from '../../bounded-contexts/notifications/application/ports/push-notification.port';
import { OutboxDispatcher } from './outbox-dispatcher.service';
import { OutboxEventTypeOrmEntity } from './persistence/outbox-event.typeorm-entity';

const OUTBOX_QUEUE = 'outbox-delivery';
const POLL_INTERVAL_MS = 5_000;
const MAX_ATTEMPTS = 5;

@Injectable()
export class OutboxWorkerService
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(OutboxWorkerService.name);
  private readonly connection: Redis;
  private readonly queue: Queue<{ eventId: string }>;
  private readonly worker: Worker<{ eventId: string }>;
  private pollTimer?: NodeJS.Timeout;
  private ready = false;

  constructor(
    config: ConfigService,
    private readonly dataSource: DataSource,
    private readonly dispatcher: OutboxDispatcher,
  ) {
    this.connection = new Redis(config.getOrThrow<string>('redis.url'), {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
    });
    this.queue = new Queue(OUTBOX_QUEUE, { connection: this.connection });
    this.worker = new Worker(
      OUTBOX_QUEUE,
      async (job) => this.deliver(job.data.eventId),
      { connection: this.connection },
    );
    this.worker.on('error', () =>
      this.logger.warn('Outbox worker unavailable'),
    );
    this.connection.on('error', () =>
      this.logger.warn('Outbox Redis unavailable'),
    );
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.enqueuePending();
    this.ready = true;
    this.pollTimer = setInterval(() => {
      void this.enqueuePending().catch(() =>
        this.logger.warn('Outbox polling failed'),
      );
    }, POLL_INTERVAL_MS);
  }

  async onApplicationShutdown(): Promise<void> {
    this.ready = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }
    await this.worker.close();
    await this.queue.close();
    await this.connection.quit();
  }

  isReady(): boolean {
    return this.ready;
  }

  private async enqueuePending(): Promise<void> {
    const events = await this.dataSource
      .getRepository(OutboxEventTypeOrmEntity)
      .find({
        where: { status: 'pending', deliverAfter: LessThanOrEqual(new Date()) },
        order: { createdAt: 'ASC' },
        take: 100,
      });

    await Promise.all(
      events.map((event) =>
        this.queue.add(
          'deliver',
          { eventId: event.id },
          {
            jobId: event.id,
            attempts: MAX_ATTEMPTS,
            backoff: { type: 'exponential', delay: 1_000 },
            removeOnComplete: true,
            removeOnFail: true,
          },
        ),
      ),
    );
  }

  private async deliver(eventId: string): Promise<void> {
    const repository = this.dataSource.getRepository(OutboxEventTypeOrmEntity);
    const event = await repository.findOneBy({ id: eventId });
    if (
      !event ||
      event.status !== 'pending' ||
      (event.deliverAfter && event.deliverAfter > new Date())
    ) {
      return;
    }
    const attemptNumber = event.attemptCount + 1;
    if (!isIntegrationEvent(event.payload)) {
      await repository.update(
        { id: eventId, status: 'pending' },
        {
          status: 'failed',
          attemptCount: attemptNumber,
          lastError: 'Event schema is invalid',
        },
      );
      return;
    }

    try {
      const skippedReason = await this.dispatcher.dispatch(
        event.payload,
        event.destination,
        event.recipientIds,
      );
      await repository.update(
        { id: eventId, status: 'pending' },
        {
          status: 'delivered',
          attemptCount: attemptNumber,
          deliveredAt: new Date(),
          lastError: skippedReason ?? null,
        },
      );
    } catch (error) {
      if (error instanceof PushDeliveryInProgressError) {
        await repository.update(
          { id: eventId, status: 'pending' },
          {
            deliverAfter: new Date(Date.now() + POLL_INTERVAL_MS),
            lastError: 'Waiting for an existing device claim',
          },
        );
        return;
      }
      await repository.update(
        { id: eventId, status: 'pending' },
        {
          status: attemptNumber >= MAX_ATTEMPTS ? 'failed' : 'pending',
          attemptCount: attemptNumber,
          lastError: sanitizeError(error),
        },
      );
      if (attemptNumber >= MAX_ATTEMPTS) {
        return;
      }
      throw error;
    }
  }
}

function sanitizeError(error: unknown): string {
  return error instanceof Error
    ? error.message.slice(0, 500)
    : 'Unknown delivery failure';
}
