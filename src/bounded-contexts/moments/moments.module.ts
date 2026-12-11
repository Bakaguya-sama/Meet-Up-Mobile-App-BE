import { Module } from '@nestjs/common';
import { FriendsModule } from '../friends/friends.module';
import { MeetupsModule } from '../meetups/meetups.module';
import { AuthModule } from '../auth/auth.module';
import { MomentsService } from './application/moments.service';
import { MOMENTS_PERSISTENCE } from './application/ports/moments-persistence.port';
import { TypeOrmMomentsPersistence } from './infrastructure/persistence/typeorm/typeorm-moments-persistence';
import { MomentsController } from './presentation/http/moments.controller';

@Module({
  imports: [AuthModule, FriendsModule, MeetupsModule],
  controllers: [MomentsController],
  providers: [
    MomentsService,
    TypeOrmMomentsPersistence,
    { provide: MOMENTS_PERSISTENCE, useExisting: TypeOrmMomentsPersistence },
  ],
})
export class MomentsModule {}
