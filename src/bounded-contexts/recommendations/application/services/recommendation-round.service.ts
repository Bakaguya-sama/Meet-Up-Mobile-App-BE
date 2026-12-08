import { MeetupPreferenceRounds } from '../../../meetups/application/public/meetup-preference-rounds';
import { RecommendationError } from '../../domain/recommendation.error';
import type {
  RecommendationCompletion,
  RecommendationRun,
} from '../../domain/recommendation-run';
import type { RecommendationRunStore } from '../ports/recommendation-run-store.port';

import { RECOMMENDATION_RUN_TIMEOUT_MS } from '../../domain/recommendation-run';

export class RecommendationRoundService {
  constructor(
    private readonly rounds: MeetupPreferenceRounds,
    private readonly runs: RecommendationRunStore,
  ) {}

  async recover(meetupId: string, runId: string): Promise<boolean> {
    return this.rounds.locked(meetupId, async (round) => {
      if (round.state.activeRecommendationRunId !== runId) return false;
      const run = await this.runs.findById(meetupId, runId);
      if (
        !run ||
        run.preferenceRound !== round.state.preferenceRound ||
        run.status !== 'RUNNING' ||
        !this.expired(run)
      )
        return false;
      await this.runs.fail(run.id, 'RECOMMENDATION_RUN_TIMEOUT', new Date());
      round.release(run.id, round.state.preferenceRound);
      return true;
    });
  }

  async recoverActive(meetupId: string): Promise<void> {
    const state = await this.rounds.read(meetupId);
    if (state?.activeRecommendationRunId)
      await this.recover(meetupId, state.activeRecommendationRunId);
  }

  async reopen(
    actorId: string,
    meetupId: string,
    expectedRound: number,
    preferenceDeadlineAt?: Date,
  ) {
    return this.rounds.locked(meetupId, async (round) => {
      round.assertOrganizer(actorId);
      if (
        expectedRound === round.state.preferenceRound &&
        round.state.activeRecommendationRunId
      ) {
        const run = await this.runs.findById(
          meetupId,
          round.state.activeRecommendationRunId,
        );
        if (run?.status === 'RUNNING') {
          if (!this.expired(run))
            throw new RecommendationError(
              'RECOMMENDATION_RUN_IN_PROGRESS',
              'Wait for the current run',
            );
          await this.runs.fail(
            run.id,
            'RECOMMENDATION_RUN_TIMEOUT',
            new Date(),
          );
          round.release(run.id, expectedRound);
        }
      }
      return round.reopen(actorId, expectedRound, preferenceDeadlineAt);
    });
  }

  complete(
    run: RecommendationRun,
    completion: RecommendationCompletion,
    at: Date,
  ) {
    return this.rounds.locked(run.meetupId, async (round) => {
      const active = await this.runs.findById(run.meetupId, run.id);
      if (
        round.state.activeRecommendationRunId !== run.id ||
        round.state.preferenceRound !== run.preferenceRound ||
        active?.status !== 'RUNNING'
      )
        return null;
      if (this.expired(active)) {
        await this.runs.fail(run.id, 'RECOMMENDATION_RUN_TIMEOUT', at);
        round.release(run.id, run.preferenceRound);
        return null;
      }
      return this.runs.complete(run.id, completion, at);
    });
  }

  async fail(
    run: RecommendationRun,
    failureCode: string,
    at: Date,
  ): Promise<void> {
    await this.rounds.locked(run.meetupId, async (round) => {
      if (
        round.state.activeRecommendationRunId !== run.id ||
        round.state.preferenceRound !== run.preferenceRound
      )
        return;
      const active = await this.runs.findById(run.meetupId, run.id);
      if (active?.status !== 'RUNNING') return;
      await this.runs.fail(run.id, failureCode, at);
      round.release(run.id, run.preferenceRound);
    });
  }

  private expired(run: RecommendationRun): boolean {
    return (
      Date.now() - run.createdAt.getTime() >= RECOMMENDATION_RUN_TIMEOUT_MS
    );
  }
}
