import { readFile } from 'node:fs/promises';
import {
  resolvePerPersonLowerBound,
  type PriceUnknownReason,
} from '../bounded-contexts/recommendations/application/services/budget-shadow';
import { classifyPlace } from '../bounded-contexts/recommendations/application/services/group-taxonomy';
import {
  mergePlacePriceObservation,
  type PlacePriceObservation,
} from '../bounded-contexts/recommendations/domain/place-price-range';
import { parseGooglePlacePriceRange } from '../bounded-contexts/recommendations/infrastructure/adapters/google-place-price-range';
import { GooglePlacesAdapter } from '../bounded-contexts/recommendations/infrastructure/adapters/google-places.adapter';

interface Observation {
  key: string;
  types: string[];
  primaryType?: string;
  range?: PlacePriceObservation;
}

function summarize(places: Iterable<Observation>) {
  const totals = { unique: 0, rangePresent: 0, parsedVnd: 0, perPerson: 0 };
  const categories: Record<string, typeof totals> = {};
  const unknownReasons: Partial<Record<PriceUnknownReason, number>> = {};
  for (const place of places) {
    const group =
      classifyPlace(place.types, place.primaryType ? [place.primaryType] : [])
        .roots[0] ?? 'UNKNOWN';
    const counts = (categories[group] ??= {
      unique: 0,
      rangePresent: 0,
      parsedVnd: 0,
      perPerson: 0,
    });
    for (const counter of [totals, counts]) {
      counter.unique++;
      if (place.range !== undefined) counter.rangePresent++;
      if (place.range && place.range !== 'CONFLICT') counter.parsedVnd++;
    }
    const evidence = resolvePerPersonLowerBound(place.range);
    if ('reason' in evidence) {
      unknownReasons[evidence.reason] =
        (unknownReasons[evidence.reason] ?? 0) + 1;
    } else {
      totals.perPerson++;
      counts.perPerson++;
    }
  }
  return { ...totals, unknownReasons, categories };
}

function record(places: Map<string, Observation>, place: Observation) {
  const previous = places.get(place.key);
  if (!previous) places.set(place.key, place);
  else if (place.range !== undefined)
    previous.range = mergePlacePriceObservation(previous.range, place.range);
}

async function nearby(path: string) {
  const input = JSON.parse(await readFile(path, 'utf8')) as {
    source?: string;
    requests?: number;
    places: Array<{
      id: string;
      types?: string[];
      primaryType?: string;
      priceRange?: unknown;
    }>;
  };
  const unique = new Map<string, Observation>();
  for (const place of input.places) {
    const observation = {
      key: place.id,
      types: place.types ?? [],
      primaryType: place.primaryType,
      range:
        place.priceRange === undefined
          ? undefined
          : parseGooglePlacePriceRange(place.priceRange, new Date()),
    };
    record(unique, observation);
  }
  console.log(
    JSON.stringify({
      mode: 'local-nearby',
      records: input.places.length,
      collectorRequests: input.requests,
      ...summarize(unique.values()),
    }),
  );
}

const AREAS = [
  { area: 'district-1', latitude: 10.7769, longitude: 106.7009 },
  { area: 'district-3', latitude: 10.7851, longitude: 106.6823 },
];
const QUERIES = [
  { query: 'nhà hàng Việt Nam', includedType: 'vietnamese_restaurant' },
  { query: 'rạp chiếu phim', includedType: 'movie_theater' },
  { query: 'bảo tàng', includedType: 'museum' },
  { query: 'công viên', includedType: 'park' },
  { query: 'sân tennis', includedType: 'tennis_court' },
  { query: 'quán cà phê', includedType: 'cafe' },
];
const MAX_ATTEMPTS = 12;

async function textSearch() {
  const apiKey =
    process.env.GOOGLE_MAPS_API_KEY || process.env.GOOGLE_PLACES_API_KEY;
  if (!apiKey) throw new Error('Google Places key is unavailable');
  const overall = new Map<string, Observation>();
  const segments = [];
  const statuses: Record<string, number> = {};
  let attempts = 0;
  let fieldMask: string | null = null;
  const adapter = new GooglePlacesAdapter(
    apiKey,
    async (url, init) => {
      if (attempts >= MAX_ATTEMPTS) throw new Error('Maximum attempts reached');
      attempts++;
      fieldMask = new Headers(init.headers).get('X-Goog-FieldMask');
      const response = await fetch(url, init);
      statuses[response.status] = (statuses[response.status] ?? 0) + 1;
      return response;
    },
    1,
  );
  for (const { area, ...center } of AREAS) {
    for (const query of QUERIES) {
      const started = performance.now();
      try {
        const { candidates, nextPageToken } = await adapter.searchPage({
          ...center,
          ...query,
          radiusMeters: 1200,
          includePrimaryType: true,
          includePriceRange: true,
        });
        const segment = new Map<string, Observation>();
        for (const candidate of candidates) {
          const observation = {
            key: candidate.providerPlaceId,
            types: candidate.categories,
            primaryType: candidate.primaryType,
            range: candidate.priceRange,
          };
          record(segment, observation);
          record(overall, { ...observation });
        }
        segments.push({
          area,
          query: query.includedType,
          morePages: Boolean(nextPageToken),
          elapsedMs: Math.round(performance.now() - started),
          ...summarize(segment.values()),
        });
      } catch {
        segments.push({
          area,
          query: query.includedType,
          outcome: 'failed',
          elapsedMs: Math.round(performance.now() - started),
        });
      }
    }
  }
  console.log(
    JSON.stringify({
      mode: 'live-text-search',
      maxAttempts: MAX_ATTEMPTS,
      attempts,
      statuses,
      networkOrTimeoutWithoutHttpStatus:
        attempts - Object.values(statuses).reduce((sum, n) => sum + n, 0),
      sku: 'Text Search Enterprise',
      fieldMask,
      listPriceEstimateUsdBeforeCredits: Number((attempts * 0.035).toFixed(3)),
      reconciledBillingUsd: null,
      ...summarize(overall.values()),
      segments,
    }),
  );
  if (!statuses['200']) process.exitCode = 1;
}

const args = process.argv.slice(2);
const run =
  args[0] === '--live'
    ? textSearch()
    : nearby(args[0] ?? 'outputs/place-data/hcmc-google-places.json');
void run.catch(() => {
  console.error(
    'Budget coverage failed. Check input availability or Places key configuration.',
  );
  process.exitCode = 1;
});
