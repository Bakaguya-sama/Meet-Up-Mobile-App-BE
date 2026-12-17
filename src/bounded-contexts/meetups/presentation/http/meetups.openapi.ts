import type { ApiResponseSchemaHost } from '@nestjs/swagger';

type SchemaObject = ApiResponseSchemaHost['schema'];

const uuid: SchemaObject = { type: 'string', format: 'uuid' };
const date: SchemaObject = { type: 'string', format: 'date-time' };
const nullableDate: SchemaObject = { ...date, nullable: true };
export const meetupTravelModeSchema: SchemaObject = {
  type: 'string',
  enum: ['TWO_WHEELER', 'DRIVE'],
  nullable: true,
  description:
    'Actor-only declared mode. Omit in PUT to keep; null clears. Routing defaults to TWO_WHEELER.',
};
const meetupTravelLimitSchema = {
  type: 'integer' as const,
  minimum: 1,
  maximum: 10800,
  nullable: true,
  description:
    'Actor-only travel limit in seconds. Omit to preserve; null to clear.',
};

export const inviteParticipantsSchema: SchemaObject = {
  type: 'object',
  required: ['inviteeIds'],
  additionalProperties: false,
  properties: {
    inviteeIds: {
      type: 'array',
      minItems: 1,
      uniqueItems: true,
      items: uuid,
      description:
        'Active accepted friends. No product limit on participant count.',
    },
  },
};
export const castMeetupVoteSchema: SchemaObject = {
  type: 'object',
  required: ['recommendationPlaceId'],
  additionalProperties: false,
  properties: { recommendationPlaceId: uuid },
};
export const finalizeMeetupSchema: SchemaObject = {
  type: 'object',
  additionalProperties: false,
  properties: {
    recommendationPlaceId: {
      ...uuid,
      description:
        'Optional explicit organizer choice; omitted selects the vote winner.',
    },
  },
};
export const updateMeetupSchema: SchemaObject = {
  type: 'object',
  additionalProperties: false,
  minProperties: 1,
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 150 },
    description: { type: 'string', maxLength: 1000, nullable: true },
    scheduledAt: {
      ...date,
      description: 'Future time; explicit UTC offset required.',
    },
    invitationDeadlineAt: {
      ...date,
      description:
        'Future time at or before scheduledAt; explicit UTC offset required.',
    },
    voteDeadlineAt: {
      ...nullableDate,
      description:
        'Optional organizer-set voting deadline; null means manual finalization only.',
    },
    searchRadiusM: { type: 'integer', minimum: 100, maximum: 50000 },
    placeType: {
      type: 'string',
      pattern: '^[a-z][a-z0-9_]{0,99}$',
      example: 'cafe',
    },
  },
};
export const directSelectedPlaceSchema: SchemaObject = {
  type: 'object',
  additionalProperties: false,
  required: ['provider', 'placeId'],
  properties: {
    provider: { type: 'string', enum: ['GOOGLE_PLACES'] },
    placeId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,300}$' },
  },
};

const placeSelectionModeSchema: SchemaObject = {
  type: 'string',
  enum: ['RECOMMENDATION', 'DIRECT'],
};

const selectedPlaceSchema: SchemaObject = {
  type: 'object',
  required: ['provider', 'placeId'],
  properties: {
    provider: { type: 'string' },
    placeId: { type: 'string' },
    name: { type: 'string' },
    recommendationPlaceId: uuid,
    canonicalCandidateKey: { type: 'string' },
    providerPlaceId: { type: 'string' },
  },
};

