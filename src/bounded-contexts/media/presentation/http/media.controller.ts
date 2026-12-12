import {
  Controller,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../../../../presentation/http/decorators/current-user.decorator';
import { Roles } from '../../../../presentation/http/decorators/roles.decorator';
import { AccessTokenGuard } from '../../../../presentation/http/guards/access-token.guard';
import { RolesGuard } from '../../../../presentation/http/guards/roles.guard';
import { MediaUploadService } from '../../application/media-upload.service';

@ApiTags('Media')
@ApiBearerAuth()
@UseGuards(ThrottlerGuard, AccessTokenGuard, RolesGuard)
@Roles('user')
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaUploadService) {}

  @Post('uploads')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @ApiCreatedResponse({
    schema: {
      type: 'object',
      properties: {
        url: { type: 'string', format: 'uri' },
        assetId: { type: 'string' },
        mimeType: { type: 'string' },
        format: { type: 'string' },
        bytes: { type: 'number' },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024, files: 1 } }),
  )
  upload(
    @CurrentUser('id') actorId: string,
    @UploadedFile()
    file?: { buffer: Buffer; originalname: string; mimetype: string; size: number },
  ) {
    if (!file) return this.media.uploadImage(actorId);
    return this.media.uploadImage(actorId, {
      buffer: file.buffer,
      fileName: file.originalname,
      mimeType: file.mimetype,
      size: file.size,
    });
  }
}
