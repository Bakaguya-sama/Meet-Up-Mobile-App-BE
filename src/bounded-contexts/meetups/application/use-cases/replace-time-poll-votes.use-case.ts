import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';

export class ReplaceTimePollVotesUseCase {
  constructor(private readonly store: MeetupStorePort) {}

  async execute(
    actorId: string,
    meetupId: string,
    optionIds: string[],
    expectedCollectionCycle?: number,
  ) {
    const normalized = optionIds.map((id) => id.toLowerCase()).sort();
    await this.store.updateLocked(meetupId, (meetup) => {
      meetup.assertVisible(actorId.toLowerCase());
      meetup.assertCollectionCycle(expectedCollectionCycle);
      meetup.replaceTimePollVotes(
        actorId.toLowerCase(),
        normalized,
        new Date(),
      );
      return false; // Persist the vote replacement without writing the meetup row.
    });
    return { optionIds: normalized };
  }
}
