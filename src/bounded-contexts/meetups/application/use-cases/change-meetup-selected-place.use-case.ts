import { Meetup } from '../../domain/aggregates/meetup.aggregate';
import { MeetupError } from '../../domain/errors/meetup.error';
import type { SelectedPlace } from '../../domain/value-objects/selected-place';
import { toMeetupDetail } from '../dto/meetup-response.dto';
import type { MeetupStorePort } from '../ports/persistence/meetup-store.port';
import type { PlaceDirectoryPort } from '../ports/place-directory.port';

export class ChangeMeetupSelectedPlaceUseCase {
  constructor(
    private readonly store: MeetupStorePort,
    private readonly places: PlaceDirectoryPort,
  ) {}

  async execute(actorId: string, meetupId: string, place: SelectedPlace) {
    actorId = actorId.toLowerCase();
    meetupId = meetupId.toLowerCase();
    const current = await this.store.findById(meetupId);
    if (!current) throw new MeetupError('MEETUP_NOT_FOUND', 'Meetup not found');
    Meetup.reconstitute(current).assertCanChangeDirectPlace(actorId);
    if (current.directPlace?.placeId === place.placeId)
      return toMeetupDetail(current, actorId);
    await this.places.verify(place.placeId);
    const state = await this.store.updateLocked(meetupId, (meetup) =>
      meetup.changeDirectPlace(actorId, place, new Date()) ? undefined : false,
    );
    return toMeetupDetail(state, actorId);
  }
}
