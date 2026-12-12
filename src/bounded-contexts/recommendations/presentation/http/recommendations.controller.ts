import { IsInt, IsISO8601, Matches, Min, ValidateIf } from 'class-validator';
import { RecommendationRoundService } from '../../application/services/recommendation-round.service';
import {
  Controller,
  Body,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
  type ApiResponseOptions,
} from '@nestjs/swagger';
import { CurrentUser } from '../../../../presentation/http/decorators/current-user.decorator';
import { Roles } from '../../../../presentation/http/decorators/roles.decorator';
import { AccessTokenGuard } from '../../../../presentation/http/guards/access-token.guard';
import { RolesGuard } from '../../../../presentation/http/guards/roles.guard';
import { FindPlaceCandidatesUseCase } from '../../application/use-cases/find-place-candidates.use-case';
import { CreateRecommendationRunRequest } from '../../application/dto/recommendation-run.dto';
import { CreateRecommendationRunUseCase } from '../../application/use-cases/create-recommendation-run.use-case';
import { GetRecommendationRunUseCase } from '../../application/use-cases/get-recommendation-run.use-case';
import { RecordRecommendationFeedbackUseCase } from '../../application/use-cases/record-recommendation-feedback.use-case';
import {
  RecordRecommendationFeedbackRequest,
  RecordRecommendationImpressionRequest,
} from '../../application/dto/recommendation-feedback.dto';
import { ReplayRecommendationRunUseCase } from '../../application/use-cases/replay-recommendation-run.use-case';
import { GetAiExplanationsUseCase } from '../../application/use-cases/get-ai-explanations.use-case';
import { WEATHER_POLICIES } from '../../domain/recommendation-run';

class ReopenPreferenceCollectionRequest {
  @IsInt()
  @Min(1)
  expectedRound: number;

  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsISO8601({ strict: true })
  @Matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/)
  preferenceDeadlineAt?: string;
}

@ApiTags('Recommendations')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
@ApiForbiddenResponse({
  description: 'Only the organizer of an active meetup can search candidates',
})
@UseGuards(AccessTokenGuard, RolesGuard)
@Roles('user')
@Controller('meetups')
export class RecommendationsController {
  constructor(
    private readonly findCandidates: FindPlaceCandidatesUseCase,
    private readonly createRun: CreateRecommendationRunUseCase,
    private readonly getRun: GetRecommendationRunUseCase,
    private readonly feedback: RecordRecommendationFeedbackUseCase,
    private readonly replay: ReplayRecommendationRunUseCase,
    private readonly aiExplanations: GetAiExplanationsUseCase,
    private readonly rounds: RecommendationRoundService,
  ) {}

