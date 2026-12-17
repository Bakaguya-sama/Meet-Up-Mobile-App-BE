import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { UserDirectory } from '../auth/application/public/user-directory';
import { FriendsModule } from '../friends/friends.module';
import { FriendshipReader } from '../friends/application/public/friendship-reader';
import { MeetupsModule } from '../meetups/meetups.module';
import { MeetupMembershipReader } from '../meetups/application/public/meetup-membership-reader';
import { AuthModule } from '../auth/auth.module';
import {
  FILE_STORAGE,
  type FileStoragePort,
} from '../../infrastructure/files/file-storage.port';
import { MomentsService } from './application/moments.service';
import {
  MOMENTS_PERSISTENCE,
  type MomentsPersistencePort,
} from './application/ports/moments-persistence.port';
import {
  MOMENTS_CONFIG,
  type MomentsConfigPort,
} from './application/ports/moments-config.port';
import {
  MOMENT_MEDIA_STORAGE,
  type MomentMediaStoragePort,
} from './application/ports/moment-media-storage.port';
import { TypeOrmMomentsPersistence } from './infrastructure/persistence/typeorm/typeorm-moments-persistence';
import { MomentsMediaCleanupWorker } from './infrastructure/workers/moments-media-cleanup.worker';
import { MomentsController } from './presentation/http/moments.controller';

@Module({
  imports: [
    AuthModule,
    FriendsModule,
    MeetupsModule,
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 5 }]),
  ],
  controllers: [MomentsController],
  providers: [
    TypeOrmMomentsPersistence,
    { provide: MOMENTS_PERSISTENCE, useExisting: TypeOrmMomentsPersistence },
    {
      provide: MOMENTS_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        videoEnabled: () =>
          config.get<boolean>('moments.videoEnabled') ?? false,
      }),
    },
    {
      provide: MOMENT_MEDIA_STORAGE,
      inject: [FILE_STORAGE],
      useFactory: (storage: FileStoragePort): MomentMediaStoragePort => storage,
    },
    {
      provide: MomentsService,
      inject: [
        MOMENTS_PERSISTENCE,
        MOMENTS_CONFIG,
        MOMENT_MEDIA_STORAGE,
        MeetupMembershipReader,
        FriendshipReader,
        UserDirectory,
      ],
      useFactory: (
        persistence: MomentsPersistencePort,
        config: MomentsConfigPort,
        storage: MomentMediaStoragePort,
        memberships: MeetupMembershipReader,
        friendships: FriendshipReader,
        users: UserDirectory,
      ) =>
        new MomentsService(
          persistence,
          config,
          storage,
          memberships,
          friendships,
          users,
        ),
    },
    MomentsMediaCleanupWorker,
  ],
})
export class MomentsModule {}
