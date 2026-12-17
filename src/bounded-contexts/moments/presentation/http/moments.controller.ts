import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  Patch,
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
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import {
  activeCommentSchema,
  commentPageSchema,
} from './moments-comments.openapi';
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
  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @IsString()
  @Length(1, 1000)
  content: string;
}
export class UpdateMomentCommentRequest {
  @ApiProperty({ minLength: 1, maxLength: 1000 })
  @IsString()
  @Length(1, 1000)
  content: string;
}
export class ChangeMomentAudienceRequest {
  @ApiProperty({ enum: ['members', 'friends'] })
  @IsIn(['members', 'friends'])
  audience: 'members' | 'friends';
}
export class ChangeMomentStatusRequest {
  @ApiProperty({ enum: ['published', 'hidden'] })
  @IsIn(['published', 'hidden'])
  status: 'published' | 'hidden';
}
export class UpdateMomentContentRequest {
  @ApiProperty({ maxLength: 2000 })
  @IsString()
  @Length(0, 2000)
  content: string;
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

  @Patch('moments/:postId')
  @Header('Cache-Control', 'no-store')
  updateContent(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateMomentContentRequest,
  ) {
    return this.moments.updateContent(actor, id, body.content);
  }

  @Post('moments/:postId/attachments')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['files'],
      properties: {
        files: { type: 'array', items: { type: 'string', format: 'binary' } },
      },
    },
  })
  @UseInterceptors(
    FilesInterceptor('files', 5, {
      limits: { fileSize: 20 * 1024 * 1024, files: 5 },
    }),
  )
  @Header('Cache-Control', 'no-store')
  addAttachments(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
    @UploadedFiles() files: Express.Multer.File[] = [],
  ) {
    return this.moments.addAttachments(actor, id, files.map(toMomentUpload));
  }

  @Delete('moments/:postId/attachments/:attachmentId')
  @Header('Cache-Control', 'no-store')
  deleteAttachment(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) postId: string,
    @Param('attachmentId', new ParseUUIDPipe()) attachmentId: string,
  ) {
    return this.moments.deleteAttachment(actor, postId, attachmentId);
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

  @Put('moments/:postId/status')
  @Header('Cache-Control', 'no-store')
  changeStatus(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
    @Body() body: ChangeMomentStatusRequest,
  ) {
    return this.moments.setPublicationStatus(actor, id, body.status);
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
  @ApiOkResponse({ schema: commentPageSchema })
  @Header('Cache-Control', 'no-store')
  comments(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
    @Query() page: MomentPageRequest,
  ) {
    return this.moments.listComments(actor, id, page.cursor, page.limit);
  }

  @Post('moments/:postId/comments')
  @ApiCreatedResponse({ schema: activeCommentSchema })
  @Header('Cache-Control', 'no-store')
  comment(
    @CurrentUser('id') actor: string,
    @Param('postId', new ParseUUIDPipe()) id: string,
    @Body() body: CreateMomentCommentRequest,
  ) {
    return this.moments.addComment(actor, id, body.content);
  }

  @Post('moments/comments/:commentId/replies')
  @ApiCreatedResponse({ schema: activeCommentSchema })
  @Header('Cache-Control', 'no-store')
  replyToComment(
    @CurrentUser('id') actor: string,
    @Param('commentId', new ParseUUIDPipe()) id: string,
    @Body() body: CreateMomentCommentRequest,
  ) {
    return this.moments.addReply(actor, id, body.content);
  }

  @Patch('moments/comments/:commentId')
  @ApiOkResponse({ schema: activeCommentSchema })
  @Header('Cache-Control', 'no-store')
  updateComment(
    @CurrentUser('id') actor: string,
    @Param('commentId', new ParseUUIDPipe()) id: string,
    @Body() body: UpdateMomentCommentRequest,
  ) {
    return this.moments.updateComment(actor, id, body.content);
  }

  @Put('moments/comments/:commentId/like')
  @Header('Cache-Control', 'no-store')
  likeComment(
    @CurrentUser('id') actor: string,
    @Param('commentId', new ParseUUIDPipe()) id: string,
  ) {
    return this.moments.setCommentLike(actor, id, true);
  }

  @Delete('moments/comments/:commentId/like')
  @Header('Cache-Control', 'no-store')
  unlikeComment(
    @CurrentUser('id') actor: string,
    @Param('commentId', new ParseUUIDPipe()) id: string,
  ) {
    return this.moments.setCommentLike(actor, id, false);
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
