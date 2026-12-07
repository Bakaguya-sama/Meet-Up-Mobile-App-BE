import {
  Body,
  Controller,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../../presentation/http/decorators/current-user.decorator';
import { Roles } from '../../../../presentation/http/decorators/roles.decorator';
import { AccessTokenGuard } from '../../../../presentation/http/guards/access-token.guard';
import { RolesGuard } from '../../../../presentation/http/guards/roles.guard';
import {
  ClosePreferenceCollectionEarlyRequest,
  FinalizeTimePollRequest,
  ReplaceTimePollVotesRequest,
} from '../../application/dto/meetup-scheduling-request.dto';
import { ReplaceTimePollVotesUseCase } from '../../application/use-cases/replace-time-poll-votes.use-case';
import { FinalizeTimePollUseCase } from '../../application/use-cases/finalize-time-poll.use-case';
import { ClosePreferenceCollectionEarlyUseCase } from '../../application/use-cases/close-preference-collection-early.use-case';
import { meetupDetailSchema } from './meetups.openapi';

const optionIds = {
  type: 'array' as const,
  uniqueItems: true,
  items: { type: 'string' as const, format: 'uuid' },
};
const date = { type: 'string' as const, format: 'date-time' };
const timeOptionFields = {
  optionId: { type: 'string' as const, format: 'uuid' },
  invitationDeadlineAt: date,
  voteDeadlineAt: { ...date, nullable: true },
};

function parseTimePollDeadlines(
  body: Pick<
    FinalizeTimePollRequest,
    'invitationDeadlineAt' | 'voteDeadlineAt'
  >,
) {
  return {
    invitationDeadlineAt:
      body.invitationDeadlineAt === undefined
        ? undefined
        : new Date(body.invitationDeadlineAt),
    voteDeadlineAt:
      body.voteDeadlineAt == null
        ? body.voteDeadlineAt
        : new Date(body.voteDeadlineAt),
  };
}

@ApiTags('Meetups')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
@ApiForbiddenResponse({
  description:
    'Only accepted members may vote; organizer-only actions require the host',
})
@ApiNotFoundResponse({ description: 'Meetup or time poll not found' })
@ApiBadRequestResponse({
  description: 'Invalid payload or option does not belong to the poll',
})
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles('user')
@Controller('meetups/:meetupId')
export class MeetupSchedulingController {
  constructor(
    private readonly replaceTimePollVotes: ReplaceTimePollVotesUseCase,
    private readonly finalizeTimePoll: FinalizeTimePollUseCase,
    private readonly closePreferenceCollectionEarly: ClosePreferenceCollectionEarlyUseCase,
  ) {}

  @Put('time-poll/votes/me')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Replace the accepted caller’s time poll choices; an empty array clears them',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['optionIds'],
      properties: { optionIds },
    },
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['optionIds'],
      properties: { optionIds },
    },
  })
  @ApiConflictResponse({ description: 'MEETUP_TIME_POLL_CLOSED' })
  replaceVotes(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: ReplaceTimePollVotesRequest,
  ) {
    return this.replaceTimePollVotes.execute(actorId, meetupId, body.optionIds);
  }

  @Post('time-poll/finalize')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Confirm a future time option after the poll deadline',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['optionId'],
      properties: timeOptionFields,
    },
  })
  @ApiOkResponse({ schema: meetupDetailSchema })
  @ApiConflictResponse({
    description:
      'MEETUP_TIME_POLL_OPEN, MEETUP_TIME_POLL_FINALIZED, MEETUP_TIME_POLL_EXPIRED, MEETUP_TIME_OPTION_EXPIRED, MEETUP_TIME_DEADLINE_CONFLICT or MEETUP_NOT_EDITABLE',
  })
  finalize(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: FinalizeTimePollRequest,
  ) {
    return this.finalizeTimePoll.execute(actorId, meetupId, {
      optionId: body.optionId,
      ...parseTimePollDeadlines(body),
    });
  }

  @Post('preference-collection/close-early')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'End responses early and confirm a time option when an open poll has no official time',
  })
  @ApiBody({
    schema: {
      type: 'object',
      oneOf: [
        {
          type: 'object',
          required: ['expectedRound'],
          additionalProperties: false,
          properties: { expectedRound: { type: 'integer', minimum: 1 } },
        },
        {
          type: 'object',
          required: ['expectedRound', 'optionId'],
          additionalProperties: false,
          properties: {
            expectedRound: { type: 'integer', minimum: 1 },
            ...timeOptionFields,
          },
        },
      ],
    },
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: [
        'meetupId',
        'preferenceRound',
        'preferenceCollectionStatus',
        'activeRecommendationRunId',
        'preferenceDeadlineAt',
      ],
      properties: {
        meetupId: { type: 'string', format: 'uuid' },
        preferenceRound: { type: 'integer' },
        preferenceCollectionStatus: {
          type: 'string',
          enum: ['COLLECTING', 'LOCKED'],
        },
        activeRecommendationRunId: {
          type: 'string',
          format: 'uuid',
          nullable: true,
        },
        preferenceDeadlineAt: date,
        preferenceClosedAt: date,
        scheduledAt: date,
        chosenOptionId: { type: 'string', format: 'uuid' },
        timePollClosedAt: date,
      },
    },
  })
  @ApiConflictResponse({
    description:
      'MEETUP_TIME_POLL_DEADLINE_PASSED, MEETUP_TIME_POLL_FINALIZED, MEETUP_TIME_OPTION_EXPIRED, MEETUP_TIME_DEADLINE_CONFLICT, PREFERENCE_ROUND_MISMATCH, PREFERENCE_CLOSE_EARLY_UNAVAILABLE, PREFERENCE_COLLECTION_CLOSED or MEETUP_NOT_EDITABLE',
  })
  closePreferencesEarly(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: ClosePreferenceCollectionEarlyRequest,
  ) {
    return this.closePreferenceCollectionEarly.execute(actorId, meetupId, {
      expectedRound: body.expectedRound,
      optionId: body.optionId,
      ...parseTimePollDeadlines(body),
    });
  }
}
