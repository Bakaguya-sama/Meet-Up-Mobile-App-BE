import { assertRecommendationMode } from '../../domain/value-objects/selected-place';
import { MeetupError } from '../../domain/errors/meetup.error';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';

export interface MeetupCandidateSearchContext {
  meetupId: string;
  placeType: string;
  searchRadiusMeters: number;
  scheduledAt: Date;
  acceptedMembers: Array<{ participantId: string; userId: string }>;
  acceptedMemberUserIds: string[];
}

/** Public read API for candidate search. No persistence models leave Meetups. */
export class MeetupCandidateSearchReader {
  constructor(private readonly store: MeetupStorePort) {}

  async getCandidateSearchContext(
    actorId: string,
    meetupId: string,
  ): Promise<MeetupCandidateSearchContext> {
    const meetup = await this.store.findById(meetupId.toLowerCase());
    if (!meetup) {
      throw new MeetupError('MEETUP_NOT_FOUND', 'Meetup not found');
    }
    if (meetup.organizerId !== actorId.toLowerCase()) {
      throw new MeetupError(
        'MEETUP_FORBIDDEN',
        'Only the organizer can search for candidate places',
      );
    }
    assertRecommendationMode(meetup.placeSelectionMode);
    if (!['inviting', 'choosing'].includes(meetup.status)) {
      throw new MeetupError(
        'MEETUP_INVALID_TRANSITION',
        'Candidate places are unavailable for a finalized or closed meetup',
      );
    }
    if (!meetup.scheduledAt) {
      throw new MeetupError(
        'MEETUP_SCHEDULE_REQUIRED',
        'Confirm the meetup time before searching for places',
      );
    }
    const acceptedMembers = meetup.participants
      .filter((participant) => participant.status === 'accepted')
      .map((participant) => ({
        participantId: participant.id,
        userId: participant.userId,
      }));
    const acceptedMemberUserIds = acceptedMembers.map(
      (member) => member.userId,
    );
    if (acceptedMemberUserIds.length < 2) {
      throw new MeetupError(
        'MEETUP_INSUFFICIENT_PARTICIPANTS',
        'At least two accepted members are required to search for places',
      );
    }
    if (meetup.placeType === null || meetup.searchRadiusM === null) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Missing recommendation search settings',
      );
    }
    return {
      meetupId: meetup.id,
      placeType: meetup.placeType,
      searchRadiusMeters: meetup.searchRadiusM,
      scheduledAt: new Date(meetup.scheduledAt),
      acceptedMembers,
      acceptedMemberUserIds,
    };
  }
}
