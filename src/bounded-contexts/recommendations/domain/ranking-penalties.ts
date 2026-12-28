import { budgetSignal, resolvePerPersonLowerBound } from './budget-evidence';
import { PARKING_OPTIONS, type PlaceAmenities } from './place-amenities';
import type { PlacePriceObservation } from './place-price-range';

export const RANKING_PENALTY_VERSION = 'recommendation-engine-v3';

const MAX_TRAVEL_PENALTY = 0.075;
const MAX_GROUP_FIT_PENALTY = 0.025;
const FULL_GROUP_PENALTY_SIZE = 10;
const BUDGET_PENALTY = 0.025;
const DAYLIGHT_PENALTY = 0.01;
const PARKING_PENALTY = 0.01;

export function travelOverrun(
  etaSeconds: number,
  limit: number | null | undefined,
) {
  return Number.isFinite(etaSeconds) &&
    etaSeconds >= 0 &&
    typeof limit === 'number' &&
    Number.isFinite(limit) &&
    limit > 0
    ? Math.max(0, etaSeconds - limit)
    : 0;
}

export function calculateTravelPenalty(
  etaSeconds: number,
  limit: number | null | undefined,
) {
  const overrun = travelOverrun(etaSeconds, limit);
  return typeof limit === 'number' && overrun > 0
    ? MAX_TRAVEL_PENALTY * Math.min(1, overrun / limit)
    : 0;
}

export function calculateGroupFitPenalty(
  count: number,
  goodForGroups?: boolean | null,
) {
  return Number.isInteger(count) && count >= 2 && goodForGroups === false
    ? MAX_GROUP_FIT_PENALTY *
        Math.min(1, (count - 1) / (FULL_GROUP_PENALTY_SIZE - 1))
    : 0;
}

export function calculateBudgetPenalty(
  budget: number | null | undefined,
  price: PlacePriceObservation | undefined,
  requestedAt: Date,
) {
  if (
    !price ||
    price === 'CONFLICT' ||
    price.source !== 'verified-place-price' ||
    !price.expiresAt ||
    !(
      price.observedAt.getTime() <= requestedAt.getTime() &&
      requestedAt.getTime() < price.expiresAt.getTime()
    )
  )
    return 0;
  return budgetSignal(budget, resolvePerPersonLowerBound(price)) ===
    'POSSIBLY_OVER'
    ? BUDGET_PENALTY
    : 0;
}

export function calculateDaylightPenalty(outdoor: boolean, afterDark: boolean) {
  return outdoor && afterDark ? DAYLIGHT_PENALTY : 0;
}

export function calculateParkingPenalty(amenities: PlaceAmenities | undefined) {
  return PARKING_OPTIONS.every((option) => amenities?.[option] === false)
    ? PARKING_PENALTY
    : 0;
}
