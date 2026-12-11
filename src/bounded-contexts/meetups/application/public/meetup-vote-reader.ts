export interface RunVoteSummary {
  countsByPlaceId: Record<string, number>;
  myVoteRecommendationPlaceId: string | null;
}

/** Public voting contract for other contexts; no persistence objects escape. */
export abstract class MeetupVoteReader {
  abstract getRunVoteSummary(
    meetupId: string,
    runId: string,
    viewerParticipantId: string | null,
  ): Promise<RunVoteSummary>;
}
