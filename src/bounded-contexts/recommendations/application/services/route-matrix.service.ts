import {
  ProviderBudgetExceeded,
  type ProviderAccounting,
} from './provider-accounting';
import type {
  RouteDestination,
  RouteBatchResult,
  RouteFailure,
  RouteFeature,
  RouteMatrixPort,
  RouteOrigin,
  RoutingPreference,
} from '../ports/route-matrix.port';
import { RecommendationError } from '../../domain/recommendation.error';
import { RouteBatchPlanner } from './route-batch-planner';

export interface RoutableCandidate {
  canonicalCandidateKey: string;
  routes: RouteFeature[];
}

export interface RouteMatrixOutcome {
  candidates: RoutableCandidate[];
  failures: RouteFailure[];
  effectiveK: number;
  warnings: string[];
  batchCount: number;
  elementCount: number;
  requestedRoutingPreference: RoutingPreference;
  effectiveRoutingPreference: RoutingPreference;
}

interface CheckedDestination {
  destination: RouteDestination;
  result: RouteBatchResult;
}

interface RadiusSearchRoutes {
  preference: RoutingPreference;
  checked: Map<string, CheckedDestination>;
}

export class RouteMatrixService {
  constructor(
    private readonly provider: RouteMatrixPort,
    private readonly planner: RouteBatchPlanner,
    private readonly requestedRoutingPreference: RoutingPreference = 'TRAFFIC_UNAWARE',
  ) {}

  forRadiusSearch(
    origins: RouteOrigin[],
    requestedK: number,
    accounting?: ProviderAccounting,
  ) {
    const state: RadiusSearchRoutes = {
      preference: this.requestedRoutingPreference,
      checked: new Map(),
    };
    return (destinations: RouteDestination[]) =>
      this.calculate(origins, destinations, requestedK, accounting, state);
  }

  async calculate(
    origins: RouteOrigin[],
    destinations: RouteDestination[],
    requestedK: number,
    accounting?: ProviderAccounting,
    search?: RadiusSearchRoutes,
  ): Promise<RouteMatrixOutcome> {
    if (!Number.isInteger(requestedK) || requestedK <= 0) {
      throw new RecommendationError(
        'INVALID_ROUTE_MATRIX_INPUT',
        'requestedK must be a positive integer',
      );
    }
    const preference = search?.preference ?? this.requestedRoutingPreference;
    try {
      return await this.calculateWithPreference(
        origins,
        destinations,
        requestedK,
        preference,
        accounting,
        search,
      );
    } catch (error) {
      if (
        error instanceof ProviderBudgetExceeded ||
        preference !== 'TRAFFIC_AWARE'
      )
        throw routeError(error);
      accounting?.recordTrafficFallback();
      if (search) {
        search.preference = 'TRAFFIC_UNAWARE';
        search.checked.clear();
      }
      try {
        const fallback = await this.calculateWithPreference(
          origins,
          destinations,
          requestedK,
          'TRAFFIC_UNAWARE',
          accounting,
          search,
        );
        return {
          ...fallback,
          requestedRoutingPreference: 'TRAFFIC_AWARE',
          warnings: [
            ...new Set([...fallback.warnings, 'TRAFFIC_DATA_UNAVAILABLE']),
          ],
        };
      } catch (fallbackError) {
        throw routeError(fallbackError);
      }
    }
  }

