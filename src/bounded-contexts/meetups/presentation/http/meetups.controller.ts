import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../../presentation/http/decorators/current-user.decorator';
import { Roles } from '../../../../presentation/http/decorators/roles.decorator';
import { AccessTokenGuard } from '../../../../presentation/http/guards/access-token.guard';
import { RolesGuard } from '../../../../presentation/http/guards/roles.guard';
import {
  CreateMeetupRequest,
  InviteParticipantsRequest,
  MeetupFilterQueryRequest,
  resolveMeetupPlaceTypesFilter,
  SetMeetupPreferencesRequest,
  SuggestMeetupPreferencesRequest,
  CastMeetupVoteRequest,
  FinalizeMeetupRequest,
  UpdateMeetupRequest,
} from '../../application/dto/meetup-request.dto';
import { GetMeetupDetailQuery } from '../../application/queries/get-meetup-detail.query';
import { ListMeetupsQuery } from '../../application/queries/list-meetups.query';
import { GetMeetupPreferencesSummaryQuery } from '../../application/queries/get-meetup-preferences-summary.query';
import { CreateMeetupUseCase } from '../../application/use-cases/create-meetup.use-case';
import { UpdateMeetupUseCase } from '../../application/use-cases/update-meetup.use-case';
import { InviteParticipantsUseCase } from '../../application/use-cases/invite-participants.use-case';
import { RespondInvitationUseCase } from '../../application/use-cases/respond-invitation.use-case';
import { LeaveMeetupUseCase } from '../../application/use-cases/leave-meetup.use-case';
import { RemoveParticipantUseCase } from '../../application/use-cases/remove-participant.use-case';
import { CancelMeetupUseCase } from '../../application/use-cases/cancel-meetup.use-case';
import { FinishMeetupUseCase } from '../../application/use-cases/finish-meetup.use-case';
import { SetMeetupMemberPreferenceUseCase } from '../../application/use-cases/set-meetup-member-preference.use-case';
import { GetMeetupMemberPreferenceUseCase } from '../../application/use-cases/get-meetup-member-preference.use-case';
import {
  createMeetupSchema,
  inviteParticipantsSchema,
  meetupDetailSchema,
  meetupMemberPreferenceSchema,
  meetupHistoryPageSchema,
  meetupPageSchema,
  meetupPreferencesSummarySchema,
  setMeetupPreferencesBodySchema,
  updateMeetupSchema,
  castMeetupVoteSchema,
  finalizeMeetupSchema,
} from './meetups.openapi';
import { CastMeetupVoteUseCase } from '../../application/use-cases/cast-meetup-vote.use-case';
import { FinalizeMeetupUseCase } from '../../application/use-cases/finalize-meetup.use-case';
import { ListMeetupHistoryQuery } from '../../application/queries/list-meetup-history.query';
import { SuggestMeetupPreferencesUseCase } from '../../application/use-cases/suggest-meetup-preferences.use-case';
import { MeetupError } from '../../domain/errors/meetup.error';
import {
  preferenceSuggestionRequestSchema,
  preferenceSuggestionResponseSchema,
} from './preference-suggestion.openapi';

