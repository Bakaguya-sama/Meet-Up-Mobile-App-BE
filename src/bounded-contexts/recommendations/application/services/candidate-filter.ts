import type { CandidateTaxonomyEvidence } from '../../domain/recommendation-run';
import { classifyPlace } from './group-taxonomy';
import type { NormalizedOpeningHours } from '../ports/place-search.port';
import type {
  ClosingEvidence,
  ScheduledOpeningEvidence,
  ScheduledOpeningStatus,
} from '../../domain/temporal-context';

export interface RawCandidate {
  provider: string;
  providerPlaceId: string;
  name: string;
  latitude: number;
  longitude: number;
  providerTypes: string[];
  primaryType?: string;
  sourceBranch?: string;
  sourceCategory: string;
  sourcePage: number;
  sourceSearchRadiusMeters?: number;
  businessStatus?:
    'OPERATIONAL' | 'CLOSED_TEMPORARILY' | 'CLOSED_PERMANENTLY' | 'UNKNOWN';
  rating0To5?: number;
  userRatingCount?: number;
  currentOpen?: boolean;
  currentOpeningHours?: NormalizedOpeningHours;
  regularOpeningHours?: NormalizedOpeningHours;
  timeZoneId?: string;
  utcOffsetMinutes?: number;
}

export interface EligibleCandidate extends RawCandidate {
  canonicalCandidateKey: string;
  distanceFromSearchCenterMeters: number;
  matchedRequiredCategories: string[];
  sourceCategories: string[];
  sourcePages: number[];
  normalizedTags: string[];
  taxonomyEvidence?: CandidateTaxonomyEvidence;
  scheduledOpeningStatus?: ScheduledOpeningStatus;
  openingEvidence?: ScheduledOpeningEvidence;
  closingEvidence?: ClosingEvidence;
}

export interface FilteredCandidateAudit {
  candidate: EligibleCandidate;
  reason: 'CLOSED_PERMANENTLY' | 'OUTSIDE_RADIUS' | 'CATEGORY_MISMATCH';
}

export interface CandidateFilterOutcome {
  eligible: EligibleCandidate[];
  filtered: FilteredCandidateAudit[];
}

export function filterCandidates(
  input: RawCandidate[],
  center: { latitude: number; longitude: number },
  radiusMeters: number,
  categories: string[],
): EligibleCandidate[] {
  return filterCandidatesWithAudit(input, center, radiusMeters, categories)
    .eligible;
}

export function filterCandidatesWithAudit(
  input: RawCandidate[],
  center: { latitude: number; longitude: number },
  radiusMeters: number,
  categories: string[],
): CandidateFilterOutcome {
  const merged = new Map<
    string,
    {
      sources: Set<string>;
      pages: Set<number>;
      records: RawCandidate[];
    }
  >();
  for (const item of input) {
    if (
      !item.providerPlaceId ||
      !Number.isFinite(item.latitude) ||
      !Number.isFinite(item.longitude)
    )
      continue;
    const key = `${item.provider}:${item.providerPlaceId}`;
    const current = merged.get(key) ?? {
      sources: new Set<string>(),
      pages: new Set<number>(),
      records: [],
    };
    current.records.push(item);
    current.sources.add(item.sourceCategory);
    current.pages.add(item.sourcePage);
    merged.set(key, current);
  }
  const normalized = [...merged.entries()]
    .map(([canonicalCandidateKey, item]) => {
      const detail = classifyRecords(item.records);
      const candidate = detail.candidate;
      return {
        ...candidate,
        canonicalCandidateKey,
        distanceFromSearchCenterMeters: haversine(center, candidate),
        matchedRequiredCategories: detail.roots.filter((root) =>
          categories.includes(root),
        ),
        sourceCategories: [...item.sources].sort(),
        sourcePages: [...item.pages].sort((a, b) => a - b),
        normalizedTags: detail.tags,
        taxonomyEvidence: detail.taxonomyEvidence,
      };
    })
    .sort((a, b) =>
      a.canonicalCandidateKey.localeCompare(b.canonicalCandidateKey),
    );
  const eligible: EligibleCandidate[] = [];
  const filtered: FilteredCandidateAudit[] = [];
  for (const candidate of normalized) {
    const reason =
      candidate.businessStatus === 'CLOSED_PERMANENTLY'
        ? 'CLOSED_PERMANENTLY'
        : candidate.distanceFromSearchCenterMeters > radiusMeters
          ? 'OUTSIDE_RADIUS'
          : candidate.matchedRequiredCategories.length === 0
            ? 'CATEGORY_MISMATCH'
            : null;
    if (reason) filtered.push({ candidate, reason });
    else eligible.push(candidate);
  }
  return { eligible, filtered };
}

function classifyRecords(records: RawCandidate[]) {
  const types = [
    ...new Set(records.flatMap((record) => record.providerTypes)),
  ].sort();
  const primaryTypes = [
    ...new Set(
      records.flatMap((record) =>
        record.primaryType ? [record.primaryType] : [],
      ),
    ),
  ].sort();
  const { roots, tags, exposure, foodApplicability } = classifyPlace(
    types,
    primaryTypes,
  );
  const queries = [
    ...new Set(
      records.map((record) =>
        JSON.stringify({
          group: record.sourceCategory,
          branch: record.sourceBranch ?? record.sourceCategory,
          page: record.sourcePage,
          ...(record.sourceSearchRadiusMeters !== undefined && {
            searchRadiusMeters: record.sourceSearchRadiusMeters,
          }),
        }),
      ),
    ),
  ]
    .sort()
    .map(
      (value) =>
        JSON.parse(value) as CandidateTaxonomyEvidence['queries'][number],
    );
  const candidate = [...records].sort((left, right) =>
    JSON.stringify(left).localeCompare(JSON.stringify(right)),
  )[0];
  return {
    candidate: { ...candidate, providerTypes: types },
    roots,
    tags,
    taxonomyEvidence: {
      category: roots[0] ?? 'UNKNOWN',
      primaryTypes,
      queries,
      exposure,
      foodApplicability,
    },
  };
}

function haversine(
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number {
  const rad = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * rad;
  const dLon = (b.longitude - a.longitude) * rad;
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.latitude * rad) *
      Math.sin(dLon / 2) ** 2;
  return (
    2 *
    6_371_000 *
    Math.atan2(
      Math.sqrt(Math.min(1, Math.max(0, value))),
      Math.sqrt(1 - Math.min(1, Math.max(0, value))),
    )
  );
}
