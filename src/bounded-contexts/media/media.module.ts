import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { MediaUploadService } from './application/media-upload.service';
import { MediaController } from './presentation/http/media.controller';

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 10 }])],
  controllers: [MediaController],
  providers: [MediaUploadService],
})
export class MediaModule {}