export const createMeetupSchema: SchemaObject = {
  ...updateMeetupSchema,
  required: ['title', 'invitationDeadlineAt', 'inviteeIds'],
  oneOf: [
    {
      required: ['searchRadiusM', 'placeType'],
      properties: {
        placeSelectionMode: { type: 'string', enum: ['RECOMMENDATION'] },
      },
      not: { required: ['selectedPlace'] },
      oneOf: [
        { required: ['scheduledAt'], not: { required: ['timePoll'] } },
        {
          required: ['timePoll', 'preferenceDeadlineAt'],
          not: { required: ['scheduledAt'] },
          properties: {
            timePoll: { type: 'object', not: { required: ['deadlineAt'] } },
          },
        },
      ],
    },
    {
      required: ['placeSelectionMode', 'selectedPlace'],
      properties: { placeSelectionMode: { type: 'string', enum: ['DIRECT'] } },
      not: {
        anyOf: [
          'searchRadiusM',
          'placeType',
          'preferenceDeadlineAt',
          'voteDeadlineAt',
        ].map((field) => ({ required: [field] })),
      },
      oneOf: [
        { required: ['scheduledAt'], not: { required: ['timePoll'] } },
        {
          required: ['timePoll'],
          not: { required: ['scheduledAt'] },
          properties: {
            timePoll: { type: 'object', required: ['deadlineAt'] },
          },
        },
      ],
    },
  ],
  properties: {
    ...updateMeetupSchema.properties,
    ...inviteParticipantsSchema.properties,
    placeSelectionMode: {
      ...placeSelectionModeSchema,
      default: 'RECOMMENDATION',
    },
    selectedPlace: directSelectedPlaceSchema,
    preferenceDeadlineAt: date,
    timePoll: {
      type: 'object',
      additionalProperties: false,
      required: ['options'],
      properties: {
        options: { type: 'array', minItems: 2, items: date },
        deadlineAt: date,
      },
    },
  },
};
export const meetupSummarySchema: SchemaObject = {
  type: 'object',
  properties: {
    preferenceCollectionStatus: {
      type: 'string',
      enum: ['COLLECTING', 'LOCKED'],
    },
    preferenceRound: { type: 'integer', minimum: 1 },
    activeRecommendationRunId: {
      type: 'string',
      format: 'uuid',
      nullable: true,
    },

    ...updateMeetupSchema.properties,
    scheduledAt: nullableDate,
    placeSelectionMode: placeSelectionModeSchema,
    selectedPlace: { ...selectedPlaceSchema, nullable: true },
    searchRadiusM: {
      type: 'integer',
      nullable: true,
      minimum: 100,
      maximum: 50000,
    },
    placeType: { type: 'string', nullable: true },
    scheduleStatus: { type: 'string', enum: ['PENDING'] },
    preferenceDeadlineAt: date,
    preferenceDeadlinePassed: { type: 'boolean' },
    preferenceClosedAt: date,
    scheduleRevision: { type: 'integer', minimum: 0 },
    collectionCycle: { type: 'integer', minimum: 1 },
    id: uuid,
    organizerId: uuid,
    status: {
      type: 'string',
      enum: [
        'draft',
        'inviting',
        'choosing',
        'selected',
        'cancelled',
        'finished',
      ],
    },
    createdAt: date,
    updatedAt: date,
    cancelledAt: nullableDate,
    finishedAt: nullableDate,
    voteDeadlineAt: nullableDate,
    chosenRecommendationPlaceId: { ...uuid, nullable: true },
    chosenRunId: { ...uuid, nullable: true },
    chosenById: { ...uuid, nullable: true },
    chosenAt: nullableDate,
  },
};
export const meetupDetailSchema: SchemaObject = {
  ...meetupSummarySchema,
  properties: {
    ...meetupSummarySchema.properties,
    timePoll: {
      type: 'object',
      required: ['id', 'deadlineAt', 'status', 'options'],
      properties: {
        id: uuid,
        deadlineAt: date,
        status: {
          type: 'string',
          enum: [
            'OPEN',
            'AWAITING_FINALIZATION',
            'FINALIZED',
            'EXPIRED',
            'CLOSED',
          ],
        },
        chosenOptionId: uuid,
        closedAt: date,
        myOptionIds: { type: 'array', items: uuid },
        options: {
          type: 'array',
          items: {
            type: 'object',
            required: ['id', 'scheduledAt'],
            properties: {
              id: uuid,
              scheduledAt: date,
              voteCount: { type: 'integer', minimum: 0 },
            },
          },
        },
      },
    },
    participants: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: uuid,
          userId: uuid,
          invitedById: uuid,
          status: {
            type: 'string',
            enum: ['invited', 'accepted', 'declined', 'left', 'removed'],
          },
          respondedAt: nullableDate,
          joinedAt: nullableDate,
          leftAt: nullableDate,
          maxTravelSeconds: meetupTravelLimitSchema,
          travelMode: meetupTravelModeSchema,
          budgetVnd: {
            type: 'integer',
            minimum: 0,
            maximum: 2147483647,
            nullable: true,
          },
        },
      },
    },
  },
};
export const meetupPageSchema: SchemaObject = {
  type: 'object',
  properties: {
    items: { type: 'array', items: meetupSummarySchema },
    total: { type: 'integer' },
    offset: { type: 'integer' },
    limit: { type: 'integer' },
  },
};

