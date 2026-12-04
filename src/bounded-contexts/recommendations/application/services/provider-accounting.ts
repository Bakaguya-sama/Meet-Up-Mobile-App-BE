import { performance } from 'node:perf_hooks';

export const PROVIDER_BUDGET_VERSION = 'provider-budget-v1';

export interface ProviderBudgetPolicy {
  placesAttempts: number;
  routesAttempts: number;
  routeElements: number;
  concurrency: number;
  deadlineMs: number;
}

export type ProviderOperation = 'places' | 'routes';
type PlaceRequestProfile =
  | 'places-text-basic-mask'
  | 'places-text-basic-mask-primary-type'
  | 'places-text-current-opening-mask-primary-type'
  | 'places-text-scheduled-opening-mask-primary-type'
  | 'places-text-current-opening-mask'
  | 'places-text-scheduled-opening-mask';

export type ProviderRequestProfile =
  | PlaceRequestProfile
  | `${PlaceRequestProfile}-price-range`
  | `${PlaceRequestProfile | `${PlaceRequestProfile}-price-range`}-amenities-${'groups' | 'parking'}`
  | 'routes-drive-unaware'
  | 'routes-drive-aware'
  | 'routes-two-wheeler-unaware'
  | 'routes-two-wheeler-aware';

type StopReason =
  'attempt_limit' | 'element_limit' | 'concurrency_limit' | 'deadline';
export type AttemptOutcome =
  | 'success'
  | 'rate_limited'
  | 'server_error'
  | 'client_error'
  | 'timeout'
  | 'network_error'
  | 'invalid_response';

export class ProviderBudgetExceeded extends Error {
  constructor(readonly reason: StopReason) {
    super('Recommendation provider budget exhausted');
  }
}

export interface ProviderAttemptMeasurement {
  sequence: number;
  profile: ProviderRequestProfile;
  elements: number;
  retry: boolean;
  outcome?: AttemptOutcome;
  httpStatus?: number;
}

/** One instance per newly reserved run. All reservations are synchronous. */
export class ProviderAccounting {
  private readonly attempts = { places: 0, routes: 0 };
  private readonly logical = { places: 0, routes: 0 };
  private readonly outcomes: Partial<Record<AttemptOutcome, number>> = {};
  private readonly profiles: Partial<
    Record<ProviderRequestProfile, { attempts: number; elements: number }>
  > = {};
  private readonly blocked: Partial<Record<StopReason, number>> = {};
  private active = 0;
  private routeElements = 0;
  retrievedCandidates = 0;
  private retries = 0;
  private trafficFallbacks = 0;
  private readonly startedAt: number;

  constructor(
    private readonly policy?: ProviderBudgetPolicy,
    private readonly now: () => number = () => performance.now(),
    private readonly observeAttempt?: (
      event: ProviderAttemptMeasurement,
    ) => void,
  ) {
    this.startedAt = now();
  }

  recordLogical(operation: ProviderOperation): void {
    this.logical[operation]++;
  }

  recordTrafficFallback(): void {
    this.trafficFallbacks++;
  }

  async waitBeforeRetry(): Promise<void> {
    if (!this.policy) return;
    const backoffMs = 150;
    if (this.remaining() <= backoffMs) this.stop('deadline');
    await new Promise<void>((resolve) => setTimeout(resolve, backoffMs));
  }

  begin(
    operation: ProviderOperation,
    profile: ProviderRequestProfile,
    elements: number,
    retry: boolean,
    timeoutMs: number,
  ) {
    const remaining = this.remaining();
    if (remaining <= 0) this.stop('deadline');
    if (this.policy) {
      const limit =
        operation === 'places'
          ? this.policy.placesAttempts
          : this.policy.routesAttempts;
      if (this.attempts[operation] >= limit) this.stop('attempt_limit');
      if (this.routeElements + elements > this.policy.routeElements)
        this.stop('element_limit');
      if (this.active >= this.policy.concurrency)
        this.stop('concurrency_limit');
    }

    this.active++;
    this.attempts[operation]++;
    this.routeElements += elements;
    if (retry) this.retries++;
    const totals = (this.profiles[profile] ??= { attempts: 0, elements: 0 });
    totals.attempts++;
    totals.elements += elements;
    const event = {
      sequence: this.attempts.places + this.attempts.routes,
      profile,
      elements,
      retry,
    };
    this.observeAttempt?.(event);
    return {
      timeoutMs: Math.max(1, Math.floor(Math.min(timeoutMs, remaining))),
      finish: (outcome: AttemptOutcome, httpStatus?: number) => {
        this.active--;
        this.observeAttempt?.({ ...event, outcome, httpStatus });
        this.outcomes[outcome] = (this.outcomes[outcome] ?? 0) + 1;
      },
    };
  }

  snapshot() {
    return {
      policyVersion: this.policy ? PROVIDER_BUDGET_VERSION : 'observe-v1',
      policy: this.policy,
      logical: { ...this.logical },
      attempts: { ...this.attempts },
      routeElements: this.routeElements,
      retries: this.retries,
      trafficFallbacks: this.trafficFallbacks,
      outcomes: { ...this.outcomes },
      profiles: structuredClone(this.profiles),
      blocked: { ...this.blocked },
      estimatedCost: null,
      invoicedCost: null,
    };
  }

  remaining(): number {
    return this.policy
      ? this.policy.deadlineMs - (this.now() - this.startedAt)
      : Infinity;
  }

  private stop(reason: StopReason): never {
    this.blocked[reason] = (this.blocked[reason] ?? 0) + 1;
    throw new ProviderBudgetExceeded(reason);
  }
}
