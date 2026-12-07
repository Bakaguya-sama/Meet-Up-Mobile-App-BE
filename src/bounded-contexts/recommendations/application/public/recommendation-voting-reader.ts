export type VotingCandidate = {
  recommendationPlaceId: string;
  canonicalCandidateKey: string;
  rank: number;
  maxEtaSeconds: number;
  groupUtility: number;
};

export type VotingRecommendationRun = {
  meetupId: string;
  runId: string;
  preferenceRound?: number | null;
  membershipKey?: string;
  scheduledAtSnapshot: Date;
  scheduleRevisionSnapshot?: number | null;
  collectionCycleSnapshot?: number | null;
  isStale: boolean;
  preferenceFingerprint?: string | null;
  candidates: VotingCandidate[];
};

export type RecommendationDecisionFeedback = {
  eventId: string;
  runId: string;
  meetupParticipantId: string | null;
  eventType: 'PLACE_VOTED' | 'VOTE_CHANGED' | 'MEETUP_PLACE_SELECTED';
  canonicalCandidateKey: string;
  fromCanonicalCandidateKey?: string;
  occurredAt: Date;
};

/** Public, privacy-minimal recommendation contract for meetup voting. */
export abstract class RecommendationVotingReader {
  /** Records audit feedback in the same transaction as the meetup decision. */
  abstract recordDecision(input: RecommendationDecisionFeedback): Promise<void>;

  /** Settle an overdue run under the caller's meetup lock, or indicate it still owns the slot. */
  abstract settleBeforeNewCollection(
    meetupId: string,
    runId: string,
    now: Date,
  ): Promise<boolean>;

  abstract getDisplayedRun(
    meetupId: string,
    runId: string,
  ): Promise<VotingRecommendationRun | null>;
}