  @Post(':meetupId/recommendations/candidates')
  @ApiConflictResponse({ description: 'MEETUP_SCHEDULE_REQUIRED' })
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Search Google Places candidates around the server-calculated meetup center',
  })
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['meetupId', 'placeType', 'searchedAround', 'candidates'],
      properties: {
        meetupId: { type: 'string', format: 'uuid' },
        placeType: { type: 'string', example: 'cafe' },
        searchedAround: {
          type: 'object',
          properties: {
            latitude: { type: 'number' },
            longitude: { type: 'number' },
          },
        },
        candidates: {
          type: 'array',
          items: {
            type: 'object',
            required: [
              'providerPlaceId',
              'name',
              'categories',
              'latitude',
              'longitude',
            ],
            properties: {
              providerPlaceId: { type: 'string' },
              name: { type: 'string' },
              categories: { type: 'array', items: { type: 'string' } },
              latitude: { type: 'number' },
              longitude: { type: 'number' },
              formattedAddress: { type: 'string' },
              rating: { type: 'number' },
              openingHours: {
                type: 'object',
                properties: { openNow: { type: 'boolean' } },
              },
            },
          },
        },
      },
    },
  })
  find(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
  ) {
    return this.findCandidates.execute(actorId, meetupId);
  }

  @Post(':meetupId/preference-collection/reopen')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['expectedRound'],
      properties: {
        expectedRound: { type: 'integer', minimum: 1 },
        preferenceDeadlineAt: { type: 'string', format: 'date-time' },
      },
    },
  })
  @ApiOkResponse({
    description: 'Current collection state',
    schema: {
      type: 'object',
      properties: {
        meetupId: { type: 'string', format: 'uuid' },
        preferenceRound: { type: 'integer' },
        scheduleRevision: { type: 'integer', minimum: 0 },
        collectionCycle: { type: 'integer', minimum: 1 },
        preferenceDeadlineAt: { type: 'string', format: 'date-time' },
        preferenceClosedAt: { type: 'string', format: 'date-time' },
        preferenceCollectionStatus: {
          type: 'string',
          enum: ['COLLECTING', 'LOCKED'],
        },
        activeRecommendationRunId: {
          type: 'string',
          format: 'uuid',
          nullable: true,
        },
      },
    },
  })
  @ApiConflictResponse({
    description:
      'RECOMMENDATION_RUN_IN_PROGRESS, PREFERENCE_ROUND_MISMATCH or MEETUP_NOT_EDITABLE',
  })
  reopen(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Body() body: ReopenPreferenceCollectionRequest,
  ) {
    return this.rounds.reopen(
      actorId.toLowerCase(),
      meetupId.toLowerCase(),
      body.expectedRound,
      body.preferenceDeadlineAt
        ? new Date(body.preferenceDeadlineAt)
        : undefined,
    );
  }

  @Post(':meetupId/recommendation-runs')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Create an idempotent synchronous recommendation run',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description: 'UUID retained with the same request payload for retry',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['topK', 'filters'],
      properties: {
        refresh: {
          type: 'boolean',
          description:
            'Explicitly update the suggestion using already closed preferences',
        },
        expectedScheduleRevision: { type: 'integer', minimum: 0 },
        expectedCollectionCycle: { type: 'integer', minimum: 1 },
        expectedPreferenceRound: { type: 'integer', minimum: 1 },
        categoryMode: {
          type: 'string',
          enum: ['group_preferences'],
          description:
            'Infer groups from the accepted preference snapshot. Omit to use organizer filters.',
        },
        requestId: { type: 'string', format: 'uuid' },
        topK: { type: 'integer', minimum: 1, maximum: 5 },
        filters: {
          type: 'object',
          required: ['openingFilter', 'radiusMeters'],
          properties: {
            categories: {
              type: 'array',
              minItems: 1,
              maxItems: 3,
              uniqueItems: true,
              items: {
                type: 'string',
                enum: ['restaurant', 'cafe', 'movie_theater', 'park', 'bar'],
              },
              description:
                'Required in legacy mode, forbidden in group_preferences. Matches actual place types using the current taxonomy.',
            },
            openingFilter: {
              type: 'string',
              enum: ['ANY', 'OPEN_AT_REQUEST_TIME', 'OPEN_AT_SCHEDULED_TIME'],
            },
            weatherPolicy: {
              type: 'string',
              enum: [...WEATHER_POLICIES],
              default: 'WARN_ONLY',
            },
            radiusMeters: {
              type: 'integer',
              minimum: 1,
              maximum: 10000,
              description:
                'Fixed radius with the default medoid policy. Initial radius with adaptive group search.',
            },
          },
        },
      },
    },
  })
  @ApiConflictResponse({
    description:
      'MEETUP_SCHEDULE_REQUIRED, MEETUP_SCHEDULE_REVISION_MISMATCH, MEETUP_COLLECTION_CYCLE_MISMATCH, PREFERENCE_ROUND_MISMATCH, PREFERENCE_COLLECTION_OPEN, PREFERENCE_COLLECTION_CLOSED, MEETUP_VOTING_CLOSED, RECOMMENDATION_RUN_IN_PROGRESS, RECOMMENDATION_STALE_CONTEXT or IDEMPOTENCY_KEY_REUSED',
  })
  @ApiOkResponse({
    description:
      'Completed run or persisted RUNNING, COMPLETED or FAILED run for an exact retry',
    schema: recommendationRunSchema(),
  })
  create(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() body: CreateRecommendationRunRequest,
  ) {
    return this.createRun.execute(actorId, meetupId, {
      ...body,
      requestId: idempotencyKey ?? body.requestId,
    });
  }

  @Get(':meetupId/recommendation-runs/:runId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Get a persisted recommendation run snapshot' })
  @ApiOkResponse({
    description: 'Persisted recommendation run snapshot with freshness status',
    schema: recommendationRunSchema(),
  })
  get(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Param('runId', new ParseUUIDPipe()) runId: string,
  ) {
    return this.getRun.execute(actorId, meetupId, runId);
  }

  @Post(':meetupId/recommendation-runs/:runId/impressions')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Record one idempotent displayed recommendation item',
  })
  impression(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Param('runId', new ParseUUIDPipe()) runId: string,
    @Body() body: RecordRecommendationImpressionRequest,
  ) {
    return this.feedback.impression(actorId, meetupId, runId, body);
  }

  @Post(':meetupId/recommendation-runs/:runId/feedback-events')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Record an idempotent post-display recommendation event',
  })
  feedbackEvent(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Param('runId', new ParseUUIDPipe()) runId: string,
    @Body() body: RecordRecommendationFeedbackRequest,
  ) {
    return this.feedback.feedback(actorId, meetupId, runId, body);
  }

  @Post(':meetupId/recommendation-runs/:runId/replay')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Verify an immutable full recommendation snapshot without providers',
  })
  replayRun(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Param('runId', new ParseUUIDPipe()) runId: string,
  ) {
    return this.replay.execute(actorId, meetupId, runId);
  }

  @Get(':meetupId/recommendation-runs/:runId/ai-explanations')
  @Header('Cache-Control', 'private, no-store')
  @ApiOperation({
    summary:
      'Get privacy-safe AI wording or deterministic fallback for a completed run',
  })
  @ApiQuery({ name: 'language', required: false, enum: ['vi', 'en'] })
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['runId', 'items'],
      properties: {
        runId: { type: 'string', format: 'uuid' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            required: ['rank', 'canonicalCandidateKey', 'explanation'],
            properties: {
              rank: { type: 'integer', minimum: 1 },
              canonicalCandidateKey: { type: 'string' },
              explanation: {
                type: 'object',
                required: ['text', 'factKeys', 'source'],
                properties: {
                  text: { type: 'string', maxLength: 1500 },
                  factKeys: { type: 'array', items: { type: 'string' } },
                  source: {
                    type: 'string',
                    enum: ['ai', 'rule_fallback'],
                  },
                },
              },
            },
          },
        },
      },
    },
  })
  getAiExplanations(
    @CurrentUser('id') actorId: string,
    @Param('meetupId', new ParseUUIDPipe()) meetupId: string,
    @Param('runId', new ParseUUIDPipe()) runId: string,
    @Query('language') language?: string,
    @Query('locale') locale?: string,
    @Headers('accept-language') acceptLanguage?: string,
  ) {
    return this.aiExplanations.execute(
      actorId,
      meetupId,
      runId,
      language ?? locale ?? acceptLanguage,
    );
  }
}

