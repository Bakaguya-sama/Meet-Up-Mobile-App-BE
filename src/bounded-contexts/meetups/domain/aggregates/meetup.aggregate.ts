import {
  assertDirectPlace,
  assertRecommendationMode,
  type PlaceSelectionMode,
  type SelectedPlace,
} from '../value-objects/selected-place';
import {
  isMeetupTravelMode,
  type MeetupTravelMode,
} from '../value-objects/travel-mode';
import { MAX_TRAVEL_SECONDS } from '../value-objects/travel-limit';
import { randomUUID } from 'node:crypto';
import { MeetupError } from '../errors/meetup.error';

export const MEETUP_STATUSES = [
  'draft',
  'inviting',
  'choosing',
  'selected',
  'cancelled',
  'finished',
] as const;
export const PARTICIPANT_STATUSES = [
  'invited',
  'accepted',
  'declined',
  'left',
  'removed',
] as const;
export type MeetupStatus = (typeof MEETUP_STATUSES)[number];
export type ParticipantStatus = (typeof PARTICIPANT_STATUSES)[number];
export type RecommendationMode = 'balanced';
export type PreferenceLevel = 'high' | 'normal' | 'avoid';
export type PreferenceSource = 'meetup_input' | 'profile_fallback';

export interface ParticipantPreferenceState {
  activityTagId: number;
  level: PreferenceLevel;
  source: PreferenceSource;
  updatedAt: Date;
}

export interface ParticipantState {
  id: string;
  userId: string;
  status: ParticipantStatus;
  invitedById: string;
  respondedAt: Date | null;
  joinedAt: Date | null;
  leftAt: Date | null;
  budgetVnd?: number | null;
  maxTravelSeconds?: number | null;
  travelMode?: MeetupTravelMode | null;
  latestPreferenceConfirmationId?: string;
  preferences?: ParticipantPreferenceState[];
}

export interface MeetupDetails {
  title: string;
  description: string | null;
  scheduledAt: Date | null;
  invitationDeadlineAt: Date;
  voteDeadlineAt?: Date | null;
  searchRadiusM: number | null;
  placeType: string | null;
  placeSelectionMode?: PlaceSelectionMode;
  directPlace?: SelectedPlace | null;
  recommendationMode: RecommendationMode;
}

export function acceptedMembershipKey(
  participants: readonly ParticipantState[],
): string {
  return JSON.stringify(
    participants
      .filter((participant) => participant.status === 'accepted')
      .sort((left, right) => left.id.localeCompare(right.id))
      .map((participant) => [
        participant.id,
        participant.joinedAt?.toISOString() ?? null,
      ]),
  );
}

export type PreferenceCollectionStatus = 'COLLECTING' | 'LOCKED';

export interface MeetupTimePoll {
  collectionStart?: { requestId: string; requestHash: string };
  id: string;
  deadlineAt: Date;
  closedAt?: Date | null;
  chosenOptionId?: string | null;
  finalizationRequestHash?: string | null;
  options: Array<{ id: string; scheduledAt: Date }>;
}

export function timePollStatus(
  poll: MeetupTimePoll,
  status: MeetupStatus,
  now: Date,
) {
  if (poll.closedAt) return 'FINALIZED' as const;
  if (status !== 'inviting' && status !== 'choosing') return 'CLOSED' as const;
  if (now < poll.deadlineAt) return 'OPEN' as const;
  return poll.options.some((option) => option.scheduledAt > now)
    ? ('AWAITING_FINALIZATION' as const)
    : ('EXPIRED' as const);
}

export interface TimePollDecision {
  optionId: string;
  invitationDeadlineAt?: Date;
  voteDeadlineAt?: Date | null;
  requestHash: string;
}

interface TimePollVoteReplacement {
  pollId: string;
  participantId: string;
  optionIds: string[];
}

export function preferenceResponsesExpired(
  state: Pick<MeetupState, 'preferenceDeadlineAt'>,
  now: Date,
): boolean {
  return (
    state.preferenceDeadlineAt != null && now >= state.preferenceDeadlineAt
  );
}

export interface MeetupState extends MeetupDetails {
  scheduleRevision?: number;
  collectionCycle?: number;
  preferenceDeadlineAt?: Date | null;
  preferenceClosedAt?: Date | null;
  timePoll?: MeetupTimePoll;
  preferenceCollectionStatus?: PreferenceCollectionStatus;
  preferenceRound?: number;
  activeRecommendationRunId?: string | null;
  id: string;
  organizerId: string;
  status: MeetupStatus;
  voteDeadlineAt: Date | null;
  chosenRecommendationPlaceId: string | null;
  chosenRunId: string | null;
  chosenById: string | null;
  chosenAt: Date | null;
  cancelledAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  participants: ParticipantState[];
}

export type MeetupEvent = {
  name:
    | 'MeetupCreated'
    | 'MeetupUpdated'
    | 'MeetupTimeConfirmed'
    | 'MeetupScheduleChanged'
    | 'MeetupCancelled'
    | 'MeetupFinished'
    | 'MeetupFinalized'
    | 'MeetupMemberChanged'
    | 'PreferenceUpdated'
    | 'PreferenceCollectionChanged';
  meetupId: string;
  occurredAt: Date;
  recipientIds: string[];
  userId?: string;
  membershipStatus?: ParticipantStatus;
  participantId?: string;
  runId?: string;
  placeId?: string;
  canonicalCandidateKey?: string;
};

/** BR-02/07/19, UC-05/06. All participant mutations belong to this aggregate. */
export class Meetup {
  private readonly events: MeetupEvent[] = [];
  private timePollVoteReplacement?: TimePollVoteReplacement;

  private constructor(private readonly state: MeetupState) {}

