import type { RecommendationHistoryReader } from '../../../recommendations/application/public/recommendation-history-reader';
import { MeetupError } from '../../domain/errors/meetup.error';
import { toMeetupDetail } from '../dto/meetup-response.dto';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';

export class GetMeetupDetailQuery {
  constructor(
    private readonly store: MeetupStorePort,
    private readonly history?: RecommendationHistoryReader,
  ) {}
  async execute(actorId: string, meetupId: string) {
    const state = await this.store.findVisible(
      meetupId.toLowerCase(),
      actorId.toLowerCase(),
    );
    if (!state) throw new MeetupError('MEETUP_NOT_FOUND', 'Meetup not found');
    const detail = toMeetupDetail(state, actorId);
    if (
      !state.chosenRunId ||
      !state.chosenRecommendationPlaceId ||
      !this.history
    )
      return detail;
    const [place] = await this.history.getSelectedPlaceSnapshots([
      {
        meetupId: state.id,
        runId: state.chosenRunId,
        recommendationPlaceId: state.chosenRecommendationPlaceId,
      },
    ]);
    return place
      ? {
          ...detail,
          selectedPlace: {
            provider: place.provider,
            placeId: place.providerPlaceId,
            name: place.name,
          },
        }
      : detail;
  }
}