@ApiTags('Meetups')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
@ApiForbiddenResponse({
  description: 'Locked account or organizer-only action',
})
@ApiBadRequestResponse({ description: 'Invalid input or unavailable invitees' })
@ApiNotFoundResponse({
  description: 'Meetup does not exist or is not visible to the actor',
})
@ApiConflictResponse({
  description:
    'Invalid state transition, duplicate response, or expired invitation',
})
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles('user')
@Controller('meetups')
export class MeetupsController {
  constructor(
    private readonly createMeetup: CreateMeetupUseCase,
    private readonly updateMeetup: UpdateMeetupUseCase,
    private readonly inviteParticipants: InviteParticipantsUseCase,
    private readonly respondInvitation: RespondInvitationUseCase,
    private readonly leaveMeetup: LeaveMeetupUseCase,
    private readonly removeParticipant: RemoveParticipantUseCase,
    private readonly cancelMeetup: CancelMeetupUseCase,
    private readonly finishMeetup: FinishMeetupUseCase,
    private readonly getDetail: GetMeetupDetailQuery,
    private readonly listMeetups: ListMeetupsQuery,
    private readonly setMeetupPreference: SetMeetupMemberPreferenceUseCase,
    private readonly getMeetupPreference: GetMeetupMemberPreferenceUseCase,
    private readonly getPreferencesSummary: GetMeetupPreferencesSummaryQuery,
    private readonly castVote: CastMeetupVoteUseCase,
    private readonly finalizeMeetup: FinalizeMeetupUseCase,
    private readonly listMeetupHistory: ListMeetupHistoryQuery,
    private readonly suggestMeetupPreferences: SuggestMeetupPreferencesUseCase,
  ) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Create an inviting meetup; organizer is accepted automatically',
  })
  @ApiBody({ schema: createMeetupSchema })
  @ApiCreatedResponse({ schema: meetupDetailSchema })
  @ApiConflictResponse({ description: 'MEETUP_TIME_POLL_UNAVAILABLE' })
  create(
    @CurrentUser('id') actorId: string,
    @Body() body: CreateMeetupRequest,
  ) {
    return this.createMeetup.execute(actorId, body);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'List meetups where you are invited or accepted, including closed meetups',
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    schema: { type: 'integer', default: 0, minimum: 0, maximum: 100000 },
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', default: 20, minimum: 1, maximum: 100 },
  })
  @ApiQuery({
    name: 'q',
    required: false,
    schema: { type: 'string', maxLength: 150 },
  })
  @ApiQuery({
    name: 'placeType',
    required: false,
    schema: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,99}$' },
  })
  @ApiQuery({
    name: 'placeTypes',
    required: false,
    schema: {
      type: 'string',
      description: 'Comma-separated place types (up to 25)',
      example: 'cafe,bar',
    },
  })
  @ApiOkResponse({ schema: meetupPageSchema })
  list(
    @CurrentUser('id') actorId: string,
    @Query() query: MeetupFilterQueryRequest,
  ) {
    return this.listMeetups.execute(actorId, query.offset, query.limit, {
      query: query.q,
      placeTypes: resolveMeetupPlaceTypesFilter(query),
    });
  }

  @Get('history')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'List finished meetups where you were an accepted participant',
  })
  @ApiQuery({
    name: 'offset',
    required: false,
    schema: { type: 'integer', default: 0, minimum: 0, maximum: 100000 },
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    schema: { type: 'integer', default: 20, minimum: 1, maximum: 100 },
  })
  @ApiQuery({
    name: 'q',
    required: false,
    schema: { type: 'string', maxLength: 150 },
  })
  @ApiQuery({
    name: 'placeType',
    required: false,
    schema: { type: 'string', pattern: '^[a-z][a-z0-9_]{0,99}$' },
  })
  @ApiQuery({
    name: 'placeTypes',
    required: false,
    schema: {
      type: 'string',
      description: 'Comma-separated place types (up to 25)',
      example: 'cafe,bar',
    },
  })
  @ApiOkResponse({ schema: meetupHistoryPageSchema })
  history(
    @CurrentUser('id') actorId: string,
    @Query() query: MeetupFilterQueryRequest,
  ) {
    return this.listMeetupHistory.execute(actorId, query.offset, query.limit, {
      query: query.q,
      placeTypes: resolveMeetupPlaceTypesFilter(query),
    });
  }

  @Get(':meetupId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ schema: meetupDetailSchema })
  detail(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
  ) {
    return this.getDetail.execute(actorId, meetupId);
  }

  @Patch(':meetupId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Update meetup details as organizer before finalization',
  })
  @ApiBody({ schema: updateMeetupSchema })
  @ApiConflictResponse({
    description: 'MEETUP_SCHEDULE_REQUIRED for a pending time poll',
  })
  @ApiOkResponse({ schema: meetupDetailSchema })
  update(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: UpdateMeetupRequest,
  ) {
    return this.updateMeetup.execute(actorId, meetupId, body);
  }

  @Post(':meetupId/invitations')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Invite or reinvite active accepted friends as organizer',
  })
  @ApiBody({ schema: inviteParticipantsSchema })
  @ApiOkResponse({ schema: meetupDetailSchema })
  invite(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: InviteParticipantsRequest,
  ) {
    return this.inviteParticipants.execute(actorId, meetupId, body.inviteeIds);
  }

  @Post(':meetupId/invitations/accept')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ schema: meetupDetailSchema })
  accept(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
  ) {
    return this.respondInvitation.execute(actorId, meetupId, 'accepted');
  }

  @Post(':meetupId/invitations/reject')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ schema: meetupDetailSchema })
  reject(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
  ) {
    return this.respondInvitation.execute(actorId, meetupId, 'declined');
  }

  @Post(':meetupId/leave')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ schema: meetupDetailSchema })
  leave(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
  ) {
    return this.leaveMeetup.execute(actorId, meetupId);
  }

  @Delete(':meetupId/participants/:userId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ schema: meetupDetailSchema })
  remove(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Param('userId', new ParseUUIDPipe()) userId: string,
  ) {
    return this.removeParticipant.execute(actorId, meetupId, userId);
  }

  @Post(':meetupId/cancel')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ schema: meetupDetailSchema })
  cancel(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
  ) {
    return this.cancelMeetup.execute(actorId, meetupId);
  }

  @Post(':meetupId/finish')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Finish a finalized meetup after its scheduled start',
  })
  @ApiOkResponse({ schema: meetupDetailSchema })
  finish(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
  ) {
    return this.finishMeetup.execute(actorId, meetupId);
  }

  @Get(':meetupId/preferences')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Get caller temporary preferences for this meetup (prefilled from profile fallback if not set)',
  })
  @ApiOkResponse({ schema: meetupMemberPreferenceSchema })
  getMyPreference(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
  ) {
    return this.getMeetupPreference.execute(actorId, meetupId);
  }

  @Put(':meetupId/preferences')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Set or update caller preferences in a collecting round, or replay the latest AI confirmation',
  })
  @ApiResponse({
    status: 409,
    description:
      'PREFERENCE_COLLECTION_CLOSED, PREFERENCE_COLLECTION_CLOSED_EARLY, PREFERENCE_DEADLINE_PASSED, MEETUP_COLLECTION_CYCLE_MISMATCH, PREFERENCE_ROUND_MISMATCH, PREFERENCE_DRAFT_STALE or PREFERENCE_DRAFT_CONFLICT',
  })
  @ApiResponse({
    status: 503,
    description: 'Draft store temporarily unavailable before confirmation',
  })
  @ApiBody({ schema: setMeetupPreferencesBodySchema })
  @ApiOkResponse({ schema: meetupMemberPreferenceSchema })
  setMyPreference(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: SetMeetupPreferencesRequest,
  ) {
    return this.setMeetupPreference.execute(
      actorId,
      meetupId,
      body.preferences,
      body.budgetVnd,
      body.aiSuggestionId,
      body.aiSuggestionRevision,
      body.maxTravelSeconds,
      body.travelMode,
      body.expectedCollectionCycle,
      body.expectedPreferenceRound,
    );
  }

  @Post(':meetupId/preferences/suggest')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Draft meetup preferences from text or audio for member confirmation',
  })
  @ApiResponse({
    status: 429,
    description: 'Preference request or audio capacity exceeded',
  })
  @ApiResponse({
    status: 503,
    description: 'Draft admission temporarily unavailable',
  })
  @ApiConflictResponse({
    description:
      'PREFERENCE_COLLECTION_CLOSED, PREFERENCE_COLLECTION_CLOSED_EARLY, PREFERENCE_DEADLINE_PASSED, MEETUP_COLLECTION_CYCLE_MISMATCH, PREFERENCE_ROUND_MISMATCH or stale/conflicting draft',
  })
  @ApiBody({ schema: preferenceSuggestionRequestSchema })
  @ApiOkResponse({ schema: preferenceSuggestionResponseSchema })
  suggestMyPreference(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: SuggestMeetupPreferencesRequest,
  ) {
    if (
      (body.audioBase64 === undefined) !==
      (body.audioMimeType === undefined)
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'audioBase64 and audioMimeType must be sent together',
      );
    }
    return this.suggestMeetupPreferences.execute(actorId, meetupId, {
      message: body.message,
      suggestionId: body.suggestionId,
      revision: body.revision,
      skipBudget: body.skipBudget,
      expectedCollectionCycle: body.expectedCollectionCycle,
      expectedPreferenceRound: body.expectedPreferenceRound,
      ...(body.audioBase64 && body.audioMimeType
        ? { audio: { data: body.audioBase64, mimeType: body.audioMimeType } }
        : {}),
    });
  }

  @Get(':meetupId/preferences/summary')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Get preferences summary of all participants before suggesting places (pre-check)',
  })
  @ApiOkResponse({ schema: meetupPreferencesSummarySchema })
  getSummary(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
  ) {
    return this.getPreferencesSummary.execute(actorId, meetupId);
  }

  @Put(':meetupId/recommendation-runs/:runId/vote')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Cast or replace your vote for a displayed candidate',
  })
  @ApiBody({ schema: castMeetupVoteSchema })
  @ApiOkResponse({ description: 'Vote recorded or unchanged' })
  castRecommendationVote(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Param('runId', new ParseUUIDPipe()) runId: string,
    @Body() body: CastMeetupVoteRequest,
  ) {
    return this.castVote.execute(
      actorId,
      meetupId,
      runId,
      body.recommendationPlaceId,
    );
  }

  @Post(':meetupId/recommendation-runs/:runId/finalize')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Organizer finalizes a displayed candidate; omitted candidate uses vote winner',
  })
  @ApiBody({ schema: finalizeMeetupSchema })
  @ApiOkResponse({
    description: 'Meetup finalized with runId and selected candidate',
  })
  finalize(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Param('runId', new ParseUUIDPipe()) runId: string,
    @Body() body: FinalizeMeetupRequest,
  ) {
    return this.finalizeMeetup.execute(
      actorId,
      meetupId,
      runId,
      body.recommendationPlaceId,
    );
  }
}
