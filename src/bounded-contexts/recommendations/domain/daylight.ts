export type Daylight = 'DAYLIGHT' | 'AFTER_DARK' | 'UNKNOWN';
export const DAYLIGHT_VERSION = 'solar-elevation-v1';
const radians = Math.PI / 180;
const hourMs = 3_600_000;

/** Approximate solar elevation using the NOAA fractional-year equations. */
export function daylightAtScheduledTime(
  place: { latitude: number; longitude: number; timeZoneId?: string },
  scheduledAt: Date,
): Daylight {
  const { latitude, longitude } = place;
  if (
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180 ||
    !Number.isFinite(scheduledAt.getTime())
  )
    return 'UNKNOWN';
  const inHcmc =
    latitude >= 10.3 &&
    latitude <= 11.2 &&
    longitude >= 106.3 &&
    longitude <= 107.1;
  const timeZone =
    place.timeZoneId ?? (inHcmc ? 'Asia/Ho_Chi_Minh' : undefined);
  if (!timeZone) return 'UNKNOWN';
  try {
    const date = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(scheduledAt);
    const part = (key: string) =>
      Number(date.find((value) => value.type === key)?.value);
    const year = part('year');
    const start = Date.UTC(year, 0, 1);
    const day =
      (Date.UTC(year, part('month') - 1, part('day')) - start) / (24 * hourMs);
    const daysInYear = (Date.UTC(year + 1, 0, 1) - start) / (24 * hourMs);
    const hourUtc =
      scheduledAt.getUTCHours() +
      scheduledAt.getUTCMinutes() / 60 +
      scheduledAt.getUTCSeconds() / 3600;
    const solarHour = (((hourUtc + longitude / 15) % 24) + 24) % 24;
    const angle = ((2 * Math.PI) / daysInYear) * (day + (solarHour - 12) / 24);
    const equation =
      229.18 *
      (0.000075 +
        0.001868 * Math.cos(angle) -
        0.032077 * Math.sin(angle) -
        0.014615 * Math.cos(2 * angle) -
        0.040849 * Math.sin(2 * angle));
    const declination =
      0.006918 -
      0.399912 * Math.cos(angle) +
      0.070257 * Math.sin(angle) -
      0.006758 * Math.cos(2 * angle) +
      0.000907 * Math.sin(2 * angle) -
      0.002697 * Math.cos(3 * angle) +
      0.00148 * Math.sin(3 * angle);
    const hourAngle = ((solarHour * 60 + equation) / 4 - 180) * radians;
    const lat = latitude * radians;
    const elevationSine =
      Math.sin(lat) * Math.sin(declination) +
      Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle);
    // Include the standard refraction/solar disk allowance at the horizon.
    return elevationSine >= Math.sin(-0.833 * radians)
      ? 'DAYLIGHT'
      : 'AFTER_DARK';
  } catch (error) {
    if (error instanceof RangeError) return 'UNKNOWN';
    throw error;
  }
}