function recommendationRunSchema(): Extract<
  ApiResponseOptions,
  { schema: unknown }
>['schema'] {
  return {
    type: 'object',
    required: [
      'id',
      'meetupId',
      'requestId',
      'status',
      'preferenceRound',
      'failureCode',
      'requestedAt',
      'scheduledAtSnapshot',
      'openingFilter',
      'openingEvaluatorVersion',
      'routingPreferenceRequested',
      'routingPreferenceEffective',
      'weatherPolicyRequested',
      'weatherPolicyEffective',
      'contextStatus',
      'results',
    ],
    properties: {
      id: { type: 'string', format: 'uuid' },
      meetupId: { type: 'string', format: 'uuid' },
      requestId: { type: 'string', format: 'uuid' },
      status: { type: 'string', enum: ['RUNNING', 'COMPLETED', 'FAILED'] },
      preferenceRound: { type: 'integer', nullable: true, minimum: 1 },
      failureCode: { type: 'string', nullable: true },
      searchRadius: {
        type: 'object',
        description:
          'Average-center search only. Effective radius and expansion count are available on completion.',
        required: ['searchPolicyVersion', 'initialSearchRadiusMeters'],
        properties: {
          searchPolicyVersion: { type: 'string', example: 'average-radius-v1' },
          initialSearchRadiusMeters: { type: 'integer', example: 2000 },
          effectiveSearchRadiusMeters: { type: 'integer', example: 3000 },
          radiusExpansionCount: { type: 'integer', minimum: 0, maximum: 2 },
        },
      },
      requestedAt: { type: 'string', format: 'date-time' },
      scheduledAtSnapshot: { type: 'string', format: 'date-time' },
      scheduleRevisionSnapshot: { type: 'integer', minimum: 0, nullable: true },
      collectionCycleSnapshot: { type: 'integer', minimum: 1, nullable: true },
      openingFilter: {
        type: 'string',
        enum: ['ANY', 'OPEN_AT_REQUEST_TIME', 'OPEN_AT_SCHEDULED_TIME'],
      },
      openingEvaluatorVersion: { type: 'string' },
      providerMappingVersion: { type: 'string' },
      featureSchemaVersion: { type: 'string' },
      routingPreferenceRequested: {
        type: 'string',
        enum: ['TRAFFIC_UNAWARE', 'TRAFFIC_AWARE'],
      },
      routingPreferenceEffective: {
        type: 'string',
        enum: ['TRAFFIC_UNAWARE', 'TRAFFIC_AWARE'],
      },
      weatherPolicyRequested: {
        type: 'string',
        enum: [...WEATHER_POLICIES],
      },
      weatherPolicyEffective: {
        type: 'string',
        enum: [...WEATHER_POLICIES],
      },
      contextStatus: {
        type: 'string',
        enum: ['CURRENT_CONTEXT', 'STALE_CONTEXT'],
      },
      warnings: { type: 'array', items: { type: 'string' } },
      myVoteRecommendationPlaceId: {
        type: 'string',
        format: 'uuid',
        nullable: true,
      },
      results: {
        type: 'array',
        items: {
          type: 'object',
          required: [
            'recommendationPlaceId',
            'rank',
            'avgEtaSeconds',
            'maxEtaSeconds',
            'candidate',
            'memberEtas',
            'viewerFeature',
            'explanation',
          ],
          properties: {
            recommendationPlaceId: { type: 'string', format: 'uuid' },
            voteCount: { type: 'integer', minimum: 0 },
            rank: { type: 'integer' },
            avgEtaSeconds: { type: 'number' },
            maxEtaSeconds: { type: 'number' },
            etaRangeSeconds: { type: 'number' },
            scheduledOpeningStatus: {
              type: 'string',
              enum: ['OPEN', 'CLOSED', 'UNKNOWN'],
              nullable: true,
            },
            openingEvidence: { type: 'object', nullable: true },
            candidate: {
              type: 'object',
              required: [
                'canonicalCandidateKey',
                'providerPlaceId',
                'name',
                'latitude',
                'longitude',
              ],
              properties: {
                canonicalCandidateKey: { type: 'string' },
                providerPlaceId: { type: 'string' },
                name: { type: 'string' },
                latitude: { type: 'number' },
                longitude: { type: 'number' },
              },
            },
            memberEtas: {
              type: 'array',
              items: {
                type: 'object',
                required: ['participantId', 'etaSeconds'],
                properties: {
                  participantId: { type: 'string', format: 'uuid' },
                  etaSeconds: { type: 'number' },
                },
              },
            },
            weatherWarning: {
              type: 'object',
              required: ['code', 'forecastWindow'],
              properties: {
                code: { type: 'string', enum: ['POSSIBLE_RAIN'] },
                forecastWindow: {
                  type: 'object',
                  required: ['startsAt', 'endsAt'],
                  properties: {
                    startsAt: { type: 'string', format: 'date-time' },
                    endsAt: { type: 'string', format: 'date-time' },
                  },
                },
              },
            },
            viewerFeature: {
              type: 'object',
              nullable: true,
              properties: {
                participantId: { type: 'string', format: 'uuid' },
                matchedTags: {
                  type: 'array',
                  items: {
                    type: 'object',
                    required: ['tagCode', 'level', 'weight'],
                    properties: {
                      tagCode: { type: 'string' },
                      level: {
                        type: 'string',
                        enum: ['high', 'normal', 'avoid'],
                      },
                      weight: { type: 'number' },
                    },
                  },
                },
                travelUtility: { type: 'number' },
                preferenceUtility: { type: 'number' },
                placeQualityUtility: { type: 'number' },
                memberUtility: { type: 'number' },
              },
            },
            explanation: {
              type: 'object',
              required: ['summaryCode', 'facts', 'warnings'],
              properties: {
                summaryCode: { type: 'string' },
                facts: {
                  type: 'array',
                  items: {
                    type: 'object',
                    required: ['key', 'value', 'source'],
                    properties: {
                      key: { type: 'string' },
                      value: {
                        oneOf: [{ type: 'string' }, { type: 'number' }],
                      },
                      unit: {
                        type: 'string',
                        enum: [
                          'SECOND',
                          'METER',
                          'UTILITY_0_1',
                          'PROBABILITY_0_1',
                          'COUNT',
                        ],
                      },
                      source: {
                        type: 'string',
                        enum: ['ROUTES', 'PLACES', 'WEATHER', 'ENGINE'],
                      },
                    },
                  },
                },
                warnings: { type: 'array', items: { type: 'string' } },
              },
            },
          },
        },
      },
    },
  };
}
