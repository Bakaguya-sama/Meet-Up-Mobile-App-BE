import { assertRecommendationMode } from '../../domain/value-objects/selected-place';
import {
  acceptedMembershipKey,
  type MeetupState,
} from '../../domain/aggregates/meetup.aggregate';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';
import type { ProfilePreferenceFallbackPort } from '../ports/profile-preference-fallback.port';

export function preferenceRoundView(state: MeetupState) {
  return {
    meetupId: state.id,
    preferenceRound: state.preferenceRound ?? 1,
    scheduleRevision: state.scheduleRevision ?? 0,
    collectionCycle: state.collectionCycle ?? 1,
    preferenceCollectionStatus:
      state.preferenceCollectionStatus ?? 'COLLECTING',
    activeRecommendationRunId: state.activeRecommendationRunId ?? null,
    ...(state.preferenceClosedAt && {
      preferenceClosedAt: state.preferenceClosedAt.toISOString(),
    }),
    ...(state.preferenceDeadlineAt && {
      preferenceDeadlineAt: state.preferenceDeadlineAt.toISOString(),
    }),
  };
}

/** Meetup-owned transaction and commands. The callback uses only this public projection. */
export class MeetupPreferenceRounds {
  constructor(
    private readonly store: MeetupStorePort,
    private readonly profiles: ProfilePreferenceFallbackPort,
  ) {}

  async read(meetupId: string) {
    const state = await this.store.findById(meetupId);
    if (!state) return null;
    return {
      ...preferenceRoundView(state),
      scheduledAt: state.scheduledAt,
      membershipKey: acceptedMembershipKey(state.participants),
    };
  }

  async locked<T>(
    meetupId: string,
    work: (round: {
      state: ReturnType<typeof preferenceRoundView>;
      membershipKey: string;
      assertOrganizer(actorId: string): void;
      assertScheduleRevision(expected: number | undefined): void;
      assertCollectionCycle(
        expected?: number,
        expectedRound?: number,
        requireRound?: boolean,
      ): void;
      start(actorId: string, runId: string, refresh?: boolean): number;
      release(runId: string, round: number): void;
      reopen(
        actorId: string,
        expectedRound: number,
        preferenceDeadlineAt?: Date,
      ): ReturnType<typeof preferenceRoundView>;
      snapshot<V>(read: () => Promise<V>): Promise<V>;
    }) => Promise<T>,
  ): Promise<T> {
    let result!: T;
    await this.store.updateLocked(meetupId, async (meetup) => {
      const state = meetup.snapshot();
      assertRecommendationMode(state.placeSelectionMode);
      const initial = preferenceRoundView(state);
      result = await work({
        state: initial,
        membershipKey: acceptedMembershipKey(state.participants),
        assertOrganizer: (actorId) => meetup.assertOrganizer(actorId),
        assertScheduleRevision: (expected) =>
          meetup.assertScheduleRevision(expected),
        assertCollectionCycle: (expected, expectedRound, requireRound) =>
          meetup.assertCollectionCycle(expected, expectedRound, requireRound),
        start: (actorId, runId, refresh) =>
          meetup.startPreferenceRun(actorId, runId, new Date(), refresh),
        release: (runId, round) =>
          meetup.releaseFailedPreferenceRun(runId, round, new Date()),
        reopen: (actorId, expectedRound, preferenceDeadlineAt) => {
          meetup.reopenPreferenceCollection(
            actorId,
            expectedRound,
            new Date(),
            preferenceDeadlineAt,
          );
          return preferenceRoundView(meetup.snapshot());
        },
        snapshot: (read) =>
          this.profiles.withStablePreferences?.(read) ?? read(),
      });
      if (
        JSON.stringify(initial) ===
        JSON.stringify(preferenceRoundView(meetup.snapshot()))
      )
        return false;
    });
    return result;
  }
}