  static create(
    input: MeetupDetails & {
      id: string;
      organizerId: string;
      organizerParticipantId: string;
      preferenceDeadlineAt?: Date;
      timePoll?: MeetupTimePoll;
      invitees: { id: string; userId: string }[];
    },
    now: Date,
  ): Meetup {
    const details = validateDetails(input, now);
    const { preferenceDeadlineAt, timePoll } = input;
    if (details.placeSelectionMode === 'DIRECT' && preferenceDeadlineAt) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Direct meetups do not collect preferences',
      );
    }
    if ((details.scheduledAt === null) !== (timePoll !== undefined)) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Choose a fixed schedule or a time poll',
      );
    }
    if (timePoll) {
      validateTimePoll(
        timePoll,
        details.placeSelectionMode === 'DIRECT'
          ? timePoll.deadlineAt
          : preferenceDeadlineAt,
        now,
      );
    } else if (preferenceDeadlineAt && details.scheduledAt) {
      validatePreferenceDeadline(
        preferenceDeadlineAt,
        now,
        details.scheduledAt.getTime(),
      );
    }
    if (details.voteDeadlineAt && details.voteDeadlineAt <= now) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Vote deadline must be a valid future time',
      );
    }
    validateInvitees(
      input.organizerId,
      input.invitees.map((p) => p.userId),
    );
    const meetup = new Meetup({
      ...details,
      id: input.id,
      organizerId: input.organizerId,
      status: 'inviting',
      preferenceCollectionStatus: 'COLLECTING',
      preferenceRound: 1,
      preferenceDeadlineAt: preferenceDeadlineAt ?? null,
      timePoll: timePoll && {
        ...timePoll,
        options: [...timePoll.options].sort(
          (left, right) =>
            left.scheduledAt.getTime() - right.scheduledAt.getTime(),
        ),
      },
      activeRecommendationRunId: null,
      voteDeadlineAt: details.voteDeadlineAt ?? null,
      chosenRecommendationPlaceId: null,
      chosenRunId: null,
      chosenById: null,
      chosenAt: null,
      cancelledAt: null,
      finishedAt: null,
      createdAt: new Date(now),
      updatedAt: new Date(now),
      participants: [
        {
          id: input.organizerParticipantId,
          userId: input.organizerId,
          status: 'accepted',
          invitedById: input.organizerId,
          respondedAt: new Date(now),
          joinedAt: new Date(now),
          leftAt: null,
          budgetVnd: null,
          preferences: [],
        },
        ...input.invitees.map((p): ParticipantState => ({
          ...p,
          status: 'invited',
          invitedById: input.organizerId,
          respondedAt: null,
          joinedAt: null,
          leftAt: null,
          budgetVnd: null,
          preferences: [],
        })),
      ],
    });
    meetup.record(
      'MeetupCreated',
      now,
      input.invitees.map((p) => p.userId),
    );
    return meetup;
  }

  static reconstitute(state: MeetupState): Meetup {
    return new Meetup({
      ...structuredClone(state),
      participants: state.participants.map((p) => ({
        ...p,
        preferences: p.preferences
          ? p.preferences.map((pref) => ({ ...pref }))
          : [],
      })),
    });
  }

  snapshot(): MeetupState {
    const state = structuredClone(this.state);
    return {
      ...state,
      participants: state.participants.map((p) => ({
        ...p,
        preferences: p.preferences
          ? p.preferences.map((pref) => ({ ...pref }))
          : [],
      })),
    };
  }
  pendingEvents(): MeetupEvent[] {
    return structuredClone(this.events);
  }

  assertVisible(actorId: string): void {
    if (
      !this.state.participants.some(
        (p) =>
          p.userId === actorId &&
          (p.status === 'accepted' || p.status === 'invited'),
      )
    ) {
      throw new MeetupError('MEETUP_NOT_FOUND', 'Meetup not found');
    }
  }

  assertOrganizer(actorId: string): void {
    this.assertVisible(actorId);
    if (actorId !== this.state.organizerId)
      throw new MeetupError(
        'MEETUP_FORBIDDEN',
        'Only the organizer can perform this action',
      );
  }

  update(
    actorId: string,
    patch: Partial<Omit<MeetupDetails, 'placeSelectionMode' | 'directPlace'>>,
    now: Date,
  ): void {
    this.assertOrganizer(actorId);
    this.assertEditable();
    this.assertInvitationOpen(now);
    if (
      patch.voteDeadlineAt &&
      (!Number.isFinite(patch.voteDeadlineAt.getTime()) ||
        patch.voteDeadlineAt <= now)
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Vote deadline must be a valid future time',
      );
    }
    if (patch.scheduledAt !== undefined && this.state.scheduledAt === null) {
      throw new MeetupError(
        'MEETUP_SCHEDULE_REQUIRED',
        'Confirm the meetup time through the time poll',
      );
    }
    if (patch.scheduledAt !== undefined && this.state.timePoll?.closedAt) {
      throw new MeetupError(
        'MEETUP_INVALID_TRANSITION',
        'A confirmed poll time cannot be edited through meetup details',
      );
    }
    if (
      patch.scheduledAt &&
      this.state.preferenceDeadlineAt &&
      patch.scheduledAt <= this.state.preferenceDeadlineAt
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'The meetup time must follow the preference deadline',
      );
    }
    const details = validateDetails({ ...this.state, ...patch }, now);
    const scheduleChanged =
      details.scheduledAt?.getTime() !== this.state.scheduledAt?.getTime();
    if (scheduleChanged) this.advanceScheduleRevision();
    Object.assign(this.state, details);
    this.record('MeetupUpdated', now);
    if (scheduleChanged) this.record('MeetupScheduleChanged', now);
  }

  assertScheduleRevision(expected: number | undefined): void {
    if (expected !== (this.state.scheduleRevision ?? 0)) {
      throw new MeetupError(
        'MEETUP_SCHEDULE_REVISION_MISMATCH',
        'Refresh the current meetup schedule',
      );
    }
  }

  assertCollectionCycle(
    expected?: number,
    expectedRound?: number,
    requireRound = false,
  ): void {
    assertMeetupCollection(this.state, expected, expectedRound, requireRound);
  }

  changeSchedule(
    actorId: string,
    expectedRevision: number,
    scheduledAt: Date,
    deadlines: Pick<
      TimePollDecision,
      'invitationDeadlineAt' | 'voteDeadlineAt'
    >,
    now: Date,
  ): boolean {
    this.assertOrganizer(actorId);
    this.assertEditable();
    if (!this.state.scheduledAt)
      throw new MeetupError(
        'MEETUP_SCHEDULE_REQUIRED',
        'Confirm the time poll first',
      );
    const sameTime = this.state.scheduledAt.getTime() === scheduledAt.getTime();
    const sameInvitation =
      deadlines.invitationDeadlineAt === undefined ||
      deadlines.invitationDeadlineAt.getTime() ===
        this.state.invitationDeadlineAt.getTime();
    const sameVote =
      deadlines.voteDeadlineAt === undefined ||
      deadlines.voteDeadlineAt?.getTime() ===
        this.state.voteDeadlineAt?.getTime();
    if (sameTime && sameInvitation && sameVote) return false;
    this.assertScheduleRevision(expectedRevision);
    if (
      !Number.isFinite(scheduledAt.getTime()) ||
      scheduledAt <= now ||
      (this.state.preferenceDeadlineAt &&
        this.state.preferenceDeadlineAt >= scheduledAt)
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Choose a future meeting time after the preference deadline',
      );
    }
    this.applySchedule(scheduledAt, deadlines, now);
    this.record('MeetupUpdated', now);
    if (!sameTime) this.record('MeetupScheduleChanged', now);
    return true;
  }

  startNewCollection(
    actorId: string,
    expectedRevision: number,
    poll: MeetupTimePoll,
    now: Date,
  ): void {
    assertRecommendationMode(this.state.placeSelectionMode);
    this.assertOrganizer(actorId);
    this.assertEditable();
    this.assertScheduleRevision(expectedRevision);
    if (!this.state.scheduledAt)
      throw new MeetupError(
        'MEETUP_SCHEDULE_REQUIRED',
        'Confirm the current time poll first',
      );
    validateTimePoll(poll, poll.deadlineAt, now);
    this.state.collectionCycle = (this.state.collectionCycle ?? 1) + 1;
    this.advanceScheduleRevision();
    this.state.scheduledAt = null;
    this.state.timePoll = poll;
    this.state.preferenceDeadlineAt = new Date(poll.deadlineAt);
    this.state.preferenceClosedAt = null;
    this.state.preferenceRound = (this.state.preferenceRound ?? 1) + 1;
    this.state.activeRecommendationRunId = null;
    this.state.preferenceCollectionStatus = 'COLLECTING';
    for (const participant of this.state.participants) {
      participant.preferences = [];
      participant.budgetVnd = null;
      participant.maxTravelSeconds = null;
      participant.travelMode = null;
      delete participant.latestPreferenceConfirmationId;
    }
    this.record('PreferenceCollectionChanged', now);
  }

  private advanceScheduleRevision(): void {
    this.state.scheduleRevision = (this.state.scheduleRevision ?? 0) + 1;
  }

  assertCanInvite(actorId: string, userIds: string[], now: Date): void {
    this.assertOrganizer(actorId);
    this.assertEditable();
    this.assertInvitationOpen(now);
    validateInvitees(this.state.organizerId, userIds);
    const current = new Map(
      this.state.participants.map((p) => [p.userId, p.status]),
    );
    if (
      userIds.some((id) =>
        ['accepted', 'invited'].includes(current.get(id) ?? ''),
      )
    ) {
      throw new MeetupError(
        'MEETUP_MEMBER_CONFLICT',
        'A user is already invited or participating',
      );
    }
  }

  assertCanCreateInviteLink(actorId: string, expiresAt: Date, now: Date): void {
    this.assertOrganizer(actorId);
    this.assertEditable();
    this.assertInvitationOpen(now);
    if (
      !Number.isFinite(expiresAt.getTime()) ||
      expiresAt <= now ||
      expiresAt > this.state.invitationDeadlineAt
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Invite link expiry must be in the future and at or before the invitation deadline',
      );
    }
  }

  acceptViaInviteLink(actorId: string, now: Date): boolean {
    const normalizedActorId = actorId.toLowerCase();
    const existing = this.state.participants.find(
      (participant) => participant.userId === normalizedActorId,
    );
    if (existing?.status === 'accepted') return false;

    this.assertEditable();
    this.assertInvitationOpen(now);
    if (existing && existing.status !== 'invited') {
      throw new MeetupError(
        'MEETUP_MEMBER_CONFLICT',
        'This account cannot join this meetup through an invite link',
      );
    }

    const participant: ParticipantState = existing ?? {
      id: randomUUID(),
      userId: normalizedActorId,
      status: 'accepted',
      invitedById: this.state.organizerId,
      respondedAt: new Date(now),
      joinedAt: new Date(now),
      leftAt: null,
      budgetVnd: null,
      preferences: [],
    };
    participant.status = 'accepted';
    participant.respondedAt = new Date(now);
    participant.joinedAt = new Date(now);
    participant.leftAt = null;
    this.state.participants.push(...(existing ? [] : [participant]));
    this.recordMember(participant, now);
    return true;
  }

  invite(
    actorId: string,
    invitees: { id: string; userId: string }[],
    now: Date,
  ): void {
    this.assertCanInvite(
      actorId,
      invitees.map((p) => p.userId),
      now,
    );
    const current = new Map(this.state.participants.map((p) => [p.userId, p]));
    for (const invitee of invitees) {
      const previous = current.get(invitee.userId);
      const participant: ParticipantState = {
        id: previous?.id ?? invitee.id,
        userId: invitee.userId,
        status: 'invited',
        invitedById: actorId,
        respondedAt: null,
        joinedAt: null,
        leftAt: null,
        budgetVnd: previous?.budgetVnd ?? null,
        maxTravelSeconds: previous?.maxTravelSeconds ?? null,
        travelMode: previous?.travelMode ?? null,
      };
      if (previous) Object.assign(previous, participant);
      else this.state.participants.push(participant);
      this.recordMember(participant, now);
    }
  }

  respond(actorId: string, decision: 'accepted' | 'declined', now: Date): void {
    this.assertVisible(actorId);
    this.assertEditable();
    this.assertInvitationOpen(now);
    const participant = this.state.participants.find(
      (p) => p.userId === actorId,
    )!;
    if (participant.status !== 'invited')
      throw new MeetupError(
        'MEETUP_MEMBER_CONFLICT',
        'Only a pending invitation can be answered',
      );
    participant.status = decision;
    participant.respondedAt = new Date(now);
    participant.joinedAt = decision === 'accepted' ? new Date(now) : null;
    this.recordMember(participant, now);
  }

  leave(actorId: string, now: Date): boolean {
    if (actorId === this.state.organizerId)
      throw new MeetupError(
        'MEETUP_FORBIDDEN',
        'The organizer must cancel instead of leaving',
      );
    const participant = this.state.participants.find(
      (p) => p.userId === actorId,
    );
    if (participant?.status === 'left') return false;
    this.assertVisible(actorId);
    // Retried leave requests remain successful even if the meetup was closed
    // after the original request committed.
    if (!participant)
      throw new MeetupError('MEETUP_NOT_FOUND', 'Meetup not found');
    if (!['inviting', 'choosing', 'selected'].includes(this.state.status))
      throw new MeetupError(
        'MEETUP_NOT_EDITABLE',
        'Members can only leave an open meetup',
      );
    if (participant.status !== 'accepted')
      throw new MeetupError(
        'MEETUP_MEMBER_CONFLICT',
        'Only an accepted participant can leave',
      );
    participant.status = 'left';
    participant.leftAt = new Date(now);
    this.recordMember(participant, now);
    return true;
  }

  remove(actorId: string, userId: string, now: Date): void {
    this.assertOrganizer(actorId);
    this.assertEditable();
    this.assertInvitationOpen(now);
    if (userId === this.state.organizerId)
      throw new MeetupError(
        'MEETUP_FORBIDDEN',
        'The organizer cannot be removed',
      );
    const participant = this.state.participants.find(
      (p) => p.userId === userId,
    );
    if (!participant || !['invited', 'accepted'].includes(participant.status))
      throw new MeetupError(
        'MEETUP_MEMBER_CONFLICT',
        'Participant is not invited or accepted',
      );
    participant.status = 'removed';
    participant.leftAt = new Date(now);
    this.recordMember(participant, now);
  }

  cancel(actorId: string, now: Date): void {
    this.assertOrganizer(actorId);
    if (['cancelled', 'finished'].includes(this.state.status))
      throw new MeetupError(
        'MEETUP_INVALID_TRANSITION',
        'Meetup is already closed',
      );
    this.state.status = 'cancelled';
    this.state.cancelledAt = new Date(now);
    this.record('MeetupCancelled', now);
  }

  finish(actorId: string, now: Date): void {
    this.assertOrganizer(actorId);
    if (
      this.state.status !== 'selected' ||
      !this.state.scheduledAt ||
      now < this.state.scheduledAt
    )
      throw new MeetupError(
        'MEETUP_INVALID_TRANSITION',
        'Only a finalized meetup that has started can finish',
      );
    this.state.status = 'finished';
    this.state.finishedAt = new Date(now);
    this.record('MeetupFinished', now);
  }

  assertCanVote(actorId: string, runScheduledAt: Date, now: Date): string {
    assertRecommendationMode(this.state.placeSelectionMode);
    this.assertVisible(actorId);
    const participant = this.state.participants.find(
      (item) => item.userId === actorId && item.status === 'accepted',
    );
    if (!participant) {
      throw new MeetupError(
        'MEETUP_FORBIDDEN',
        'Only accepted meetup members can vote',
      );
    }
    if (!['inviting', 'choosing'].includes(this.state.status)) {
      throw new MeetupError(
        'MEETUP_NOT_EDITABLE',
        'Voting is only available before the meetup is finalized',
      );
    }
    this.assertRecommendationContext(runScheduledAt);
    if (this.state.voteDeadlineAt && now >= this.state.voteDeadlineAt) {
      throw new MeetupError('MEETUP_VOTING_CLOSED', 'Voting deadline passed');
    }
    return participant.id;
  }

  finalize(
    actorId: string,
    input: {
      runId: string;
      recommendationPlaceId: string;
      canonicalCandidateKey: string;
      scheduledAtSnapshot: Date;
    },
    voterParticipantIds: string[],
    now: Date,
  ): void {
    assertRecommendationMode(this.state.placeSelectionMode);
    this.assertOrganizer(actorId);
    if (!['inviting', 'choosing'].includes(this.state.status)) {
      throw new MeetupError(
        'MEETUP_INVALID_TRANSITION',
        'Only an active meetup can be finalized',
      );
    }
    this.assertRecommendationContext(input.scheduledAtSnapshot);
    const allAcceptedMembersVoted = this.state.participants
      .filter((participant) => participant.status === 'accepted')
      .every((participant) => voterParticipantIds.includes(participant.id));
    if (
      this.state.voteDeadlineAt &&
      now < this.state.voteDeadlineAt &&
      !allAcceptedMembersVoted
    ) {
      throw new MeetupError(
        'MEETUP_VOTING_OPEN',
        'The organizer can finalize after the deadline or after every accepted member votes',
      );
    }
    this.state.status = 'selected';
    this.state.chosenRecommendationPlaceId = input.recommendationPlaceId;
    this.state.chosenRunId = input.runId;
    this.state.chosenById = actorId;
    this.state.chosenAt = new Date(now);
    this.record(
      'MeetupFinalized',
      now,
      this.state.participants
        .filter((participant) => participant.status === 'accepted')
        .map((participant) => participant.userId),
    );
    const event = this.events[this.events.length - 1];
    event.runId = input.runId;
    event.placeId = input.recommendationPlaceId;
    event.canonicalCandidateKey = input.canonicalCandidateKey;
  }

  assertCanChangeDirectPlace(actorId: string): void {
    this.assertOrganizer(actorId);
    this.assertDirectMode();
    this.assertEditable();
  }

  changeDirectPlace(actorId: string, place: SelectedPlace, now: Date): boolean {
    this.assertCanChangeDirectPlace(actorId);
    assertDirectPlace(place);
    if (this.state.directPlace?.placeId === place.placeId) return false;
    this.state.directPlace = { ...place };
    this.record('MeetupUpdated', now);
    return true;
  }

  finalizeDirect(actorId: string, now: Date): boolean {
    this.assertOrganizer(actorId);
    this.assertDirectMode();
    if (this.state.chosenAt) return false;
    this.assertEditable();
    if (!this.state.scheduledAt) {
      throw new MeetupError(
        'MEETUP_SCHEDULE_REQUIRED',
        'Confirm the meetup time before finalizing',
      );
    }
    assertDirectPlace(this.state.directPlace);
    this.state.status = 'selected';
    this.state.chosenAt = new Date(now);
    this.state.chosenById = actorId;
    this.record(
      'MeetupFinalized',
      now,
      this.state.participants
        .filter((participant) => participant.status === 'accepted')
        .map((participant) => participant.userId),
    );
    return true;
  }

  private assertDirectMode(): void {
    if (this.state.placeSelectionMode !== 'DIRECT') {
      throw new MeetupError(
        'MEETUP_PLACE_SELECTION_MODE_MISMATCH',
        'This action requires a direct meetup',
      );
    }
  }

  assertRecommendationRevision(
    revision?: number | null,
    cycle?: number | null,
  ): void {
    if (
      revision !== (this.state.scheduleRevision ?? 0) ||
      cycle !== (this.state.collectionCycle ?? 1)
    ) {
      throw new MeetupError(
        'RECOMMENDATION_STALE_CONTEXT',
        'Recommendation was generated for a different meetup schedule or collection',
      );
    }
  }

  private assertRecommendationContext(runScheduledAt: Date): void {
    if (runScheduledAt.getTime() !== this.state.scheduledAt?.getTime()) {
      throw new MeetupError(
        'RECOMMENDATION_STALE_CONTEXT',
        'The meetup schedule changed; create a new recommendation run',
      );
    }
  }

  replaceTimePollVotes(actorId: string, optionIds: string[], now: Date): void {
    this.assertVisible(actorId);
    const participant = this.state.participants.find(
      (member) => member.userId === actorId,
    );
    if (participant?.status !== 'accepted') {
      throw new MeetupError(
        'MEETUP_FORBIDDEN',
        'Only accepted participants can vote for a time',
      );
    }
    const poll = this.requireTimePoll();
    if (timePollStatus(poll, this.state.status, now) !== 'OPEN') {
      throw new MeetupError(
        'MEETUP_TIME_POLL_CLOSED',
        'Time voting has closed',
      );
    }
    const options = new Set(poll.options.map((option) => option.id));
    if (
      new Set(optionIds).size !== optionIds.length ||
      optionIds.some((id) => !options.has(id))
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Choose distinct options from this time poll',
      );
    }
    this.timePollVoteReplacement = {
      pollId: poll.id,
      participantId: participant.id,
      optionIds,
    };
  }

  pendingTimePollVoteReplacement(): TimePollVoteReplacement | undefined {
    return structuredClone(this.timePollVoteReplacement);
  }

  finalizeTimePoll(
    actorId: string,
    input: TimePollDecision,
    now: Date,
  ): boolean {
    this.assertOrganizer(actorId);
    const poll = this.requireTimePoll();
    if (this.replayTimePollDecision(poll, input)) return false;
    this.assertEditable();
    const status = timePollStatus(poll, this.state.status, now);
    if (status === 'OPEN') {
      throw new MeetupError(
        'MEETUP_TIME_POLL_OPEN',
        'Wait for the time voting deadline',
      );
    }
    if (status === 'EXPIRED') {
      throw new MeetupError(
        'MEETUP_TIME_POLL_EXPIRED',
        'No future time options remain',
      );
    }
    this.applyTimePollDecision(poll, input, now);
    return true;
  }

  private replayTimePollDecision(
    poll: MeetupTimePoll,
    input: TimePollDecision,
  ): boolean {
    if (!poll.closedAt) return false;
    if (poll.finalizationRequestHash === input.requestHash) return true;
    throw new MeetupError(
      'MEETUP_TIME_POLL_FINALIZED',
      'The time poll already has a different decision',
    );
  }

  private applyTimePollDecision(
    poll: MeetupTimePoll,
    input: TimePollDecision,
    now: Date,
  ): void {
    const choice = poll.options.find((option) => option.id === input.optionId);
    if (!choice)
      throw new MeetupError(
        'INVALID_INPUT',
        'Choose an option from this time poll',
      );
    if (choice.scheduledAt <= now) {
      throw new MeetupError(
        'MEETUP_TIME_OPTION_EXPIRED',
        'Choose a time that is still in the future',
      );
    }

    this.applySchedule(choice.scheduledAt, input, now);
    poll.chosenOptionId = choice.id;
    poll.closedAt = new Date(now);
    poll.finalizationRequestHash = input.requestHash;
    this.record('MeetupTimeConfirmed', now);
  }

  private applySchedule(
    scheduledAt: Date,
    input: Pick<TimePollDecision, 'invitationDeadlineAt' | 'voteDeadlineAt'>,
    now: Date,
  ): void {
    if (
      this.state.placeSelectionMode === 'DIRECT' &&
      input.voteDeadlineAt != null
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Direct meetups do not have a place voting deadline',
      );
    }
    const invitationDeadlineAt =
      input.invitationDeadlineAt ?? this.state.invitationDeadlineAt;
    const voteDeadlineAt =
      input.voteDeadlineAt === undefined
        ? this.state.voteDeadlineAt
        : input.voteDeadlineAt;
    if (
      invitationDeadlineAt > scheduledAt ||
      (input.invitationDeadlineAt !== undefined &&
        (!Number.isFinite(invitationDeadlineAt.getTime()) ||
          invitationDeadlineAt <= now)) ||
      (voteDeadlineAt !== null && voteDeadlineAt > scheduledAt) ||
      (input.voteDeadlineAt != null &&
        (!Number.isFinite(input.voteDeadlineAt.getTime()) ||
          input.voteDeadlineAt <= now))
    ) {
      throw new MeetupError(
        'MEETUP_TIME_DEADLINE_CONFLICT',
        'Adjust the invitation or place voting deadline for the selected time',
      );
    }
    if (this.state.scheduledAt?.getTime() !== scheduledAt.getTime())
      this.advanceScheduleRevision();
    this.state.scheduledAt = new Date(scheduledAt);
    this.state.invitationDeadlineAt = invitationDeadlineAt;
    this.state.voteDeadlineAt = voteDeadlineAt;
    this.state.updatedAt = new Date(now);
  }

  private requireTimePoll(): MeetupTimePoll {
    if (!this.state.timePoll) {
      throw new MeetupError(
        'MEETUP_TIME_POLL_NOT_FOUND',
        'Time poll not found',
      );
    }
    return this.state.timePoll;
  }

  closePreferenceCollectionEarly(
    actorId: string,
    expectedRound: number,
    now: Date,
    decision?: TimePollDecision,
  ): boolean {
    assertRecommendationMode(this.state.placeSelectionMode);
    this.assertOrganizer(actorId);
    if (expectedRound !== (this.state.preferenceRound ?? 1)) {
      throw new MeetupError(
        'PREFERENCE_ROUND_MISMATCH',
        'Refresh the meetup before closing collection',
      );
    }
    if (decision) {
      if (this.state.scheduledAt && !this.state.timePoll?.closedAt) {
        throw new MeetupError(
          'INVALID_INPUT',
          'Omit the time option when the meetup already has an official time',
        );
      }
      const poll = this.requireTimePoll();
      if (this.replayTimePollDecision(poll, decision)) return false;
      this.assertPreferenceCollectionUnlocked();
      if (now >= poll.deadlineAt) {
        throw new MeetupError(
          'MEETUP_TIME_POLL_DEADLINE_PASSED',
          'Use normal finalization after the time voting deadline',
        );
      }
      this.applyTimePollDecision(poll, decision, now);
    } else {
      if (this.state.preferenceClosedAt) return false;
      this.assertEditable();
      if (!this.state.scheduledAt) {
        throw new MeetupError(
          'INVALID_INPUT',
          'Choose a time option to end an open poll early',
        );
      }
      if (!this.state.preferenceDeadlineAt) {
        throw new MeetupError(
          'PREFERENCE_CLOSE_EARLY_UNAVAILABLE',
          'This preference round has no response deadline',
        );
      }
      if (preferenceResponsesExpired(this.state, now)) return false;
      this.assertPreferenceCollectionUnlocked();
    }
    this.state.preferenceClosedAt = new Date(now);
    this.record('PreferenceCollectionChanged', now);
    return true;
  }

  private assertPreferenceCollectionUnlocked(): void {
    this.assertEditable();
    if (this.state.preferenceCollectionStatus === 'LOCKED') {
      throw new MeetupError(
        'PREFERENCE_COLLECTION_CLOSED',
        'Preference collection is locked',
      );
    }
  }

  assertPreferenceCollectionOpen(now: Date): void {
    assertRecommendationMode(this.state.placeSelectionMode);
    this.assertPreferenceCollectionUnlocked();
    if (this.state.preferenceClosedAt) {
      throw new MeetupError(
        'PREFERENCE_COLLECTION_CLOSED_EARLY',
        'The organizer ended preference collection early',
      );
    }
    if (preferenceResponsesExpired(this.state, now)) {
      throw new MeetupError(
        'PREFERENCE_DEADLINE_PASSED',
        'The preference response deadline has passed',
      );
    }
  }

  startPreferenceRun(
    actorId: string,
    runId: string,
    now: Date,
    refresh = false,
  ): number {
    assertRecommendationMode(this.state.placeSelectionMode);
    this.assertOrganizer(actorId);
    if (refresh) this.assertEditable();
    else this.assertPreferenceCollectionUnlocked();
    if (!this.state.scheduledAt) {
      throw new MeetupError(
        'MEETUP_SCHEDULE_REQUIRED',
        'Confirm the meetup time before searching for places',
      );
    }
    if (
      this.state.preferenceDeadlineAt &&
      !this.state.preferenceClosedAt &&
      !preferenceResponsesExpired(this.state, now)
    ) {
      throw new MeetupError(
        'PREFERENCE_COLLECTION_OPEN',
        'Wait until the preference response deadline',
      );
    }
    if (
      (refresh || (this.state.collectionCycle ?? 1) > 1) &&
      this.state.voteDeadlineAt &&
      this.state.voteDeadlineAt <= now
    ) {
      throw new MeetupError(
        'MEETUP_VOTING_CLOSED',
        'Update or clear the place voting deadline',
      );
    }
    if (refresh && this.state.preferenceCollectionStatus === 'LOCKED') {
      this.state.preferenceRound = (this.state.preferenceRound ?? 1) + 1;
    }
    this.state.preferenceCollectionStatus = 'LOCKED';
    this.state.activeRecommendationRunId = runId;
    this.record('PreferenceCollectionChanged', now);
    return this.state.preferenceRound ?? 1;
  }

  releaseFailedPreferenceRun(runId: string, round: number, now: Date): void {
    if (
      ['inviting', 'choosing'].includes(this.state.status) &&
      this.state.activeRecommendationRunId === runId &&
      this.state.preferenceRound === round
    ) {
      this.state.preferenceCollectionStatus = 'COLLECTING';
      this.state.activeRecommendationRunId = null;
      this.record('PreferenceCollectionChanged', now);
    }
  }

  reopenPreferenceCollection(
    actorId: string,
    expectedRound: number,
    now: Date,
    preferenceDeadlineAt?: Date,
  ): boolean {
    assertRecommendationMode(this.state.placeSelectionMode);
    this.assertOrganizer(actorId);
    this.assertEditable();
    const current = this.state.preferenceRound ?? 1;
    if (expectedRound > current) {
      throw new MeetupError(
        'PREFERENCE_ROUND_MISMATCH',
        'Refresh the meetup before reopening collection',
      );
    }
    if (
      expectedRound < current ||
      (this.state.preferenceCollectionStatus !== 'LOCKED' &&
        !(
          preferenceDeadlineAt &&
          (this.state.preferenceClosedAt ||
            preferenceResponsesExpired(this.state, now))
        ))
    )
      return false;
    if (this.state.preferenceDeadlineAt && !preferenceDeadlineAt) {
      throw new MeetupError(
        'INVALID_INPUT',
        'A new preference response deadline is required',
      );
    }
    if (preferenceDeadlineAt) {
      const firstMeetingTime =
        this.state.scheduledAt?.getTime() ??
        this.state.timePoll?.options[0]?.scheduledAt.getTime() ??
        NaN;
      validatePreferenceDeadline(preferenceDeadlineAt, now, firstMeetingTime);
    }
    this.state.preferenceDeadlineAt = preferenceDeadlineAt ?? null;
    this.state.preferenceClosedAt = null;
    this.state.preferenceRound = current + 1;
    this.state.preferenceCollectionStatus = 'COLLECTING';
    this.state.activeRecommendationRunId = null;
    this.record('PreferenceCollectionChanged', now);
    return true;
  }

  assertPreferenceRun(
    runId: string,
    round: number | null | undefined,
    membershipKey: string | null | undefined,
  ): void {
    assertRecommendationMode(this.state.placeSelectionMode);
    if (
      this.state.preferenceCollectionStatus !== 'LOCKED' ||
      this.state.preferenceRound !== round ||
      this.state.activeRecommendationRunId !== runId ||
      acceptedMembershipKey(this.state.participants) !== membershipKey
    ) {
      throw new MeetupError(
        'RECOMMENDATION_STALE_CONTEXT',
        'Recommendation round or accepted membership changed',
      );
    }
  }

  setParticipantPreferences(
    actorId: string,
    items: Array<{ activityTagId: number; level: PreferenceLevel }>,
    budgetVnd: number | null | undefined,
    now: Date,
    maxTravelSeconds?: number | null,
    travelMode?: MeetupTravelMode | null,
  ): void {
    this.assertVisible(actorId);
    this.assertPreferenceCollectionOpen(now);
    const participant = this.state.participants.find(
      (p) => p.userId === actorId,
    );
    if (!participant) {
      throw new MeetupError('MEETUP_NOT_FOUND', 'Participant not found');
    }
    if (!['invited', 'accepted'].includes(participant.status)) {
      throw new MeetupError(
        'MEETUP_MEMBER_CONFLICT',
        'Only an invited or accepted participant can set preferences',
      );
    }
    validatePreferences(items);
    if (
      budgetVnd !== undefined &&
      budgetVnd !== null &&
      (!Number.isSafeInteger(budgetVnd) ||
        budgetVnd < 0 ||
        budgetVnd > 2_147_483_647)
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Budget must be between 0 and 2147483647 VND',
      );
    }
    if (
      maxTravelSeconds != null &&
      (!Number.isInteger(maxTravelSeconds) ||
        maxTravelSeconds < 1 ||
        maxTravelSeconds > MAX_TRAVEL_SECONDS)
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Travel limit is outside the configured range',
      );
    }
    if (travelMode != null && !isMeetupTravelMode(travelMode))
      throw new MeetupError('INVALID_INPUT', 'Unsupported travel mode');
    if (travelMode !== undefined) participant.travelMode = travelMode;
    if (maxTravelSeconds !== undefined)
      participant.maxTravelSeconds = maxTravelSeconds;
    if (budgetVnd !== undefined) participant.budgetVnd = budgetVnd;
    participant.preferences = items.map((item) => ({
      activityTagId: item.activityTagId,
      level: item.level,
      source: 'meetup_input',
      updatedAt: new Date(now),
    }));
    this.state.updatedAt = new Date(now);
    this.events.push({
      name: 'PreferenceUpdated',
      meetupId: this.state.id,
      participantId: participant.id,
      userId: actorId,
      occurredAt: new Date(now),
      recipientIds: [...new Set([this.state.organizerId, actorId])],
    });
  }

  private assertEditable(): void {
    if (!['inviting', 'choosing'].includes(this.state.status))
      throw new MeetupError(
        'MEETUP_NOT_EDITABLE',
        'Meetup can only be changed before finalization',
      );
  }

  private assertInvitationOpen(now: Date): void {
    if (now >= this.state.invitationDeadlineAt)
      throw new MeetupError(
        'MEETUP_INVITATION_EXPIRED',
        'Invitation deadline has passed',
      );
  }

  private recordMember(participant: ParticipantState, now: Date): void {
    this.state.updatedAt = new Date(now);
    this.events.push({
      name: 'MeetupMemberChanged',
      meetupId: this.state.id,
      userId: participant.userId,
      membershipStatus: participant.status,
      occurredAt: new Date(now),
      recipientIds: [...new Set([this.state.organizerId, participant.userId])],
    });
  }

  private record(
    name: MeetupEvent['name'],
    now: Date,
    recipientIds = this.state.participants
      .filter((p) => ['invited', 'accepted'].includes(p.status))
      .map((p) => p.userId),
  ): void {
    this.state.updatedAt = new Date(now);
    this.events.push({
      name,
      meetupId: this.state.id,
      occurredAt: new Date(now),
      recipientIds,
    });
  }
}

