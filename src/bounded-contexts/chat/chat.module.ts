import { ChatNotificationReader } from './application/public/chat-notification-reader';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { MeetupsModule } from '../meetups/meetups.module';
import { FriendsModule } from '../friends/friends.module';
import { FriendshipReader } from '../friends/application/public/friendship-reader';
import { MEETUP_CHAT_ACCESS } from './application/ports/meetup-chat-access.port';
import type { MeetupChatAccessPort } from './application/ports/meetup-chat-access.port';
import { MEETUP_CHAT_STORE } from './application/ports/meetup-chat-store.port';
import type { MeetupChatStore } from './application/ports/meetup-chat-store.port';
import { ListMeetupChatMessagesQuery } from './application/queries/list-meetup-chat-messages.query';
import { SendMeetupChatMessageUseCase } from './application/use-cases/send-meetup-chat-message.use-case';
import { MeetupChatAccessAdapter } from './infrastructure/adapters/meetup-chat-access.adapter';
import { TypeOrmMeetupChatStore } from './infrastructure/persistence/typeorm/typeorm-meetup-chat-store';
import { MeetupChatController } from './presentation/http/meetup-chat.controller';
import { DirectChatController } from './presentation/http/direct-chat.controller';
import { CHAT_MEDIA_STORAGE } from './application/ports/chat-media-storage.port';
import type { ChatMediaStoragePort } from './application/ports/chat-media-storage.port';
import { ChatAttachmentService } from './application/services/chat-attachment.service';
import { ChatFileStorageAdapter } from './infrastructure/adapters/chat-file-storage.adapter';
import { DIRECT_CHAT_STORE } from './application/ports/direct-chat-store.port';
import type { DirectChatStore } from './application/ports/direct-chat-store.port';
import { ChatConversationEntity } from './infrastructure/persistence/typeorm/entities/chat-conversation.typeorm-entity';
import { ChatConversationMemberEntity } from './infrastructure/persistence/typeorm/entities/chat-conversation-member.typeorm-entity';
import { ChatMessageEntity } from './infrastructure/persistence/typeorm/entities/chat-message.typeorm-entity';
import { ChatMessageAttachmentEntity } from './infrastructure/persistence/typeorm/entities/chat-message-attachment.typeorm-entity';
import { TypeOrmDirectChatStore } from './infrastructure/persistence/typeorm/typeorm-direct-chat-store';
import { SendDirectChatMessageUseCase } from './application/use-cases/send-direct-chat-message.use-case';
import { ListDirectChatMessagesQuery } from './application/queries/list-direct-chat-messages.query';

@Module({
  imports: [
    AuthModule,
    MeetupsModule,
    FriendsModule,
    TypeOrmModule.forFeature([
      ChatConversationEntity,
      ChatConversationMemberEntity,
      ChatMessageEntity,
      ChatMessageAttachmentEntity,
    ]),
  ],
  controllers: [MeetupChatController, DirectChatController],
  exports: [ChatNotificationReader],
  providers: [
    {
      provide: ChatNotificationReader,
      useFactory: (store: DirectChatStore, friendships: FriendshipReader) =>
        new ChatNotificationReader(store, friendships),
      inject: [DIRECT_CHAT_STORE, FriendshipReader],
    },
    {
      provide: CHAT_MEDIA_STORAGE,
      useClass: ChatFileStorageAdapter,
    },
    {
      provide: ChatAttachmentService,
      useFactory: (storage: ChatMediaStoragePort, config: ConfigService) =>
        new ChatAttachmentService(
          storage,
          config.getOrThrow<string>('chat.mediaFolder'),
        ),
      inject: [CHAT_MEDIA_STORAGE, ConfigService],
    },
    { provide: DIRECT_CHAT_STORE, useClass: TypeOrmDirectChatStore },
    { provide: MEETUP_CHAT_STORE, useClass: TypeOrmMeetupChatStore },
    { provide: MEETUP_CHAT_ACCESS, useClass: MeetupChatAccessAdapter },
    {
      provide: SendMeetupChatMessageUseCase,
      useFactory: (
        store: MeetupChatStore,
        access: MeetupChatAccessPort,
        attachments: ChatAttachmentService,
      ) => new SendMeetupChatMessageUseCase(store, access, attachments),
      inject: [MEETUP_CHAT_STORE, MEETUP_CHAT_ACCESS, ChatAttachmentService],
    },
    {
      provide: ListMeetupChatMessagesQuery,
      useFactory: (
        store: MeetupChatStore,
        access: MeetupChatAccessPort,
        attachments: ChatAttachmentService,
      ) => new ListMeetupChatMessagesQuery(store, access, attachments),
      inject: [MEETUP_CHAT_STORE, MEETUP_CHAT_ACCESS, ChatAttachmentService],
    },
    {
      provide: SendDirectChatMessageUseCase,
      useFactory: (
        store: DirectChatStore,
        friendships: FriendshipReader,
        attachments: ChatAttachmentService,
      ) => new SendDirectChatMessageUseCase(store, friendships, attachments),
      inject: [DIRECT_CHAT_STORE, FriendshipReader, ChatAttachmentService],
    },
    {
      provide: ListDirectChatMessagesQuery,
      useFactory: (
        store: DirectChatStore,
        friendships: FriendshipReader,
        attachments: ChatAttachmentService,
      ) => new ListDirectChatMessagesQuery(store, friendships, attachments),
      inject: [DIRECT_CHAT_STORE, FriendshipReader, ChatAttachmentService],
    },
  ],
})
export class ChatModule {}
