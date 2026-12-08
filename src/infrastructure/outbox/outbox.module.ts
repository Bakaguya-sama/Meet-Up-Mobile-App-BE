import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ChatModule } from '../../bounded-contexts/chat/chat.module';
import { MeetupsModule } from '../../bounded-contexts/meetups/meetups.module';
import { NotificationsModule } from '../../bounded-contexts/notifications/notifications.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { OutboxDispatcher } from './outbox-dispatcher.service';
import { OutboxWorkerService } from './outbox-worker.service';
import { OutboxEventTypeOrmEntity } from './persistence/outbox-event.typeorm-entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([OutboxEventTypeOrmEntity]),
    RealtimeModule,
    NotificationsModule,
    MeetupsModule,
    ChatModule,
  ],
  providers: [OutboxDispatcher, OutboxWorkerService],
  exports: [OutboxWorkerService],
})
export class OutboxModule {}