export function assertMeetupCollection(
  state: Pick<MeetupState, 'collectionCycle' | 'preferenceRound'>,
  expected?: number,
  expectedRound?: number,
  requireRound = false,
): void {
  const cycle = state.collectionCycle ?? 1;
  if ((expected !== undefined || cycle > 1) && expected !== cycle) {
    throw new MeetupError(
      'MEETUP_COLLECTION_CYCLE_MISMATCH',
      'Refresh the current meetup collection',
    );
  }
  if (
    (expectedRound !== undefined || (requireRound && cycle > 1)) &&
    expectedRound !== (state.preferenceRound ?? 1)
  ) {
    throw new MeetupError(
      'PREFERENCE_ROUND_MISMATCH',
      'Refresh the current preference round',
    );
  }
}

function validateTimePoll(
  poll: MeetupTimePoll,
  deadline: Date | undefined,
  now: Date,
): void {
  const times = poll.options.map((option) => option.scheduledAt.getTime());
  if (
    !deadline ||
    times.length < 2 ||
    times.some((time) => !Number.isFinite(time) || time <= now.getTime()) ||
    new Set(times).size !== times.length ||
    poll.deadlineAt.getTime() !== deadline.getTime()
  ) {
    throw new MeetupError(
      'INVALID_INPUT',
      'A time poll requires distinct future options and a shared response deadline',
    );
  }
  const earliest = times.reduce(
    (first, time) => Math.min(first, time),
    Infinity,
  );
  validatePreferenceDeadline(deadline, now, earliest);
}

