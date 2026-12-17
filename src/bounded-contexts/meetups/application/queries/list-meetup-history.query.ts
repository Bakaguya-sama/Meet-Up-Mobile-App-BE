import type { RecommendationHistoryReader } from '../../../recommendations/application/public/recommendation-history-reader';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';
import { toMeetupHistoryItem } from '../dto/meetup-history-response.dto';

export class ListMeetupHistoryQuery {
  constructor(
    private readonly meetups: MeetupStorePort,
    private readonly recommendationHistory: RecommendationHistoryReader,
  ) {}

  async execute(
    actorId: string,
    offset: number,
    limit: number,
    filters?: { query?: string; placeTypes?: string[] },
  ) {
    const page = await this.meetups.listFinishedHistory({
      actorId: actorId.toLowerCase(),
      offset,
      limit,
      ...(filters?.query ? { query: filters.query } : {}),
      ...(filters?.placeTypes?.length
        ? { placeTypes: filters.placeTypes }
        : {}),
    });
    const references = page.items.flatMap((item) =>
      item.chosenRunId && item.chosenRecommendationPlaceId
        ? [
            {
              meetupId: item.id,
              runId: item.chosenRunId,
              recommendationPlaceId: item.chosenRecommendationPlaceId,
            },
          ]
        : [],
    );
    const snapshots = references.length
      ? await this.recommendationHistory.getSelectedPlaceSnapshots(references)
      : [];
    const snapshotsByPlaceId = new Map(
      snapshots.map((snapshot) => [snapshot.recommendationPlaceId, snapshot]),
    );
    const items = page.items.map((meetup) => {
      if (meetup.directPlace) return toMeetupHistoryItem(meetup);
      const place = meetup.chosenRecommendationPlaceId
        ? snapshotsByPlaceId.get(meetup.chosenRecommendationPlaceId)
        : undefined;
      if (
        !place ||
        place.meetupId !== meetup.id ||
        place.runId !== meetup.chosenRunId
      ) {
        throw new Error(
          'Selected recommendation snapshot is missing for finished meetup',
        );
      }
      return toMeetupHistoryItem(meetup, place);
    });
    return { items, total: page.total, offset, limit };
  }
}
