/** Ephemeral evidence kept outside persisted candidate and ranking snapshots. */
export type PlacePriceRange = {
  currency: 'VND';
  lowerNanos: bigint;
  upperNanos: bigint | null;
  observedAt: Date;
} & (
  | { source: 'google-places-text-search'; basis?: never }
  | {
      source: 'verified-place-price';
      expiresAt?: Date;
      basis:
        'PER_PERSON' | 'FREE_ADMISSION' | 'PER_HOUR' | 'PER_GROUP' | 'PER_ROOM';
    }
);

export type PlacePriceObservation = PlacePriceRange | null | 'CONFLICT';

export function mergePlacePriceObservation(
  prior: PlacePriceObservation | undefined,
  next: PlacePriceObservation,
): PlacePriceObservation {
  if (prior === undefined || prior === next) return next;
  if (
    prior &&
    prior !== 'CONFLICT' &&
    next &&
    next !== 'CONFLICT' &&
    prior.lowerNanos === next.lowerNanos &&
    prior.upperNanos === next.upperNanos &&
    prior.currency === next.currency &&
    prior.source === next.source &&
    prior.basis === next.basis
  )
    return prior.observedAt >= next.observedAt ? prior : next;
  return 'CONFLICT';
}
