export const PLACE_DIRECTORY = Symbol('PLACE_DIRECTORY');

export interface PlaceSearchInput {
  query: string;
  pageSize?: number;
  pageToken?: string;
}

export interface PlaceSummary {
  placeId: string;
  displayName: string;
  formattedAddress?: string;
  location?: { latitude: number; longitude: number };
  googleMapsUri?: string;
  attributions?: Array<{ provider?: string; providerUri?: string }>;
}

export interface PlaceDetails extends PlaceSummary {
  rating?: number;
  userRatingCount?: number;
  regularOpeningHours?: { weekdayDescriptions: string[] };
}

export interface PlaceDirectoryPort {
  search(input: PlaceSearchInput): Promise<{
    places: PlaceSummary[];
    nextPageToken: string | null;
  }>;
  details(placeId: string): Promise<PlaceDetails>;
  verify(placeId: string): Promise<void>;
}
