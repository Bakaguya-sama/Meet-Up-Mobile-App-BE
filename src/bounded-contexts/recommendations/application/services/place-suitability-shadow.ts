import {
  DAYLIGHT_VERSION,
  daylightAtScheduledTime,
} from '../../domain/daylight';
import {
  PARKING_OPTIONS,
  type PlaceAmenities,
} from '../../domain/place-amenities';
import type { EligibleCandidate } from './candidate-filter';
import type {
  GroupRankerService,
  RankedCandidate,
  RankingStrategy,
} from './group-ranker.service';
import type { MemberFeature } from './member-utility.service';

export const PLACE_SUITABILITY_VERSION = 'group-fit-shadow-v1';
const largeGroupSize = 10;
const groupPenalty = 0.05;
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

export function measurePlaceSuitabilityShadow(input: {
  candidates: readonly EligibleCandidate[];
  amenities: ReadonlyMap<string, PlaceAmenities>;
  expectedAttendeeCount: number | undefined;
  scheduledAt: Date;
  features: MemberFeature[];
  strategy: RankingStrategy;
  effectiveK: number;
  seed: string;
  baseline: RankedCandidate[];
  ranker: GroupRankerService;
}) {
  const keys = new Set(
    input.baseline.map((item) => item.canonicalCandidateKey),
  );
  const sharedPenalties = new Map<string, number>();
  const categories = new Map<
    string,
    {
      eligible: number;
      groupsRequested: number;
      goodForGroupsObserved: number;
      goodForGroupsKnown: number;
      reservableObserved: number;
      reservableKnown: number;
      parkingRequested: number;
      parkingObserved: number;
      parkingKnown: number;
      daylight: number;
      afterDark: number;
      daylightUnknown: number;
    }
  >();
  const groupFitKnown = new Set<string>();
  for (const candidate of input.candidates) {
    const key = candidate.canonicalCandidateKey;
    const category = candidate.taxonomyEvidence?.category ?? 'UNKNOWN';
    const counts = categories.get(category) ?? {
      eligible: 0,
      groupsRequested: 0,
      goodForGroupsObserved: 0,
      goodForGroupsKnown: 0,
      reservableObserved: 0,
      reservableKnown: 0,
      parkingRequested: 0,
      parkingObserved: 0,
      parkingKnown: 0,
      daylight: 0,
      afterDark: 0,
      daylightUnknown: 0,
    };
    categories.set(category, counts);
    counts.eligible++;
    const evidence = input.amenities.get(key);
    const profile = amenityProfileForCategory(category);
    if (profile === 'groups' && evidence) {
      if (evidence.groupsRequested) counts.groupsRequested++;
      if ('goodForGroups' in evidence) counts.goodForGroupsObserved++;
      if (typeof evidence.goodForGroups === 'boolean') {
        counts.goodForGroupsKnown++;
        groupFitKnown.add(key);
        if (
          keys.has(key) &&
          evidence.goodForGroups === false &&
          (input.expectedAttendeeCount ?? 0) >= largeGroupSize
        )
          sharedPenalties.set(key, groupPenalty);
      }
      if ('reservable' in evidence) counts.reservableObserved++;
      if (typeof evidence.reservable === 'boolean') counts.reservableKnown++;
    } else if (profile === 'parking' && evidence) {
      if (evidence.parkingRequested) counts.parkingRequested++;
      if (PARKING_OPTIONS.some((field) => field in evidence))
        counts.parkingObserved++;
      if (PARKING_OPTIONS.some((field) => typeof evidence[field] === 'boolean'))
        counts.parkingKnown++;
    }
    if (candidate.taxonomyEvidence?.exposure === 'OUTDOOR') {
      const daylight = daylightAtScheduledTime(candidate, input.scheduledAt);
      if (daylight === 'DAYLIGHT') counts.daylight++;
      else if (daylight === 'AFTER_DARK') counts.afterDark++;
      else counts.daylightUnknown++;
    }
  }
  const shadow = sharedPenalties.size
    ? input.ranker.rank(
        input.features,
        input.strategy,
        input.effectiveK,
        input.seed,
        sharedPenalties,
      )
    : input.baseline;
  const summarize = (ranking: RankedCandidate[]) => {
    const displayed = ranking.slice(0, input.effectiveK);
    return {
      meanEtaSeconds:
        displayed.reduce((sum, item) => sum + item.avgEtaSeconds, 0) /
        displayed.length,
      maxEtaSeconds: Math.max(...displayed.map((item) => item.maxEtaSeconds)),
      leastMisery: Math.min(
        ...displayed.map((item) => item.leastMiseryUtility),
      ),
      unknownGroupFit: displayed.filter(
        (item) => !groupFitKnown.has(item.canonicalCandidateKey),
      ).length,
    };
  };
  const baselineKeys = new Set(
    input.baseline
      .slice(0, input.effectiveK)
      .map((item) => item.canonicalCandidateKey),
  );
  return {
    version: PLACE_SUITABILITY_VERSION,
    daylightVersion: DAYLIGHT_VERSION,
    byCategory: Object.fromEntries(categories),
    penalizedCount: sharedPenalties.size,
    baseline: summarize(input.baseline),
    shadow: summarize(shadow),
    topKEntriesChanged: shadow
      .slice(0, input.effectiveK)
      .filter((item) => !baselineKeys.has(item.canonicalCandidateKey)).length,
  };
}
