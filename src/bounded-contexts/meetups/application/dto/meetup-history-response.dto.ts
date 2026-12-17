import type { MeetupHistoryRecord } from '../ports/persistence/meetup-store.port';
import type { SelectedPlaceHistorySnapshot } from '../../../recommendations/application/public/recommendation-history-reader';

export function toMeetupHistoryItem(
  meetup: MeetupHistoryRecord,
  place?: SelectedPlaceHistorySnapshot,
) {
  return {
    meetupId: meetup.id,
    placeSelectionMode: meetup.placeSelectionMode ?? 'RECOMMENDATION',
    title: meetup.title,
    description: meetup.description,
    placeType: meetup.placeType,
    scheduledAt: meetup.scheduledAt.toISOString(),
    finishedAt: meetup.finishedAt.toISOString(),
    selectedPlace: place
      ? {
          recommendationPlaceId: place.recommendationPlaceId,
          canonicalCandidateKey: place.canonicalCandidateKey,
          provider: place.provider,
          providerPlaceId: place.providerPlaceId,
          name: place.name,
          placeId: place.providerPlaceId,
        }
      : meetup.directPlace!,
  };
}