  private async calculateWithPreference(
    origins: RouteOrigin[],
    destinations: RouteDestination[],
    requestedK: number,
    routingPreference: RoutingPreference,
    accounting?: ProviderAccounting,
    search?: RadiusSearchRoutes,
  ): Promise<RouteMatrixOutcome> {
    const featureByPair = new Map<string, RouteFeature>();
    const failureByPair = new Map<string, RouteFailure>();
    const unchecked = destinations.filter((destination) => {
      const previous = search?.checked.get(destination.canonicalCandidateKey);
      if (
        !previous ||
        previous.destination.latitude !== destination.latitude ||
        previous.destination.longitude !== destination.longitude
      )
        return true;
      for (const feature of previous.result.features)
        featureByPair.set(pairKey(feature), feature);
      for (const failure of previous.result.failures)
        failureByPair.set(pairKey(failure), failure);
      return false;
    });
    const batches =
      !search || unchecked.length
        ? this.planner
            .plan(origins, unchecked)
            .map((batch) => ({ ...batch, routingPreference }))
        : [];
    for (const batch of batches) {
      accounting?.recordLogical('routes');
      const result = accounting
        ? await this.provider.calculateBatch(batch, accounting)
        : await this.provider.calculateBatch(batch);
      for (const feature of result.features) {
        validateFeature(feature);
        insertUnique(featureByPair, pairKey(feature), feature);
      }
      for (const failure of result.failures) {
        if (
          search &&
          !['ROUTE_NOT_FOUND', '5'].includes(failure.providerCode ?? '')
        )
          throw routeError(undefined);
        insertUnique(failureByPair, pairKey(failure), failure);
      }
      for (const origin of batch.origins) {
        for (const destination of batch.destinations) {
          const key = pairKey({
            participantId: origin.participantId,
            canonicalCandidateKey: destination.canonicalCandidateKey,
          });
          if (!featureByPair.has(key) && !failureByPair.has(key)) {
            if (search) throw routeError(undefined);
            failureByPair.set(key, {
              participantId: origin.participantId,
              canonicalCandidateKey: destination.canonicalCandidateKey,
              status: 'NO_ROUTE',
              providerCode: 'MISSING_ELEMENT',
            });
          }
        }
      }
    }
    const candidates = destinations.flatMap((destination) => {
      const routes: RouteFeature[] = [];
      const failures: RouteFailure[] = [];
      for (const origin of origins) {
        const key = pairKey({
          participantId: origin.participantId,
          canonicalCandidateKey: destination.canonicalCandidateKey,
        });
        const route = featureByPair.get(key);
        const failure = failureByPair.get(key);
        if (route) routes.push(route);
        if (failure) failures.push(failure);
      }
      search?.checked.set(destination.canonicalCandidateKey, {
        destination,
        result: { features: routes, failures },
      });
      return routes.length === origins.length
        ? [{ canonicalCandidateKey: destination.canonicalCandidateKey, routes }]
        : [];
    });
    if (!candidates.length && !search) {
      throw new RecommendationError(
        'NO_ROUTABLE_CANDIDATES',
        'No candidate has a valid route for every member',
      );
    }
    const effectiveK = Math.min(requestedK, candidates.length);
    return {
      candidates,
      failures: [...failureByPair.values()].sort((a, b) =>
        pairKey(a).localeCompare(pairKey(b)),
      ),
      effectiveK,
      warnings: [
        ...(effectiveK < requestedK ? ['RESULT_COUNT_BELOW_REQUESTED_K'] : []),
        ...(search && routingPreference !== this.requestedRoutingPreference
          ? ['TRAFFIC_DATA_UNAVAILABLE']
          : []),
      ],
      batchCount:
        unchecked.length === destinations.length
          ? batches.length
          : this.planner.plan(origins, destinations).length,
      elementCount: origins.length * destinations.length,
      requestedRoutingPreference: this.requestedRoutingPreference,
      effectiveRoutingPreference: routingPreference,
    };
  }
}

function routeError(error: unknown): RecommendationError {
  if (
    error instanceof RecommendationError &&
    error.code === 'NO_ROUTABLE_CANDIDATES'
  )
    return error;
  return new RecommendationError(
    'ROUTE_MATRIX_UNAVAILABLE',
    'Route matrix could not be calculated',
  );
}

function pairKey(value: {
  participantId: string;
  canonicalCandidateKey: string;
}) {
  return `${value.participantId}\u0000${value.canonicalCandidateKey}`;
}

function insertUnique<T>(map: Map<string, T>, key: string, value: T) {
  if (map.has(key)) {
    throw new RecommendationError(
      'ROUTE_MATRIX_UNAVAILABLE',
      'Route provider returned a duplicate matrix element',
    );
  }
  map.set(key, value);
}

function validateFeature(feature: RouteFeature) {
  if (
    !Number.isFinite(feature.etaSeconds) ||
    feature.etaSeconds < 0 ||
    !Number.isFinite(feature.distanceMeters) ||
    feature.distanceMeters < 0
  ) {
    throw new RecommendationError(
      'ROUTE_MATRIX_UNAVAILABLE',
      'Route provider returned an invalid numeric value',
    );
  }
}
