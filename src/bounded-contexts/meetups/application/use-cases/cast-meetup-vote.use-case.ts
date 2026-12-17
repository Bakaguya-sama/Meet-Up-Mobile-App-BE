import { randomUUID } from 'node:crypto';
import type { RecommendationVotingReader } from '../../../recommendations/application/public/recommendation-voting-reader';
import type { MeetupVotingUnitOfWork } from '../ports/meetup-voting-unit-of-work.port';
import { assertRecommendationMode } from '../../domain/value-objects/selected-place';
import { MeetupError } from '../../domain/errors/meetup.error';

export class CastMeetupVoteUseCase {
  constructor(
    private readonly voting: MeetupVotingUnitOfWork,
    private readonly recommendations: RecommendationVotingReader,
    private readonly enforceRounds = false,
  ) {}

  async execute(
    actorId: string,
    meetupId: string,
    runId: string,
    recommendationPlaceId: string,
  ) {
    meetupId = meetupId.toLowerCase();
    runId = runId.toLowerCase();
    recommendationPlaceId = recommendationPlaceId.toLowerCase();
    return this.voting.runLocked(meetupId, async (tx) => {
      tx.meetup.assertVisible(actorId.toLowerCase());
      assertRecommendationMode(tx.meetup.snapshot().placeSelectionMode);
      const run = await this.recommendations.getDisplayedRun(meetupId, runId);
      if (!run)
        throw new MeetupError(
          'RECOMMENDATION_STALE_CONTEXT',
          'Displayed recommendation run not found',
        );
      if (run.isStale)
        throw new MeetupError(
          'RECOMMENDATION_STALE_CONTEXT',
          'Recommendation run is stale; request a new run',
        );
      const candidate = run.candidates.find(
        (item) => item.recommendationPlaceId === recommendationPlaceId,
      );
      if (!candidate)
        throw new MeetupError(
          'INVALID_INPUT',
          'Vote must target a displayed recommendation candidate',
        );
      if (this.enforceRounds)
        tx.meetup.assertRecommendationRevision(
          run.scheduleRevisionSnapshot,
          run.collectionCycleSnapshot,
        );
      if (this.enforceRounds || run.preferenceRound != null) {
        tx.meetup.assertPreferenceRun(
          runId,
          run.preferenceRound,
          run.membershipKey,
        );
      }
      const now = new Date();
      const participantId = tx.meetup.assertCanVote(
        actorId.toLowerCase(),
        run.scheduledAtSnapshot,
        now,
      );
      const previous = await tx.findVote(participantId, runId);
      if (
        previous?.runId === runId &&
        previous.recommendationPlaceId === recommendationPlaceId
      ) {
        const votes = await tx.listVotes(runId);
        return {
          meetupId,
          runId,
          recommendationPlaceId,
          canonicalCandidateKey: candidate.canonicalCandidateKey,
          voteCount: votes.filter(
            (vote) => vote.recommendationPlaceId === recommendationPlaceId,
          ).length,
          changed: false,
        };
      }

      const vote = {
        id: previous?.id ?? randomUUID(),
        meetupId,
        runId,
        recommendationPlaceId,
        meetupParticipantId: participantId,
        createdAt: previous?.createdAt ?? now,
        updatedAt: now,
      };
      await tx.saveVote(vote);
      await this.recommendations.recordDecision({
        eventId: randomUUID(),
        runId,
        meetupParticipantId: participantId,
        eventType: previous ? 'VOTE_CHANGED' : 'PLACE_VOTED',
        canonicalCandidateKey: candidate.canonicalCandidateKey,
        occurredAt: now,
      });
      const votes = await tx.listVotes(runId);
      const recipients = tx.meetup
        .snapshot()
        .participants.filter((p) => p.status === 'accepted')
        .map((p) => p.userId);
      if (previous) {
        const oldCount = votes.filter(
          (item) =>
            item.recommendationPlaceId === previous.recommendationPlaceId,
        ).length;
        await tx.outbox.add(
          {
            eventId: randomUUID(),
            eventName: 'VoteUpdated.v1',
            occurredAt: now.toISOString(),
            meetupId,
            runId: previous.runId,
            placeId: previous.recommendationPlaceId,
            voteCount: oldCount,
          },
          { destination: 'realtime', recipientIds: recipients },
        );
      }
      const voteCount = votes.filter(
        (item) => item.recommendationPlaceId === recommendationPlaceId,
      ).length;
      await tx.outbox.add(
        {
          eventId: randomUUID(),
          eventName: 'VoteUpdated.v1',
          occurredAt: now.toISOString(),
          meetupId,
          runId,
          placeId: recommendationPlaceId,
          voteCount,
        },
        { destination: 'realtime', recipientIds: recipients },
      );
      return {
        meetupId,
        runId,
        recommendationPlaceId,
        canonicalCandidateKey: candidate.canonicalCandidateKey,
        voteCount,
        changed: true,
      };
    });
  }
}
