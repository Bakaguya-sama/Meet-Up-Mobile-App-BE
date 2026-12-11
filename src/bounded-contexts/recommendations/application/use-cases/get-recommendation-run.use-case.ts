import { RecommendationRoundService } from '../services/recommendation-round.service';
import type { RecommendationRunStore } from '../ports/recommendation-run-store.port';
import { RecommendationError } from '../../domain/recommendation.error';
import { RecommendationRunFreshnessGuard } from '../public/recommendation-run-freshness.guard';
import { presentForViewer } from '../services/recommendation-result.presenter';
import { MeetupMembershipReader } from '../../../meetups/application/public/meetup-membership-reader';
import type { MeetupVoteReader } from '../../../meetups/application/public/meetup-vote-reader';

export class GetRecommendationRunUseCase {
  constructor(
    private readonly store: RecommendationRunStore,
    private readonly freshness: RecommendationRunFreshnessGuard,
    private readonly memberships: MeetupMembershipReader,
    private readonly rounds?: RecommendationRoundService,
    private readonly votes?: MeetupVoteReader,
  ) {}

  async execute(actorId: string, meetupId: string, runId: string) {
    let run = await this.store.findById(
      meetupId.toLowerCase(),
      runId.toLowerCase(),
    );
    if (!run) {
      throw new RecommendationError(
        'RECOMMENDATION_RUN_NOT_FOUND',
        'Recommendation run not found',
      );
    }
    const viewerParticipantId =
      await this.memberships.findAcceptedParticipantId(meetupId, actorId);
    if (!viewerParticipantId) {
      throw new RecommendationError(
        'RECOMMENDATION_RUN_FORBIDDEN',
        'Recommendation run is unavailable to this actor',
      );
    }
    if (run.status === 'RUNNING' && this.rounds) {
      await this.rounds.recover(run.meetupId, run.id);
      run = (await this.store.findById(run.meetupId, run.id)) ?? run;
    }
    const voteSummary = this.votes
      ? await this.votes.getRunVoteSummary(
          run.meetupId,
          run.id,
          viewerParticipantId,
        )
      : undefined;
    return presentForViewer(
      viewerParticipantId,
      run,
      await this.freshness.status(run),
      voteSummary,
    );
  }
}
