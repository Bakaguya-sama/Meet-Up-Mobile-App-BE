import { assertRecommendationMode } from '../../domain/value-objects/selected-place';
import { randomUUID } from 'node:crypto';
import type { RecommendationVotingReader } from '../../../recommendations/application/public/recommendation-voting-reader';
import type { MeetupVotingUnitOfWork } from '../ports/meetup-voting-unit-of-work.port';
import { VoteWinnerDomainService } from '../../domain/services/vote-winner.domain-service';
import { MeetupError } from '../../domain/errors/meetup.error';

export class FinalizeMeetupUseCase {
  constructor(
    private readonly voting: MeetupVotingUnitOfWork,
    private readonly recommendations: RecommendationVotingReader,
    private readonly winner: VoteWinnerDomainService,
    private readonly enforceRounds = false,
  ) {}

  async execute(
    actorId: string,
    meetupId: string,
    runId: string,
    selectedPlaceId?: string,
  ) {
    meetupId = meetupId.toLowerCase();
    runId = runId.toLowerCase();
    return this.voting.runLocked(meetupId, async (tx) => {
      tx.meetup.assertOrganizer(actorId.toLowerCase());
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
      const votes = await tx.listVotes(runId);
      const counts = new Map<string, number>();
      for (const vote of votes)
        counts.set(
          vote.recommendationPlaceId,
          (counts.get(vote.recommendationPlaceId) ?? 0) + 1,
        );
      if (!selectedPlaceId && votes.length === 0) {
        throw new MeetupError(
          'INVALID_INPUT',
          'At least one vote is required when the organizer does not select a candidate explicitly',
        );
      }
      const candidates = run.candidates.map((candidate) => ({
        ...candidate,
        voteCount: counts.get(candidate.recommendationPlaceId) ?? 0,
      }));
      const chosen = selectedPlaceId
        ? candidates.find(
            (candidate) =>
              candidate.recommendationPlaceId === selectedPlaceId.toLowerCase(),
          )
        : this.winner.select(candidates);
      if (!chosen)
        throw new MeetupError(
          'INVALID_INPUT',
          'Select a displayed candidate or collect at least one vote',
        );
      const now = new Date();
      tx.meetup.finalize(
        actorId.toLowerCase(),
        {
          runId,
          recommendationPlaceId: chosen.recommendationPlaceId,
          canonicalCandidateKey: chosen.canonicalCandidateKey,
          scheduledAtSnapshot: run.scheduledAtSnapshot,
        },
        votes.map((vote) => vote.meetupParticipantId),
        now,
      );
      const actorParticipant = tx.meetup
        .snapshot()
        .participants.find(
          (participant) => participant.userId === actorId.toLowerCase(),
        );
      await this.recommendations.recordDecision({
        eventId: randomUUID(),
        runId,
        meetupParticipantId: actorParticipant?.id ?? null,
        eventType: 'MEETUP_PLACE_SELECTED',
        canonicalCandidateKey: chosen.canonicalCandidateKey,
        occurredAt: now,
      });
      return {
        meetupId,
        runId,
        recommendationPlaceId: chosen.recommendationPlaceId,
        canonicalCandidateKey: chosen.canonicalCandidateKey,
        chosenById: actorId.toLowerCase(),
        chosenAt: now.toISOString(),
        voteCount: chosen.voteCount,
      };
    });
  }
}
