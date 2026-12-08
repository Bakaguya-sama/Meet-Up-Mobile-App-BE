import { type MeetupTravelMode } from '../../domain/value-objects/travel-mode';
import type {
  PreferenceLevel,
  PreferenceSource,
} from '../../domain/aggregates/meetup.aggregate';

export interface ResolvedTagPreference {
  activityTagId: number;
  tagCode: string;
  displayName: string;
  level: PreferenceLevel;
  source: PreferenceSource;
}

export interface ResolvedParticipantPreference {
  participantId: string;
  userId: string;
  budgetVnd: number | null;
  maxTravelSeconds?: number | null;
  travelMode?: MeetupTravelMode | null;
  hasExplicitMeetupPreference: boolean;
  tags: ResolvedTagPreference[];
}

export abstract class MeetupPreferenceReader {
  /**
   * Returns effective preferences for all accepted participants in a meetup.
   * Enforces BR-21: Meetup preferences take precedence over profile preferences.
   * If a member has not submitted meetup preferences, profile preferences are used
   * as profile_fallback. Tags absent from the chosen source are not included.
   */
  abstract getEffectivePreferences(
    meetupId: string,
  ): Promise<ResolvedParticipantPreference[]>;
}

export { recommendationPreferenceFingerprint } from '../services/recommendation-preference-fingerprint';
