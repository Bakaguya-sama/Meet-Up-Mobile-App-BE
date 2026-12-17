import { MeetupError } from '../errors/meetup.error';

export const PLACE_SELECTION_MODES = ['RECOMMENDATION', 'DIRECT'] as const;
export type PlaceSelectionMode = (typeof PLACE_SELECTION_MODES)[number];
export const GOOGLE_PLACE_ID = /^[A-Za-z0-9_-]{1,300}$/;

export interface SelectedPlace {
  provider: 'GOOGLE_PLACES';
  placeId: string;
}

export function assertRecommendationMode(mode?: PlaceSelectionMode): void {
  if (mode === 'DIRECT') {
    throw new MeetupError(
      'MEETUP_PLACE_SELECTION_MODE_MISMATCH',
      'This action requires a recommendation meetup',
    );
  }
}

export function assertDirectPlace(
  place?: SelectedPlace | null,
): asserts place is SelectedPlace {
  if (
    !place ||
    place.provider !== 'GOOGLE_PLACES' ||
    typeof place.placeId !== 'string' ||
    !GOOGLE_PLACE_ID.test(place.placeId)
  ) {
    throw new MeetupError(
      'INVALID_INPUT',
      'A valid Google place ID is required',
    );
  }
}