function validatePreferenceDeadline(
  deadline: Date,
  now: Date,
  firstMeetingTime: number,
): void {
  if (
    !Number.isFinite(firstMeetingTime) ||
    !Number.isFinite(deadline.getTime()) ||
    deadline <= now ||
    deadline.getTime() >= firstMeetingTime
  ) {
    throw new MeetupError(
      'INVALID_INPUT',
      'The preference deadline must be in the future and before the meeting time',
    );
  }
}

function validateDetails(input: MeetupDetails, now: Date): MeetupDetails {
  if (
    typeof input.title !== 'string' ||
    input.title.trim().length < 1 ||
    input.title.trim().length > 150 ||
    (input.description !== null &&
      (typeof input.description !== 'string' ||
        input.description.length > 1000))
  )
    throw new MeetupError(
      'INVALID_INPUT',
      'Invalid meetup title or description',
    );
  if (
    !Number.isFinite(input.invitationDeadlineAt?.getTime()) ||
    input.invitationDeadlineAt <= now ||
    (input.scheduledAt !== null &&
      (!Number.isFinite(input.scheduledAt.getTime()) ||
        input.scheduledAt <= now ||
        input.invitationDeadlineAt > input.scheduledAt))
  )
    throw new MeetupError(
      'INVALID_INPUT',
      'Future invitation deadline must be at or before the future scheduled time',
    );
  if (
    input.voteDeadlineAt !== undefined &&
    input.voteDeadlineAt !== null &&
    (!Number.isFinite(input.voteDeadlineAt.getTime()) ||
      (input.scheduledAt !== null && input.voteDeadlineAt > input.scheduledAt))
  ) {
    throw new MeetupError(
      'INVALID_INPUT',
      'Vote deadline must be at or before the meetup schedule',
    );
  }
  const placeSelectionMode = input.placeSelectionMode ?? 'RECOMMENDATION';
  if (placeSelectionMode === 'DIRECT') {
    assertDirectPlace(input.directPlace);
    if (
      input.searchRadiusM != null ||
      input.placeType != null ||
      input.voteDeadlineAt != null
    ) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Direct meetups do not accept recommendation filters or a place voting deadline',
      );
    }
  } else if (input.directPlace) {
    throw new MeetupError(
      'INVALID_INPUT',
      'A direct place requires DIRECT mode',
    );
  }
  if (
    placeSelectionMode === 'RECOMMENDATION' &&
    (typeof input.searchRadiusM !== 'number' ||
      !Number.isInteger(input.searchRadiusM) ||
      input.searchRadiusM < 100 ||
      input.searchRadiusM > 50000)
  )
    throw new MeetupError(
      'INVALID_INPUT',
      'Search radius must be between 100 and 50000 meters',
    );
  if (
    placeSelectionMode === 'RECOMMENDATION' &&
    (typeof input.placeType !== 'string' ||
      !/^[a-z][a-z0-9_]{0,99}$/.test(input.placeType))
  )
    throw new MeetupError('INVALID_INPUT', 'Invalid place type');
  if (input.recommendationMode !== 'balanced')
    throw new MeetupError('INVALID_INPUT', 'Unsupported recommendation mode');
  return {
    title: input.title.trim(),
    description: input.description?.trim() ?? null,
    scheduledAt: input.scheduledAt && new Date(input.scheduledAt),
    invitationDeadlineAt: new Date(input.invitationDeadlineAt),
    voteDeadlineAt: input.voteDeadlineAt
      ? new Date(input.voteDeadlineAt)
      : null,
    searchRadiusM: input.searchRadiusM,
    placeType: input.placeType,
    placeSelectionMode,
    directPlace: input.directPlace ? { ...input.directPlace } : null,
    recommendationMode: input.recommendationMode,
  };
}

function validateInvitees(organizerId: string, userIds: string[]): void {
  if (
    !userIds.length ||
    new Set(userIds).size !== userIds.length ||
    userIds.includes(organizerId)
  )
    throw new MeetupError(
      'INVALID_INPUT',
      'Invite at least one distinct user other than the organizer',
    );
}

function validatePreferences(
  items: Array<{ activityTagId: number; level: PreferenceLevel }>,
): void {
  if (!Array.isArray(items)) {
    throw new MeetupError('INVALID_INPUT', 'Preferences must be an array');
  }
  const seen = new Set<number>();
  for (const item of items) {
    if (!Number.isInteger(item.activityTagId) || item.activityTagId < 1) {
      throw new MeetupError('INVALID_INPUT', 'Invalid activity tag ID');
    }
    if (seen.has(item.activityTagId)) {
      throw new MeetupError(
        'INVALID_INPUT',
        `Duplicate activity tag ID ${item.activityTagId}`,
      );
    }
    seen.add(item.activityTagId);
    if (!['high', 'normal', 'avoid'].includes(item.level)) {
      throw new MeetupError('INVALID_INPUT', 'Invalid preference level');
    }
  }
}
