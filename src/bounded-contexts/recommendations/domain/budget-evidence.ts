import type { PlacePriceObservation } from './place-price-range';

const NANOS_PER_VND = 1_000_000_000n;

export function validBudgetVnd(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 2_147_483_647
  );
}

export type PriceUnknownReason =
  | 'MISSING_RANGE'
  | 'INVALID_RANGE'
  | 'CONFLICTING_RANGE'
  | 'UNKNOWN_UNIT'
  | 'NON_PERSON_UNIT'
  | 'NOMINAL_RANGE';

export function resolvePerPersonLowerBound(
  observation: PlacePriceObservation | undefined,
): { lowerNanos: bigint } | { reason: PriceUnknownReason } {
  if (observation === undefined) return { reason: 'MISSING_RANGE' };
  if (observation === null) return { reason: 'INVALID_RANGE' };
  if (observation === 'CONFLICT') return { reason: 'CONFLICTING_RANGE' };
  const { currency, lowerNanos, upperNanos } = observation;
  if (
    currency !== 'VND' ||
    lowerNanos < 0n ||
    (upperNanos !== null && upperNanos <= lowerNanos)
  ) {
    return { reason: 'INVALID_RANGE' };
  }
  if (observation.source === 'google-places-text-search')
    return { reason: 'UNKNOWN_UNIT' };
  if (observation.basis === 'FREE_ADMISSION') {
    return lowerNanos === 0n && upperNanos === null
      ? { lowerNanos }
      : { reason: 'INVALID_RANGE' };
  }
  if (observation.basis !== 'PER_PERSON') return { reason: 'NON_PERSON_UNIT' };
  return lowerNanos > NANOS_PER_VND
    ? { lowerNanos }
    : { reason: 'NOMINAL_RANGE' };
}

export function budgetSignal(
  budget: number | null | undefined,
  price: ReturnType<typeof resolvePerPersonLowerBound>,
) {
  if (!validBudgetVnd(budget) || 'reason' in price) return 'UNKNOWN';
  return price.lowerNanos > BigInt(budget) * NANOS_PER_VND
    ? 'POSSIBLY_OVER'
    : 'NO_EVIDENCE_OVER';
}
