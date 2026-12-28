export const PARKING_OPTIONS = [
  'freeParkingLot',
  'paidParkingLot',
  'freeStreetParking',
  'paidStreetParking',
  'valetParking',
  'freeGarageParking',
  'paidGarageParking',
] as const;

export type AmenityName =
  'goodForGroups' | 'reservable' | (typeof PARKING_OPTIONS)[number];
export type PlaceAmenities = Partial<Record<AmenityName, boolean | null>> & {
  groupsRequested?: true;
  parkingRequested?: true;
};
export const AMENITY_FIELDS = [
  'goodForGroups',
  'reservable',
  ...PARKING_OPTIONS,
] as const;

/** Null marks conflicting evidence across observations. Missing fields are neutral. */
export function mergePlaceAmenities(
  left: PlaceAmenities | undefined,
  right: PlaceAmenities,
): PlaceAmenities {
  const merged = {
    ...left,
    ...(right.groupsRequested && { groupsRequested: true as const }),
    ...(right.parkingRequested && { parkingRequested: true as const }),
  };
  for (const field of AMENITY_FIELDS) {
    const value = right[field];
    if (value === undefined) continue;
    const previous = merged[field];
    merged[field] = previous === undefined || previous === value ? value : null;
  }
  return merged;
}

const groupCategories = [
  'food',
  'coffee',
  'dessert',
  'bar',
  'entertainment',
  'live_music',
];
const parkingCategories = ['movie', 'mall', 'culture'];

export function amenityProfileForCategory(category: string) {
  if (groupCategories.includes(category)) return 'groups' as const;
  if (parkingCategories.includes(category)) return 'parking' as const;
  return undefined;
}
