export const MEETUP_TRAVEL_MODES = ['TWO_WHEELER', 'DRIVE'] as const;
export type MeetupTravelMode = (typeof MEETUP_TRAVEL_MODES)[number];

export function isMeetupTravelMode(value: unknown): value is MeetupTravelMode {
  return value === 'TWO_WHEELER' || value === 'DRIVE';
}
