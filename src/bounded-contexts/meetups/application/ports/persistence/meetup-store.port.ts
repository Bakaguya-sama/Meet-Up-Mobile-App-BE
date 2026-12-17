import type {
  Meetup,
  MeetupState,
} from '../../../domain/aggregates/meetup.aggregate';

import type {
  PlaceSelectionMode,
  SelectedPlace,
} from '../../../domain/value-objects/selected-place';

export type MeetupHistoryRecord = {
  id: string;
  title: string;
  description: string | null;
  placeType: string | null;
  placeSelectionMode?: PlaceSelectionMode;
  directPlace?: SelectedPlace | null;
  scheduledAt: Date;
  finishedAt: Date;
  chosenRunId: string | null;
  chosenRecommendationPlaceId: string | null;
};

export const MEETUP_STORE = Symbol('MEETUP_STORE');

/**
 * Chat access is deliberately a small cross-context projection.  It keeps
 * chat from depending on meetup persistence entities while making the
 * former-member history rule explicit.
 */
export interface MeetupChatAccessState {
  canSend: boolean;
  /** Undefined for active members; the inclusive upper bound for former members. */
  historyVisibleUntil?: Date;
}

export interface PreferenceConfirmationReceipt {
  actorId: string;
  suggestionId: string;
  payloadHash: string;
  response: import('../../dto/meetup-response.dto').MeetupMemberPreferenceResponseDto;
}
export interface LatestPreferenceConfirmationStore {
  findLatest(
    actorId: string,
    suggestionId?: string,
  ): Promise<PreferenceConfirmationReceipt | null>;
  replaceLatest(receipt: PreferenceConfirmationReceipt): Promise<void>;
}

export interface MeetupLockedWriteContext extends LatestPreferenceConfirmationStore {
  findCollectionStart(requestId: string): Promise<{
    pollId: string;
    collectionCycle: number;
    requestHash: string;
    deadlineAt: Date;
  } | null>;
}

export type VisibleMeetup = MeetupState & {
  timePollVotes?: { myOptionIds: string[]; counts?: Record<string, number> };
};

export interface MeetupStorePort {
  /** Persist aggregate and pending integration deliveries atomically. */
  insert(meetup: Meetup): Promise<void>;
  readPreferenceSnapshot?<T>(work: () => Promise<T>): Promise<T>;
  /** Lock the aggregate root before loading participants; commit events with the mutation. */
  updateLocked(
    id: string,
    change: (
      meetup: Meetup,
      context: MeetupLockedWriteContext,
    ) => void | false | Promise<void | false>,
  ): Promise<MeetupState>;
  findVisible(id: string, actorId: string): Promise<VisibleMeetup | null>;
  findById(id: string): Promise<MeetupState | null>;
  listVisible(input: {
    actorId: string;
    offset: number;
    limit: number;
    query?: string;
    placeTypes?: string[];
  }): Promise<{ items: Omit<MeetupState, 'participants'>[]; total: number }>;
  listFinishedHistory(input: {
    actorId: string;
    offset: number;
    limit: number;
    query?: string;
    placeTypes?: string[];
  }): Promise<{ items: MeetupHistoryRecord[]; total: number }>;
  areAcceptedInActiveMeetup(
    meetupId: string,
    userIds: string[],
  ): Promise<boolean>;
  areAcceptedInMomentMeetup(
    meetupId: string,
    userIds: string[],
  ): Promise<boolean>;
  /** The participant id is the stable foreign key used by recommendation features. */
  findAcceptedParticipantId(
    meetupId: string,
    userId: string,
  ): Promise<string | null>;
  getChatAccess(
    meetupId: string,
    userId: string,
  ): Promise<MeetupChatAccessState | null>;
  listActiveChatRecipientIds(meetupId: string): Promise<string[]>;
}
