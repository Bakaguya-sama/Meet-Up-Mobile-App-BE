import { daylightAtScheduledTime } from '../../domain/daylight';
import {
  amenityProfileForCategory,
  type PlaceAmenities,
} from '../../domain/place-amenities';
import type { PlacePriceObservation } from '../../domain/place-price-range';
import {
  calculateBudgetPenalty,
  calculateDaylightPenalty,
  calculateGroupFitPenalty,
  calculateParkingPenalty,
  calculateTravelPenalty,
  travelOverrun,
} from '../../domain/ranking-penalties';
import type { EligibleCandidate } from './candidate-filter';
import type {
  GroupRankerService,
  RankingStrategy,
} from './group-ranker.service';
import type { MemberFeature } from './member-utility.service';

export function rankWithPenalties(input: {
  features: MemberFeature[];
  candidates: readonly EligibleCandidate[];
  members: ReadonlyArray<{
    participantId: string;
    maxTravelSeconds?: number | null;
    travelMode?: string | null;
  }>;
  budgets: ReadonlyMap<string, number | null>;
  prices: ReadonlyMap<string, PlacePriceObservation>;
  amenities: ReadonlyMap<string, PlaceAmenities>;
  expectedAttendeeCount: number;
  scheduledAt: Date;
  evaluatedAt: Date;
  ranker: GroupRankerService;
  strategy: RankingStrategy;
  topK: number;
  seed: string;
}) {
  const members = new Map(
    input.members.map((member) => [member.participantId, member]),
  );
  const places = new Map(
    input.candidates.map((candidate) => {
      const key = candidate.canonicalCandidateKey;
      const profile = amenityProfileForCategory(
        candidate.taxonomyEvidence?.category ?? '',
      );
      const amenities = input.amenities.get(key);
      const outdoor = candidate.taxonomyEvidence?.exposure === 'OUTDOOR';
      return [
        key,
        {
          shared:
            calculateGroupFitPenalty(
              input.expectedAttendeeCount,
              profile === 'groups' ? amenities?.goodForGroups : undefined,
            ) +
            calculateDaylightPenalty(
              outdoor,
              outdoor &&
                daylightAtScheduledTime(candidate, input.scheduledAt) ===
                  'AFTER_DARK',
            ),
          parking:
            profile === 'parking' ? calculateParkingPenalty(amenities) : 0,
          price: input.prices.get(key),
        },
      ] as const;
    }),
  );
  let changed = false;
  const adjusted = input.features.map((feature) => {
    const member = members.get(feature.participantId);
    const place = places.get(feature.canonicalCandidateKey);
    const penalty =
      calculateTravelPenalty(feature.etaSeconds, member?.maxTravelSeconds) +
      calculateBudgetPenalty(
        input.budgets.get(feature.participantId),
        place?.price,
        input.evaluatedAt,
      ) +
      (place?.shared ?? 0) +
      (member?.travelMode === 'DRIVE' ? (place?.parking ?? 0) : 0);
    const rankingUtility = Math.max(0, feature.rankingUtility - penalty);
    if (rankingUtility === feature.rankingUtility) return feature;
    changed = true;
    return {
      ...feature,
      rankingUtility,
      sharedClosingPenalty:
        feature.sharedClosingPenalty ??
        feature.memberUtility - feature.rankingUtility,
      rankingPenalty: feature.rankingUtility - rankingUtility,
    };
  });
  const rank = (features: MemberFeature[]) =>
    input.ranker.rank(features, input.strategy, input.topK, input.seed);
  const baseline = rank(input.features);
  const unchanged = { features: input.features, ranking: baseline, baseline };
  if (!changed) return unchanged;

  const ranking = rank(adjusted);
  const before = baseline[0];
  const after = ranking[0];
  if (
    before &&
    after &&
    before.canonicalCandidateKey !== after.canonicalCandidateKey
  ) {
    const summarize = (key: string) => {
      let overCount = 0;
      let overSeconds = 0;
      let leastMisery = 1;
      for (const feature of input.features) {
        if (feature.canonicalCandidateKey !== key) continue;
        const overrun = travelOverrun(
          feature.etaSeconds,
          members.get(feature.participantId)?.maxTravelSeconds,
        );
        if (overrun > 0) overCount++;
        overSeconds += overrun;
        leastMisery = Math.min(leastMisery, feature.rankingUtility);
      }
      return { overCount, overSeconds, leastMisery };
    };
    const original = summarize(before.canonicalCandidateKey);
    const next = summarize(after.canonicalCandidateKey);
    if (
      next.overCount > original.overCount ||
      next.overSeconds > original.overSeconds ||
      after.maxEtaSeconds - before.maxEtaSeconds > 120 ||
      original.leastMisery - next.leastMisery > 0.03 + 1e-12
    )
      return unchanged;
  }
  return { features: adjusted, ranking, baseline };
}
