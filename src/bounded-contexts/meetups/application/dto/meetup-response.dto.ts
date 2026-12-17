import { type MeetupTravelMode } from '../../domain/value-objects/travel-mode';
import type { VisibleMeetup } from '../ports/persistence/meetup-store.port';
import {
  preferenceResponsesExpired,
  timePollStatus,
} from '../../domain/aggregates/meetup.aggregate';
import type {
  MeetupState,
  ParticipantState,
  ParticipantStatus,
  PreferenceLevel,
  PreferenceSource,
} from '../../domain/aggregates/meetup.aggregate';

export interface MeetupMemberPreferenceTagDto {
  activityTagId: number;
  tagCode: string;
  displayName: string;
  level: PreferenceLevel;
  source: PreferenceSource;
  updatedAt: string | null;
}

export interface MeetupMemberPreferenceResponseDto {
  meetupId: string;
  participantId: string;
  userId: string;
  budgetVnd: number | null;
  maxTravelSeconds?: number | null;
  travelMode?: MeetupTravelMode | null;
  hasExplicitMeetupPreference: boolean;
  tags: MeetupMemberPreferenceTagDto[];
}

export interface ParticipantPreferenceSummaryItemDto {
  participantId: string;
  userId: string;
  budgetVnd?: number | null;
  maxTravelSeconds?: number | null;
  travelMode?: MeetupTravelMode | null;
  status: ParticipantStatus;
  hasExplicitMeetupPreference?: boolean;
  source?: PreferenceSource;
  tags?: MeetupMemberPreferenceTagDto[];
}

export interface MeetupPreferencesSummaryResponseDto {
  meetupId: string;
  totalParticipants: number;
  participants: ParticipantPreferenceSummaryItemDto[];
}

export function toMeetupSummary(state: Omit<MeetupState, 'participants'>) {
  return {
    id: state.id,
    placeSelectionMode: state.placeSelectionMode ?? 'RECOMMENDATION',
    selectedPlace: state.directPlace ?? null,
    organizerId: state.organizerId,
    preferenceCollectionStatus:
      state.preferenceCollectionStatus ?? 'COLLECTING',
    preferenceRound: state.preferenceRound ?? 1,
    scheduleRevision: state.scheduleRevision ?? 0,
    collectionCycle: state.collectionCycle ?? 1,
    activeRecommendationRunId: state.activeRecommendationRunId ?? null,
    title: state.title,
    description: state.description,
    scheduledAt: state.scheduledAt?.toISOString() ?? null,
    ...(state.scheduledAt === null && { scheduleStatus: 'PENDING' as const }),
    ...(state.preferenceDeadlineAt && {
      preferenceDeadlineAt: state.preferenceDeadlineAt.toISOString(),
      preferenceDeadlinePassed: preferenceResponsesExpired(state, new Date()),
    }),
    ...(state.preferenceClosedAt && {
      preferenceClosedAt: state.preferenceClosedAt.toISOString(),
    }),
    invitationDeadlineAt: state.invitationDeadlineAt.toISOString(),
    voteDeadlineAt: state.voteDeadlineAt?.toISOString() ?? null,
    searchRadiusM: state.searchRadiusM,
    placeType: state.placeType,
    status: state.status,
    cancelledAt: state.cancelledAt?.toISOString() ?? null,
    finishedAt: state.finishedAt?.toISOString() ?? null,
    chosenRecommendationPlaceId: state.chosenRecommendationPlaceId,
    chosenRunId: state.chosenRunId,
    chosenById: state.chosenById,
    chosenAt: state.chosenAt?.toISOString() ?? null,
    createdAt: state.createdAt.toISOString(),
    updatedAt: state.updatedAt.toISOString(),
  };
}

export function toMeetupDetail(state: VisibleMeetup, actorId: string) {
  return {
    ...toMeetupSummary(state),
    ...(state.timePoll && {
      timePoll: {
        id: state.timePoll.id,
        deadlineAt: state.timePoll.deadlineAt.toISOString(),
        status: timePollStatus(state.timePoll, state.status, new Date()),
        ...(state.timePoll.closedAt && {
          closedAt: state.timePoll.closedAt.toISOString(),
          chosenOptionId: state.timePoll.chosenOptionId,
        }),
        ...(state.timePollVotes && {
          myOptionIds: state.timePollVotes.myOptionIds,
        }),
        options: state.timePoll.options.map(({ id, scheduledAt }) => ({
          id,
          scheduledAt: scheduledAt.toISOString(),
          ...(state.organizerId === actorId.toLowerCase() &&
            state.timePollVotes?.counts && {
              voteCount: state.timePollVotes.counts[id] ?? 0,
            }),
        })),
      },
    }),
    participants: state.participants.map((participant) =>
      toParticipant(participant, actorId.toLowerCase()),
    ),
  };
}

function toParticipant(state: ParticipantState, actorId: string) {
  return {
    id: state.id,
    userId: state.userId,
    status: state.status,
    invitedById: state.invitedById,
    respondedAt: state.respondedAt?.toISOString() ?? null,
    joinedAt: state.joinedAt?.toISOString() ?? null,
    leftAt: state.leftAt?.toISOString() ?? null,
    ...(state.userId.toLowerCase() === actorId
      ? {
          budgetVnd: state.budgetVnd ?? null,
          ...(state.travelMode != null ? { travelMode: state.travelMode } : {}),
          ...(state.maxTravelSeconds != null
            ? { maxTravelSeconds: state.maxTravelSeconds }
            : {}),
          preferences: (state.preferences ?? []).map((p) => ({
            activityTagId: p.activityTagId,
            level: p.level,
            source: p.source,
            updatedAt: p.updatedAt.toISOString(),
          })),
        }
      : {}),
  };
}