export const meetupHistoryPageSchema: SchemaObject = {
  type: 'object',
  required: ['items', 'total', 'offset', 'limit'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        required: [
          'meetupId',
          'title',
          'placeType',
          'placeSelectionMode',
          'scheduledAt',
          'finishedAt',
          'selectedPlace',
        ],
        properties: {
          meetupId: uuid,
          title: { type: 'string' },
          description: { type: 'string', nullable: true },
          placeType: { type: 'string', example: 'cafe', nullable: true },
          placeSelectionMode: placeSelectionModeSchema,
          scheduledAt: date,
          finishedAt: date,
          selectedPlace: selectedPlaceSchema,
        },
      },
    },
    total: { type: 'integer', minimum: 0 },
    offset: { type: 'integer', minimum: 0 },
    limit: { type: 'integer', minimum: 1, maximum: 100 },
  },
};

export const setMeetupPreferencesBodySchema: SchemaObject = {
  type: 'object',
  required: ['preferences'],
  additionalProperties: false,
  properties: {
    expectedCollectionCycle: { type: 'integer', minimum: 1 },
    expectedPreferenceRound: { type: 'integer', minimum: 1 },
    maxTravelSeconds: meetupTravelLimitSchema,
    travelMode: meetupTravelModeSchema,
    budgetVnd: {
      type: 'integer',
      minimum: 0,
      maximum: 2147483647,
      nullable: true,
    },
    aiSuggestionId: {
      ...uuid,
      description:
        'Server-owned proposal session ID. Pair with aiSuggestionRevision; single-use and expires.',
    },
    aiSuggestionRevision: { type: 'integer', minimum: 0 },
    preferences: {
      type: 'array',
      items: {
        type: 'object',
        required: ['activityTagId', 'level'],
        properties: {
          activityTagId: { type: 'integer', minimum: 1 },
          level: { type: 'string', enum: ['high', 'normal', 'avoid'] },
        },
      },
      description:
        'Complete replacement of selected tags; empty array clears them and restores profile fallback. Missing tags are not counted.',
    },
  },
};

export const meetupMemberPreferenceTagSchema: SchemaObject = {
  type: 'object',
  properties: {
    activityTagId: { type: 'integer' },
    tagCode: { type: 'string' },
    displayName: { type: 'string' },
    level: { type: 'string', enum: ['high', 'normal', 'avoid'] },
    source: {
      type: 'string',
      enum: ['meetup_input', 'profile_fallback'],
      description:
        'meetup_input if chosen for this meetup; profile_fallback if inherited from profile',
    },
    updatedAt: nullableDate,
  },
};

export const meetupMemberPreferenceSchema: SchemaObject = {
  type: 'object',
  properties: {
    meetupId: uuid,
    participantId: uuid,
    userId: uuid,
    maxTravelSeconds: meetupTravelLimitSchema,
    travelMode: meetupTravelModeSchema,
    budgetVnd: {
      type: 'integer',
      minimum: 0,
      maximum: 2147483647,
      nullable: true,
    },
    hasExplicitMeetupPreference: { type: 'boolean' },
    tags: {
      type: 'array',
      items: meetupMemberPreferenceTagSchema,
    },
  },
};

export const meetupPreferencesSummarySchema: SchemaObject = {
  type: 'object',
  properties: {
    meetupId: uuid,
    totalParticipants: { type: 'integer' },
    participants: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          participantId: uuid,
          userId: uuid,
          maxTravelSeconds: meetupTravelLimitSchema,
          travelMode: meetupTravelModeSchema,
          budgetVnd: {
            type: 'integer',
            minimum: 0,
            maximum: 2147483647,
            nullable: true,
          },
          status: {
            type: 'string',
            enum: ['invited', 'accepted', 'declined', 'left', 'removed'],
          },
          hasExplicitMeetupPreference: { type: 'boolean' },
          source: {
            type: 'string',
            enum: ['meetup_input', 'profile_fallback'],
          },
          tags: {
            type: 'array',
            items: meetupMemberPreferenceTagSchema,
          },
        },
      },
    },
  },
};
