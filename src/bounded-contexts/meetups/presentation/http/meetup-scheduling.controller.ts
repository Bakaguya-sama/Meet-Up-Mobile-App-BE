import {
  Body,
  Controller,
  Header,
  Headers,
  Patch,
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
  ApiHeader,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { isUUID } from 'class-validator';
import { MeetupError } from '../../domain/errors/meetup.error';
import { CurrentUser } from '../../../../presentation/http/decorators/current-user.decorator';
import { Roles } from '../../../../presentation/http/decorators/roles.decorator';
import { AccessTokenGuard } from '../../../../presentation/http/guards/access-token.guard';
import { RolesGuard } from '../../../../presentation/http/guards/roles.guard';
import {
  ChangeMeetupScheduleRequest,
  StartNewMeetupCollectionRequest,
  ClosePreferenceCollectionEarlyRequest,
  FinalizeTimePollRequest,
  ReplaceTimePollVotesRequest,
} from '../../application/dto/meetup-scheduling-request.dto';
import { ReplaceTimePollVotesUseCase } from '../../application/use-cases/replace-time-poll-votes.use-case';
import { FinalizeTimePollUseCase } from '../../application/use-cases/finalize-time-poll.use-case';
import { ClosePreferenceCollectionEarlyUseCase } from '../../application/use-cases/close-preference-collection-early.use-case';
import { ChangeMeetupScheduleUseCase } from '../../application/use-cases/change-meetup-schedule.use-case';
import { StartNewMeetupCollectionUseCase } from '../../application/use-cases/start-new-meetup-collection.use-case';
import { meetupDetailSchema } from './meetups.openapi';

const optionIds = {
  type: 'array' as const,
  uniqueItems: true,
  items: { type: 'string' as const, format: 'uuid' },
};
const date = { type: 'string' as const, format: 'date-time' };
const expectedCollectionCycle = { type: 'integer' as const, minimum: 1 };
const expectedScheduleRevision = { type: 'integer' as const, minimum: 0 };
const timeOptionFields = {
  expectedCollectionCycle,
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
    private readonly changeMeetupSchedule: ChangeMeetupScheduleUseCase,
    private readonly startNewMeetupCollection: StartNewMeetupCollectionUseCase,
  ) {}

  @Patch('schedule')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Change the official time before selecting a place',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['scheduledAt', 'expectedScheduleRevision'],
      properties: {
        scheduledAt: date,
        expectedScheduleRevision,
        invitationDeadlineAt: date,
        voteDeadlineAt: { ...date, nullable: true },
      },
    },
  })
  @ApiOkResponse({ schema: meetupDetailSchema })
  @ApiConflictResponse({
    description:
      'MEETUP_SCHEDULE_REVISION_MISMATCH, MEETUP_SCHEDULE_REQUIRED, MEETUP_TIME_DEADLINE_CONFLICT or MEETUP_NOT_EDITABLE',
  })
  changeSchedule(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: ChangeMeetupScheduleRequest,
  ) {
    return this.changeMeetupSchedule.execute(actorId, meetupId, {
      expectedScheduleRevision: body.expectedScheduleRevision,
      scheduledAt: new Date(body.scheduledAt),
      ...parseTimePollDeadlines(body),
    });
  }

  @Post('start-new')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Start a new time poll and preference collection' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['options', 'preferenceDeadlineAt', 'expectedScheduleRevision'],
      properties: {
        options: { type: 'array', minItems: 2, maxItems: 10, items: date },
        preferenceDeadlineAt: date,
        expectedScheduleRevision,
      },
    },
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: [
        'meetupId',
        'timePollId',
        'collectionCycle',
        'preferenceDeadlineAt',
      ],
      properties: {
        meetupId: { type: 'string', format: 'uuid' },
        timePollId: { type: 'string', format: 'uuid' },
        collectionCycle: expectedCollectionCycle,
        preferenceDeadlineAt: date,
      },
    },
  })
  @ApiConflictResponse({
    description:
      'MEETUP_SCHEDULE_REVISION_MISMATCH, MEETUP_SCHEDULE_REQUIRED, MEETUP_TIME_POLL_UNAVAILABLE, MEETUP_NOT_EDITABLE, RECOMMENDATION_RUN_IN_PROGRESS or IDEMPOTENCY_KEY_REUSED',
  })
  startNewCollection(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Headers('idempotency-key') requestId: string | undefined,
    @Body() body: StartNewMeetupCollectionRequest,
  ) {
    if (!requestId || !isUUID(requestId, '4')) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Idempotency-Key must be a UUID v4',
      );
    }
    return this.startNewMeetupCollection.execute(actorId, meetupId, {
      ...body,
      requestId,
    });
  }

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
      properties: { optionIds, expectedCollectionCycle },
    },
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['optionIds'],
      properties: { optionIds },
    },
  })
  @ApiConflictResponse({
    description: 'MEETUP_TIME_POLL_CLOSED or MEETUP_COLLECTION_CYCLE_MISMATCH',
  })
  replaceVotes(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: ReplaceTimePollVotesRequest,
  ) {
    return this.replaceTimePollVotes.execute(
      actorId,
      meetupId,
      body.optionIds,
      body.expectedCollectionCycle,
    );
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
      'MEETUP_TIME_POLL_OPEN, MEETUP_TIME_POLL_FINALIZED, MEETUP_TIME_POLL_EXPIRED, MEETUP_TIME_OPTION_EXPIRED, MEETUP_TIME_DEADLINE_CONFLICT, MEETUP_COLLECTION_CYCLE_MISMATCH or MEETUP_NOT_EDITABLE',
  })
  finalize(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: FinalizeTimePollRequest,
  ) {
    return this.finalizeTimePoll.execute(
      actorId,
      meetupId,
      {
        optionId: body.optionId,
        ...parseTimePollDeadlines(body),
      },
      body.expectedCollectionCycle,
    );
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
          properties: {
            expectedRound: { type: 'integer', minimum: 1 },
            expectedCollectionCycle,
          },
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
        scheduleRevision: { type: 'integer', minimum: 0 },
        collectionCycle: { type: 'integer', minimum: 1 },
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
      'MEETUP_TIME_POLL_DEADLINE_PASSED, MEETUP_TIME_POLL_FINALIZED, MEETUP_TIME_OPTION_EXPIRED, MEETUP_TIME_DEADLINE_CONFLICT, MEETUP_COLLECTION_CYCLE_MISMATCH, PREFERENCE_ROUND_MISMATCH, PREFERENCE_CLOSE_EARLY_UNAVAILABLE, PREFERENCE_COLLECTION_CLOSED or MEETUP_NOT_EDITABLE',
  })
  closePreferencesEarly(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: ClosePreferenceCollectionEarlyRequest,
  ) {
    return this.closePreferenceCollectionEarly.execute(actorId, meetupId, {
      expectedRound: body.expectedRound,
      expectedCollectionCycle: body.expectedCollectionCycle,
      optionId: body.optionId,
      ...parseTimePollDeadlines(body),
    });
  }
}
