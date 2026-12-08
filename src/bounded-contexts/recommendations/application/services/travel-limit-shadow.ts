import type {
  GroupRankerService,
  RankedCandidate,
  RankingStrategy,
} from './group-ranker.service';
import type { MemberFeature } from './member-utility.service';

export const TRAVEL_SHADOW_VERSION = 'travel-overrun-shadow-v1';
export const TRAVEL_SHADOW_WEIGHT = 0.1;

function validLimit(limit: number | null | undefined): limit is number {
  return typeof limit === 'number' && Number.isSafeInteger(limit) && limit > 0;
}

export function travelOverrunRatio(
  eta: number,
  limit: number | null | undefined,
): number | null {
  return validLimit(limit) ? Math.max(0, eta - limit) / limit : null;
}

export function applyTravelShadow(
  features: MemberFeature[],
  limits: ReadonlyMap<string, number | null | undefined>,
  closing: ReadonlyMap<string, number>,
): MemberFeature[] {
  // With no known limits, keep the exact baseline policy including its tie breaks.
  if (
    !features.some((feature) => validLimit(limits.get(feature.participantId)))
  )
    return features;
  return features.map((feature) => {
    const ratio = travelOverrunRatio(
      feature.etaSeconds,
      limits.get(feature.participantId),
    );
    const penalty = TRAVEL_SHADOW_WEIGHT * Math.min(1, ratio ?? 0);
    return {
      ...feature,
      sharedClosingPenalty: closing.get(feature.canonicalCandidateKey) ?? 0,
      personalTravelPenalty: penalty,
      rankingUtility: Math.max(0, feature.rankingUtility - penalty),
    };
  });
}

export type TravelShadowMeasurement = ReturnType<typeof measureTravelShadow>;

export function measureTravelShadow(input: {
  features: MemberFeature[];
  ranker: GroupRankerService;
  strategy: RankingStrategy;
  topK: number;
  seed: string;
  baseline: RankedCandidate[];
  limits: ReadonlyMap<string, number | null | undefined>;
  closing: ReadonlyMap<string, number>;
}) {
  const { features, ranker, strategy, topK, seed, baseline, limits, closing } =
    input;
  const shadow = ranker.rank(
    applyTravelShadow(features, limits, closing),
    strategy,
    topK,
    seed,
  );
  const known = [...limits.values()].filter(validLimit).length;
  const baselineTop = baseline.slice(0, topK);
  const shadowTop = shadow.slice(0, topK);
  const baselineKeys = new Set(
    baselineTop.map((candidate) => candidate.canonicalCandidateKey),
  );

  const summarize = (candidate?: RankedCandidate) => {
    if (!candidate) return null;
    const excess = features.flatMap((feature) => {
      const limit = limits.get(feature.participantId);
      return feature.canonicalCandidateKey ===
        candidate.canonicalCandidateKey && validLimit(limit)
        ? [Math.max(0, feature.etaSeconds - limit)]
        : [];
    });
    const overLimit = excess.filter((value) => value > 0).length;
    return {
      overLimit,
      withKnownLimit: excess.length,
      overLimitRate: excess.length ? overLimit / excess.length : null,
      maxMinutesOver: excess.length ? Math.max(...excess) / 60 : null,
      totalMinutesOver: excess.length
        ? excess.reduce((sum, value) => sum + value, 0) / 60
        : null,
      averageEtaSeconds: candidate.avgEtaSeconds,
      leastMiseryUtility: candidate.leastMiseryUtility,
      baselinePolicyLeastMisery:
        baseline.find(
          (item) =>
            item.canonicalCandidateKey === candidate.canonicalCandidateKey,
        )?.leastMiseryUtility ?? null,
    };
  };
  return {
    version: TRAVEL_SHADOW_VERSION,
    weight: TRAVEL_SHADOW_WEIGHT,
    members: limits.size,
    known,
    unknown: limits.size - known,
    topK: shadowTop.length,
    topKNew: shadowTop.filter(
      (candidate) => !baselineKeys.has(candidate.canonicalCandidateKey),
    ).length,
    topKPositionChanges: shadowTop.filter(
      (candidate, i) =>
        candidate.canonicalCandidateKey !==
        baselineTop[i]?.canonicalCandidateKey,
    ).length,
    baseline: summarize(baselineTop[0]),
    shadow: summarize(shadowTop[0]),
  };
}
