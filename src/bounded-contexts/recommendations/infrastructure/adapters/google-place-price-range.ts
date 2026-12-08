import type { PlacePriceRange } from '../../domain/place-price-range';

const NANOS_PER_UNIT = 1_000_000_000n;
const MAX_INT64 = 9_223_372_036_854_775_807n;

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseVndMoney(value: unknown): bigint | null {
  const money = asObject(value);
  if (money?.currencyCode !== 'VND') return null;
  // Protobuf JSON can omit scalar fields with their default zero value.
  const units = money.units === undefined ? '0' : money.units;
  const nanos = money.nanos === undefined ? 0 : money.nanos;
  if (
    typeof units !== 'string' ||
    !/^(0|[1-9][0-9]{0,18})$/.test(units) ||
    typeof nanos !== 'number' ||
    !Number.isInteger(nanos) ||
    nanos < 0 ||
    nanos >= 1_000_000_000
  )
    return null;
  const whole = BigInt(units);
  return whole <= MAX_INT64 ? whole * NANOS_PER_UNIT + BigInt(nanos) : null;
}

export function parseGooglePlacePriceRange(
  value: unknown,
  observedAt: Date,
): PlacePriceRange | null {
  const range = asObject(value);
  if (!range) return null;
  const lowerNanos = parseVndMoney(range.startPrice);
  if (lowerNanos === null) return null;
  const upperNanos =
    range.endPrice === undefined ? null : parseVndMoney(range.endPrice);
  if (
    range.endPrice !== undefined &&
    (upperNanos === null || upperNanos <= lowerNanos)
  )
    return null;
  return {
    currency: 'VND',
    lowerNanos,
    upperNanos,
    source: 'google-places-text-search',
    observedAt,
  };
}
