import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  Min,
} from 'class-validator';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { CurrentUser } from '../../../../presentation/http/decorators/current-user.decorator';
import { Roles } from '../../../../presentation/http/decorators/roles.decorator';
import { AccessTokenGuard } from '../../../../presentation/http/guards/access-token.guard';
import { RolesGuard } from '../../../../presentation/http/guards/roles.guard';
import {
  MomentsService,
  type MomentUpload,
} from '../../application/moments.service';

export class CreateMomentRequest {
  @IsUUID() clientRequestId: string;
  @IsOptional() @IsString() @Length(0, 2000) content?: string;
  @IsOptional() @IsIn(['members', 'friends']) audience?: 'members' | 'friends';
}
export class MomentPageRequest {
  @IsOptional() @IsString() cursor?: string;
  @Transform(({ value }: { value: unknown }) =>
    value === undefined ? 20 : Number(value),
  )
  @IsInt()
  @Min(1)
  @Max(30)
  limit = 20;
}
export class CreateMomentCommentRequest {
  @IsString() @Length(1, 1000) content: string;
}
export class ChangeMomentAudienceRequest {
  @IsIn(['members', 'friends']) audience: 'members' | 'friends';
}

@ApiTags('Moments')
@ApiBearerAuth()
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles('user')
@Controller()
export class MomentsController {
  constructor(private readonly moments: MomentsService) {}

  @Get('moments/capabilities')
  @Header('Cache-Control', 'no-store')
  capabilities() {
    return this.moments.capabilities();
  }

  @Get('meetups/:meetupId/moments')
  @Header('Cache-Control', 'no-store')
  album(
    @CurrentUser('id') actor: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Query() page: MomentPageRequest,
  ) {
    return this.moments.listAlbum(actor, meetupId, page.cursor, page.limit);
  }

  @Post('meetups/:meetupId/moments')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        clientRequestId: { type: 'string', format: 'uuid' },
        content: { type: 'string', maxLength: 2000 },
        audience: { type: 'string', enum: ['members', 'friends'] },
        files: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
      required: ['clientRequestId'],
    },
  })
  @UseInterceptors(
    FilesInterceptor('files', 5, {
      limits: { fileSize: 20 * 1024 * 1024, files: 5 },
    }),
  )
  @Header('Cache-Control', 'no-store')
  create(
    @CurrentUser('id') actor: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: CreateMomentRequest,
    @UploadedFiles() files: Express.Multer.File[] = [],
  ) {
    return this.moments.create({
      actorId: actor,
      meetupId,
      clientRequestId: body.clientRequestId,
      content: body.content,
      audience: body.audience,
      files: files.map(toMomentUpload),
    });
  }

  @Get('moments/feed')
  @Header('Cache-Control', 'no-store')
  feed(@CurrentUser('id') actor: string, @Query() page: MomentPageRequest) {
    return this.moments.listFeed(actor, page.cursor, page.limit);
  }

  @Get('moments/:postId')
  @Header('Cache-Control', 'no-store')
  detail(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
  ) {
    return this.moments.getPost(actor, id);
  }

  @Delete('moments/:postId')
  @Header('Cache-Control', 'no-store')
  async delete(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
  ) {
    await this.moments.delete(actor, id);
    return { deleted: true };
  }

  @Put('moments/:postId/audience')
  @Header('Cache-Control', 'no-store')
  changeAudience(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
    @Body() body: ChangeMomentAudienceRequest,
  ) {
    return this.moments.setAudience(actor, id, body.audience);
  }

  @Put('moments/:postId/like')
  @Header('Cache-Control', 'no-store')
  like(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
  ) {
    return this.moments.setLike(actor, id, true);
  }

  @Delete('moments/:postId/like')
  @Header('Cache-Control', 'no-store')
  unlike(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
  ) {
    return this.moments.setLike(actor, id, false);
  }

  @Get('moments/:postId/comments')
  @Header('Cache-Control', 'no-store')
  comments(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
    @Query() page: MomentPageRequest,
  ) {
    return this.moments.listComments(actor, id, page.cursor, page.limit);
  }

  @Post('moments/:postId/comments')
  @Header('Cache-Control', 'no-store')
  comment(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
    @Body() body: CreateMomentCommentRequest,
  ) {
    return this.moments.addComment(actor, id, body.content);
  }

  @Delete('moments/comments/:commentId')
  @Header('Cache-Control', 'no-store')
  async deleteComment(
    @CurrentUser('id') actor: string,
    @Param('commentId', new ParseUUIDPipe()) id: string,
  ) {
    await this.moments.deleteComment(actor, id);
    return { deleted: true };
  }

  @Get('moments/attachments/:attachmentId/url')
  @Header('Cache-Control', 'no-store')
  mediaUrl(
    @CurrentUser('id') actor: string,
    @Param('attachmentId', new ParseUUIDPipe()) id: string,
  ) {
    return this.moments.mediaUrl(actor, id);
  }

  @Get('moments/attachments/:attachmentId/thumbnail')
  @Header('Cache-Control', 'private, no-store')
  async thumbnail(
    @CurrentUser('id') actor: string,
    @Param('attachmentId', new ParseUUIDPipe()) id: string,
    @Res() response: Response,
  ) {
    const bytes = await this.moments.thumbnail(actor, id);
    response.type('image/jpeg').send(bytes);
  }
}

function toMomentUpload(file: Express.Multer.File): MomentUpload {
  return {
    buffer: file.buffer,
    originalName: file.originalname,
    mimeType: file.mimetype,
    size: file.size,
  };
}
