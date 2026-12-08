import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { PRIMARY_TYPE_GROUPS } from './google-meetup-primary-types';

const endpoint = 'https://places.googleapis.com/v1/places:searchNearby';
// Approximate central HCMC grid, interleaved to spread early requests across the area.
const points = Array.from({ length: 96 }, (_, i) => {
  const index = (i * 37) % 96;
  return {
    latitude: 10.68 + Math.floor(index / 12) * 0.025,
    longitude: 106.57 + (index % 12) * 0.025,
  };
});
const fields = [
  'id',
  'displayName',
  'types',
  'primaryType',
  'priceLevel',
  'priceRange',
  'location',
  'formattedAddress',
  'rating',
  'userRatingCount',
  'businessStatus',
];

type Place = {
  id?: string;
  types?: string[];
  primaryType?: string;
  priceLevel?: string;
  priceRange?: unknown;
  [key: string]: unknown;
};

function integer(name: string, fallback: number, max: number): number {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > max)
    throw new Error(`${name} must be an integer between 1 and ${max}`);
  return value;
}

async function main(): Promise<void> {
  const limit = integer('GOOGLE_PLACES_LIMIT', 100, 1000);
  // Nearby Search allows at most 50 primary types per request.
  const batches = PRIMARY_TYPE_GROUPS.flatMap(({ name, types }) =>
    Array.from({ length: Math.ceil(types.length / 50) }, (_, index) => ({
      name: `${name}-${index + 1}`,
      types: types.slice(index * 50, (index + 1) * 50),
    })),
  );
  if (!batches.length || batches.some((batch) => !batch.types.length))
    throw new Error('Primary type filter batches must not be empty');
  const maxRequests = integer(
    'GOOGLE_PLACES_MAX_REQUESTS',
    96,
    points.length * batches.length,
  );
  const maxResultCount = Math.min(20, Math.ceil(limit / batches.length));
  const output = resolve(
    process.argv[2] ?? 'outputs/place-data/hcmc-google-places.json',
  );
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key)
    throw new Error('Set GOOGLE_PLACES_API_KEY before running this script.');
  const places = new Map<string, Place>();
  let requests = 0;
  let errorMessage: string | undefined;
  for (let index = 0; index < points.length * batches.length; index++) {
    const center = points[index % points.length];
    const batch =
      batches[(index + Math.floor(index / points.length)) % batches.length];
    if (requests >= maxRequests || places.size >= limit) break;
    requests++;
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask': fields
            .map((field) => `places.${field}`)
            .join(','),
        },
        body: JSON.stringify({
          includedPrimaryTypes: batch.types,
          maxResultCount,
          languageCode: 'vi',
          regionCode: 'VN',
          locationRestriction: { circle: { center, radius: 1200 } },
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (!response.ok)
        throw new Error(
          `Google Places returned HTTP ${response.status}: ${(await response.text()).slice(0, 500)}`,
        );
      const data = (await response.json()) as { places?: Place[] };
      if (data.places !== undefined && !Array.isArray(data.places))
        throw new Error('Invalid places response');
      for (const place of data.places ?? []) {
        if (typeof place.id === 'string' && !places.has(place.id))
          places.set(place.id, place);
        if (places.size >= limit) break;
      }
      process.stdout.write(
        `${requests}/${maxRequests} requests, ${places.size}/${limit} unique places: ${batch.name} @ ${center.latitude.toFixed(3)}, ${center.longitude.toFixed(3)}\n`,
      );
    } catch (error) {
      errorMessage = error instanceof Error ? error.message : String(error);
      break;
    }
  }
  const typeCounts: Record<string, number> = {};
  const primaryTypeCounts: Record<string, number> = {};
  for (const place of places.values()) {
    for (const type of new Set(place.types ?? []))
      typeCounts[type] = (typeCounts[type] ?? 0) + 1;
    if (place.primaryType)
      primaryTypeCounts[place.primaryType] =
        (primaryTypeCounts[place.primaryType] ?? 0) + 1;
  }
  await mkdir(dirname(output), { recursive: true });
  await writeFile(
    output,
    `${JSON.stringify({ source: 'Google Places API (New) Nearby Search', generatedAt: new Date().toISOString(), primaryTypeFilterSource: 'https://developers.google.com/maps/documentation/places/web-service/place-types', primaryTypeFilterGroups: PRIMARY_TYPE_GROUPS, requestedLimit: limit, requests, count: places.size, incomplete: Boolean(errorMessage) || places.size < limit, ...(errorMessage ? { error: errorMessage } : {}), typeCounts, primaryTypeCounts, places: [...places.values()] }, null, 2)}\n`,
    'utf8',
  );
  process.stdout.write(`Saved ${places.size} places to ${output}\n`);
  if (errorMessage) {
    process.stderr.write(`${errorMessage}\n`);
    process.exitCode = 1;
  }
}

main().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
