import {
  budgetSignal,
  resolvePerPersonLowerBound,
  validBudgetVnd,
  type PriceUnknownReason,
} from '../../domain/budget-evidence';
export {
  type PriceUnknownReason,
  budgetSignal,
  resolvePerPersonLowerBound,
  validBudgetVnd,
} from '../../domain/budget-evidence';
import type { PlacePriceObservation } from '../../domain/place-price-range';
import type { EligibleCandidate } from './candidate-filter';
import type {
  GroupRankerService,
  RankedCandidate,
  RankingStrategy,
} from './group-ranker.service';
import type { MemberFeature } from './member-utility.service';

export const BUDGET_SHADOW_VERSION = 'all-candidate-budget-shadow-v2';
const BUDGET_PENALTY = 0.05; // Capped experiment weight, subject to the quality gate.
export type BudgetShadowMeasurement = ReturnType<typeof measureBudgetShadow>;

export function measureBudgetShadow(input: {
  features: MemberFeature[];
  budgets: ReadonlyMap<string, number | null>;
  candidates: EligibleCandidate[];
  priceRanges: ReadonlyMap<string, PlacePriceObservation>;
  ranker: GroupRankerService;
  strategy: RankingStrategy;
  topK: number;
  seed: string;
  baseline: RankedCandidate[];
}) {
  const { candidates, priceRanges, budgets, features, baseline, topK } = input;
  const priceByCandidate = new Map(
    candidates.map(({ canonicalCandidateKey: key }) => [
      key,
      resolvePerPersonLowerBound(priceRanges.get(key)),
    ]),
  );
  const candidateUnknownReasons: Partial<Record<PriceUnknownReason, number>> =
    {};
  const categoryCoverage: Record<
    string,
    { candidates: number; rangePresent: number; perPerson: number }
  > = {};
  for (const candidate of candidates) {
    const key = candidate.canonicalCandidateKey;
    const category = candidate.taxonomyEvidence?.category ?? 'UNKNOWN';
    const counts = (categoryCoverage[category] ??= {
      candidates: 0,
      rangePresent: 0,
      perPerson: 0,
    });
    counts.candidates++;
    if (priceRanges.has(key)) counts.rangePresent++;
    const price = priceByCandidate.get(key)!;
    if ('reason' in price) {
      candidateUnknownReasons[price.reason] =
        (candidateUnknownReasons[price.reason] ?? 0) + 1;
    } else counts.perPerson++;
  }
  const closingByCandidate = new Map(
    candidates.map((candidate) => [
      candidate.canonicalCandidateKey,
      candidate.closingEvidence?.closingPenalty ?? 0,
    ]),
  );
  const overBudget = new Set<MemberFeature>();
  const pairUnknownReasons: Partial<
    Record<PriceUnknownReason | 'MISSING_BUDGET', number>
  > = {};
  let pairsEvaluable = 0;
  let possiblyOver = 0;
  for (const feature of features) {
    const key = feature.canonicalCandidateKey;
    const budget = budgets.get(feature.participantId);
    const price = priceByCandidate.get(key) ?? {
      reason: 'MISSING_RANGE' as const,
    };
    const signal = budgetSignal(budget, price);
    if (signal === 'UNKNOWN') {
      const reason = !validBudgetVnd(budget)
        ? 'MISSING_BUDGET'
        : 'reason' in price
          ? price.reason
          : undefined;
      if (reason)
        pairUnknownReasons[reason] = (pairUnknownReasons[reason] ?? 0) + 1;
    } else pairsEvaluable++;
    if (signal === 'POSSIBLY_OVER') {
      possiblyOver++;
      overBudget.add(feature);
    }
  }
  const shadow =
    possiblyOver > 0
      ? input.ranker.rank(
          features.map((feature) => {
            const penalty = overBudget.has(feature) ? BUDGET_PENALTY : 0;
            return {
              ...feature,
              // Set the shared value on every member before adding personal costs.
              sharedClosingPenalty:
                feature.sharedClosingPenalty ??
                closingByCandidate.get(feature.canonicalCandidateKey) ??
                0,
              personalBudgetPenalty: penalty,
              rankingUtility: Math.max(0, feature.rankingUtility - penalty),
            };
          }),
          input.strategy,
          topK,
          input.seed,
        )
      : baseline;
  const baselineTop = baseline.slice(0, topK);
  const shadowTop = shadow.slice(0, topK);
  const baselineKeys = new Set(
    baselineTop.map((value) => value.canonicalCandidateKey),
  );
  const summarize = (top: RankedCandidate[]) => {
    const first = top[0];
    return {
      withoutUsableRange: top.filter((value) => {
        const price = priceByCandidate.get(value.canonicalCandidateKey);
        return !price || 'reason' in price;
      }).length,
      firstAverageEtaSeconds: first?.avgEtaSeconds ?? null,
      firstBaselineLeastMisery:
        baseline.find(
          (value) =>
            value.canonicalCandidateKey === first?.canonicalCandidateKey,
        )?.leastMiseryUtility ?? null,
      firstRankingLeastMisery: first?.leastMiseryUtility ?? null,
    };
  };
  return {
    version: BUDGET_SHADOW_VERSION,
    validMembersWithBudget: [...budgets.values()].filter(validBudgetVnd).length,
    candidatesInScope: candidates.length,
    candidatesWithRange: candidates.filter(({ canonicalCandidateKey }) =>
      priceRanges.has(canonicalCandidateKey),
    ).length,
    candidatesWithUsableRange: [...priceByCandidate.values()].filter(
      (price) => 'lowerNanos' in price,
    ).length,
    candidateUnknownReasons,
    categoryCoverage,
    pairsInScope: features.length,
    pairUnknownReasons,
    pairsEvaluable,
    possiblyOver,
    topK: shadowTop.length,
    topKNew: shadowTop.filter(
      (value) => !baselineKeys.has(value.canonicalCandidateKey),
    ).length,
    topKPositionChanges: shadowTop.filter(
      (value, index) =>
        value.canonicalCandidateKey !==
        baselineTop[index]?.canonicalCandidateKey,
    ).length,
    baseline: summarize(baselineTop),
    shadow: summarize(shadowTop),
  };
}
