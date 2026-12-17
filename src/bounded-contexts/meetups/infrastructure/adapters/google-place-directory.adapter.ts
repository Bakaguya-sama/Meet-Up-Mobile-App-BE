import type {
  PlaceDetails,
  PlaceDirectoryPort,
  PlaceSearchInput,
} from '../../application/ports/place-directory.port';
import { MeetupError } from '../../domain/errors/meetup.error';
import { GOOGLE_PLACE_ID } from '../../domain/value-objects/selected-place';

const endpoint = 'https://places.googleapis.com/v1/places';
const summaryFields = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'googleMapsUri',
  'attributions',
];
const detailsFields = [
  ...summaryFields,
  'rating',
  'userRatingCount',
  'regularOpeningHours.weekdayDescriptions',
];

interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  googleMapsUri?: string;
  attributions?: Array<{ provider?: string; providerUri?: string }>;
  rating?: number;
  userRatingCount?: number;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  businessStatus?: string;
}

export class GooglePlaceDirectoryAdapter implements PlaceDirectoryPort {
  constructor(
    private readonly apiKey: string,
    private readonly dispatch: typeof fetch = fetch,
    private readonly timeoutMs = 3000,
  ) {}

  async search({ query, pageSize, pageToken }: PlaceSearchInput) {
    const result = await this.request<{
      places?: GooglePlace[];
      nextPageToken?: string;
    }>(
      ':searchText',
      [...summaryFields.map((field) => 'places.' + field), 'nextPageToken'],
      { textQuery: query, pageSize: pageSize ?? 10, pageToken },
    );
    if (result.places !== undefined && !Array.isArray(result.places))
      throw unavailable();
    return {
      places: (result.places ?? []).flatMap((place) => {
        const summary = normalizePlace(place);
        return summary ? [summary] : [];
      }),
      nextPageToken:
        typeof result.nextPageToken === 'string' ? result.nextPageToken : null,
    };
  }

  async details(placeId: string): Promise<PlaceDetails> {
    const place = await this.request<GooglePlace>(
      '/' + encodeURIComponent(placeId),
      detailsFields,
    );
    const summary = normalizePlace(place);
    if (!summary) throw unavailable();
    const weekdays = place.regularOpeningHours?.weekdayDescriptions;
    return {
      ...summary,
      ...(Number.isFinite(place.rating) && { rating: place.rating }),
      ...(Number.isInteger(place.userRatingCount) && {
        userRatingCount: place.userRatingCount,
      }),
      ...(Array.isArray(weekdays) && {
        regularOpeningHours: { weekdayDescriptions: weekdays },
      }),
    };
  }

  async verify(placeId: string) {
    const place = await this.request<GooglePlace>(
      '/' + encodeURIComponent(placeId),
      ['id', 'businessStatus'],
    );
    if (typeof place.id !== 'string' || !GOOGLE_PLACE_ID.test(place.id))
      throw unavailable();
    if (place.businessStatus === 'CLOSED_PERMANENTLY') {
      throw new MeetupError(
        'PLACE_NOT_FOUND',
        'The selected place is permanently closed',
      );
    }
  }

  private async request<T>(
    path: string,
    fields: string[],
    body?: object,
  ): Promise<T> {
    if (!this.apiKey) throw unavailable();
    let response: Response;
    try {
      response = await this.dispatch(endpoint + path, {
        method: body ? 'POST' : 'GET',
        headers: {
          'X-Goog-Api-Key': this.apiKey,
          'X-Goog-FieldMask': fields.join(','),
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw unavailable();
    }
    if (!body && response.status === 404) {
      throw new MeetupError('PLACE_NOT_FOUND', 'Google place not found');
    }
    if (body && response.status === 400) {
      throw new MeetupError(
        'INVALID_INPUT',
        'Google rejected the search query or page token',
      );
    }
    if (!response.ok) throw unavailable();
    try {
      const payload: unknown = await response.json();
      if (!payload || typeof payload !== 'object' || Array.isArray(payload))
        throw unavailable();
      return payload as T;
    } catch {
      throw unavailable();
    }
  }
}

function normalizePlace(place: GooglePlace) {
  if (
    typeof place?.id !== 'string' ||
    !GOOGLE_PLACE_ID.test(place.id) ||
    typeof place.displayName?.text !== 'string' ||
    !place.displayName.text.trim()
  )
    return null;
  return {
    placeId: place.id,
    displayName: place.displayName.text,
    ...(typeof place.formattedAddress === 'string' && {
      formattedAddress: place.formattedAddress,
    }),
    ...(Number.isFinite(place.location?.latitude) &&
      Number.isFinite(place.location?.longitude) && {
        location: place.location,
      }),
    ...(typeof place.googleMapsUri === 'string' && {
      googleMapsUri: place.googleMapsUri,
    }),
    ...(Array.isArray(place.attributions) && {
      attributions: place.attributions,
    }),
  };
}

function unavailable() {
  return new MeetupError(
    'PLACE_LOOKUP_UNAVAILABLE',
    'Google Places is temporarily unavailable',
  );
}
