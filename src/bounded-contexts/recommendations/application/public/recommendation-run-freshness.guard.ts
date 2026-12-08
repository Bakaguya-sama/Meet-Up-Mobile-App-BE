import { MeetupPreferenceRounds } from '../../../meetups/application/public/meetup-preference-rounds';
import type {
  RecommendationRunResult,
  RecommendationRunView,
} from '../../domain/recommendation-run';
import { LEGACY_TEMPORAL_PROVIDER_OPTIONS_VERSION } from '../../domain/recommendation-run';
import type { RecommendationContextStatus } from '../../domain/temporal-context';
import { RecommendationError } from '../../domain/recommendation.error';
import { recommendationPreferenceFingerprint } from '../../../meetups/application/public/meetup-preference-reader';
import type { MeetupPreferencePort } from '../ports/meetup-preference.port';
import type { MeetupSchedulePort } from '../ports/meetup-schedule.port';
import type { RecommendationRunStore } from '../ports/recommendation-run-store.port';

/** Shared application guard for GET now and vote/finalize in Step 4. */
export class RecommendationRunFreshnessGuard {
  constructor(
    private readonly store: RecommendationRunStore,
    private readonly schedules: MeetupSchedulePort,
    private readonly preferences?: MeetupPreferencePort,
    private readonly rounds?: MeetupPreferenceRounds,
  ) {}

  async toView(run: RecommendationRunResult): Promise<RecommendationRunView> {
    return { ...run, contextStatus: await this.status(run) };
  }

  async status(
    run: Pick<
      RecommendationRunResult,
      | 'meetupId'
      | 'scheduledAtSnapshot'
      | 'scheduleRevisionSnapshot'
      | 'collectionCycleSnapshot'
      | 'providerRequestOptionsVersion'
      | 'preferenceFingerprint'
      | 'preferenceRound'
      | 'roundPreferenceSnapshot'
      | 'id'
    >,
  ): Promise<RecommendationContextStatus> {
    if (
      run.providerRequestOptionsVersion ===
      LEGACY_TEMPORAL_PROVIDER_OPTIONS_VERSION
    ) {
      return 'STALE_CONTEXT';
    }
    if (this.rounds) {
      const current = await this.rounds.read(run.meetupId);
      return current &&
        run.roundPreferenceSnapshot &&
        current.preferenceCollectionStatus === 'LOCKED' &&
        current.activeRecommendationRunId === run.id &&
        current.preferenceRound === run.preferenceRound &&
        current.scheduleRevision === run.scheduleRevisionSnapshot &&
        current.collectionCycle === run.collectionCycleSnapshot &&
        current.scheduledAt?.getTime() === run.scheduledAtSnapshot.getTime() &&
        current.membershipKey === run.roundPreferenceSnapshot.membershipKey
        ? 'CURRENT_CONTEXT'
        : 'STALE_CONTEXT';
    }
    const current = await this.schedules.getScheduledAt(run.meetupId);
    if (
      this.preferences &&
      (!run.preferenceFingerprint ||
        recommendationPreferenceFingerprint(
          await this.preferences.getEffectivePreferences(run.meetupId),
        ) !== run.preferenceFingerprint)
    ) {
      return 'STALE_CONTEXT';
    }
    return current?.getTime() === run.scheduledAtSnapshot.getTime()
      ? 'CURRENT_CONTEXT'
      : 'STALE_CONTEXT';
  }

  async assertFreshForDecision(meetupId: string, runId: string) {
    const run = await this.store.findById(
      meetupId.toLowerCase(),
      runId.toLowerCase(),
    );
    if (!run) {
      throw new RecommendationError(
        'RECOMMENDATION_RUN_NOT_FOUND',
        'Recommendation run not found',
      );
    }
    if ((await this.status(run)) === 'STALE_CONTEXT') {
      throw new RecommendationError(
        'RECOMMENDATION_STALE_CONTEXT',
        'The meetup schedule changed; create a new recommendation run',
      );
    }
    return run;
  }
}
