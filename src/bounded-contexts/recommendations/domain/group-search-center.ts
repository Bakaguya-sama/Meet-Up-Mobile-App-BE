export interface SearchCoordinates {
  latitude: number;
  longitude: number;
}

export function calculateAverageSearchCenter(
  members: readonly SearchCoordinates[],
): SearchCoordinates {
  // The context must already enforce a non-empty set of valid locations.
  const ordered = [...members].sort(
    (left, right) =>
      left.longitude - right.longitude || left.latitude - right.latitude,
  );
  const anchor = ordered[0].longitude;
  let latitude = 0;
  let longitude = 0;
  for (const member of ordered) {
    latitude += member.latitude;
    longitude += anchor + wrapLongitude(member.longitude - anchor);
  }
  return {
    latitude: latitude / ordered.length,
    longitude: wrapLongitude(longitude / ordered.length),
  };
}

function wrapLongitude(longitude: number) {
  return longitude >= -180 && longitude < 180
    ? longitude
    : ((((longitude + 180) % 360) + 360) % 360) - 180;
}

export function searchRadiusLevels(
  initialMeters: number,
  maximumMeters: number,
  expansionStepMeters: number,
  maxExpansions: number,
): number[] {
  const radii = [initialMeters];
  for (let step = 1; step <= maxExpansions; step++) {
    const radius = Math.min(
      initialMeters + step * expansionStepMeters,
      maximumMeters,
    );
    if (radius === radii.at(-1)) break;
    radii.push(radius);
  }
  return radii;
}
