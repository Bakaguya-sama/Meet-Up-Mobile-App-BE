import {
  ProviderBudgetExceeded,
  type ProviderAccounting,
  type ProviderRequestProfile,
} from '../../application/services/provider-accounting';
import { providerHttpAttempt } from './provider-http-attempt';
import { Injectable, Logger } from '@nestjs/common';
import type {
  RouteBatchRequest,
  RouteBatchResult,
  RouteMatrixPort,
} from '../../application/ports/route-matrix.port';
import { RecommendationError } from '../../domain/recommendation.error';

const ROUTE_MATRIX_URL =
  'https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix';
const FIELD_MASK = [
  'originIndex',
  'destinationIndex',
  'status',
  'condition',
  'distanceMeters',
  'duration',
  'staticDuration',
  'fallbackInfo',
].join(',');

export type RoutesFetch = (
  url: string,
  init: RequestInit,
) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

interface GoogleRouteElement {
  originIndex?: unknown;
  destinationIndex?: unknown;
  status?: { code?: unknown; message?: unknown };
  condition?: unknown;
  distanceMeters?: unknown;
  duration?: unknown;
  staticDuration?: unknown;
}

@Injectable()
export class GoogleRoutesAdapter implements RouteMatrixPort {
  private readonly logger = new Logger(GoogleRoutesAdapter.name);

  constructor(
    private readonly apiKey: string,
    private readonly request: RoutesFetch = fetch,
    private readonly maxAttempts = 2,
    private readonly timeoutMs = 8_000,
    private readonly endpoint = ROUTE_MATRIX_URL,
  ) {}

  async calculateBatch(
    input: RouteBatchRequest,
    accounting?: ProviderAccounting,
  ): Promise<RouteBatchResult> {
    if (!this.apiKey) {
      throw new RecommendationError(
        'ROUTE_MATRIX_UNAVAILABLE',
        'Google Routes API is not configured',
      );
    }
    const mode = input.travelMode === 'DRIVE' ? 'drive' : 'two-wheeler';
    const traffic =
      input.routingPreference === 'TRAFFIC_AWARE' ? 'aware' : 'unaware';
    const profile: ProviderRequestProfile = `routes-${mode}-${traffic}`;
    const elements = input.origins.length * input.destinations.length;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      try {
        if (attempt > 1) await accounting?.waitBeforeRetry();
        const { response, data } = await providerHttpAttempt(
          accounting,
          {
            operation: 'routes',
            profile,
            elements,
            retry: attempt > 1,
            timeoutMs: this.timeoutMs,
          },
          (signal) =>
            this.request(this.endpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': this.apiKey,
                'X-Goog-FieldMask': FIELD_MASK,
              },
              body: JSON.stringify({
                origins: input.origins.map(toWaypoint),
                destinations: input.destinations.map(toWaypoint),
                travelMode: input.travelMode,
                routingPreference: input.routingPreference,
              }),
              signal,
            }),
          async (response) => {
            const payload: unknown = await response.json();
            if (!Array.isArray(payload))
              throw new Error('Invalid route response');
            const entries = payload as GoogleRouteElement[];
            const result = normalize(entries, input);
            const entryErrors = entries
              .filter(({ status }) => {
                const code = status?.code;
                // NOT_FOUND is handled as a normal unavailable route.
                return typeof code === 'number' && code !== 0 && code !== 5;
              })
              .slice(0, 3)
              .map(({ status }) => ({
                code: status?.code,
                message: redactMessage(status?.message, this.apiKey),
              }));
            if (entryErrors.length) {
              this.logger.warn({
                event: 'google_routes_element_error',
                attempt,
                profile,
                elements,
                httpStatus: response.status,
                entryErrors,
              });
            }
            return result;
          },
          async (response) => {
            const payload: unknown = await response
              .json()
              .catch(() => undefined);
            const googleError = readGoogleError(payload);
            this.logger.warn({
              event: 'google_routes_http_error',
              attempt,
              profile,
              elements,
              httpStatus: response.status,
              googleStatus: redactMessage(googleError?.status, this.apiKey),
              googleReasons: Array.isArray(googleError?.details)
                ? googleError.details
                    .flatMap((detail) => {
                      const reason = redactMessage(
                        asRecord(detail)?.reason,
                        this.apiKey,
                      );
                      return reason ? [reason] : [];
                    })
                    .slice(0, 5)
                : undefined,
              message: redactMessage(googleError?.message, this.apiKey),
            });
          },
        );
        if (!response.ok) {
          if (response.status < 500 && response.status !== 429) break;
          continue;
        }
        return data!;
      } catch (error) {
        if (error instanceof ProviderBudgetExceeded) throw error;
        const failure = asRecord(error);
        this.logger.warn({
          event: 'google_routes_attempt_failed',
          attempt,
          profile,
          elements,
          errorName: redactMessage(failure?.name, this.apiKey),
          causeCode: redactMessage(asRecord(failure?.cause)?.code, this.apiKey),
          message: redactMessage(failure?.message ?? error, this.apiKey),
        });
      }
    }
    throw new RecommendationError(
      'ROUTE_MATRIX_UNAVAILABLE',
      'Google Routes could not compute the route matrix',
    );
  }
}

function readGoogleError(payload: unknown) {
  const value = Array.isArray(payload)
    ? (payload.find((entry: unknown) => asRecord(entry)?.error) ?? payload[0])
    : payload;
  const record = asRecord(value);
  return asRecord(record?.error) ?? record;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object'
    ? (value as Record<string, unknown>)
    : undefined;
}

function redactMessage(value: unknown, apiKey: string): string | undefined {
  if (typeof value !== 'string') return undefined;
  // Google can echo request values in validation errors.
  return value
    .replaceAll(apiKey, '[redacted]')
    .replace(/\bAIza[\w-]{20,}\b/g, '[redacted]')
    .replace(
      /\b(lat(?:itude)?|l(?:ng|on(?:gitude)?))["']?\s*[:=]\s*["']?[+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi,
      '$1=[redacted]',
    )
    .replace(/[+-]?\d+\.\d+(?:e[+-]?\d+)?/gi, '[redacted]')
    .replace(/\b[+-]?\d+\s*,\s*[+-]?\d+\b/g, '[redacted]')
    .replace(/[\r\n\t]+/g, ' ')
    .slice(0, 500);
}

function toWaypoint(value: { latitude: number; longitude: number }) {
  return {
    waypoint: {
      location: {
        latLng: {
          latitude: value.latitude,
          longitude: value.longitude,
        },
      },
    },
  };
}

function normalize(
  elements: GoogleRouteElement[],
  input: RouteBatchRequest,
): RouteBatchResult {
  const features: RouteBatchResult['features'] = [];
  const failures: RouteBatchResult['failures'] = [];
  for (const element of elements) {
    const originIndex = asIndex(element.originIndex, input.origins.length);
    const destinationIndex = asIndex(
      element.destinationIndex,
      input.destinations.length,
    );
    if (originIndex === null || destinationIndex === null) {
      throw new RecommendationError(
        'ROUTE_MATRIX_UNAVAILABLE',
        'Google Routes returned an invalid matrix index',
      );
    }
    const participantId = input.origins[originIndex].participantId;
    const canonicalCandidateKey =
      input.destinations[destinationIndex].canonicalCandidateKey;
    const etaSeconds = parseDuration(element.duration);
    const staticDurationSeconds = parseDuration(element.staticDuration);
    const distanceMeters =
      typeof element.distanceMeters === 'number'
        ? element.distanceMeters
        : Number.NaN;
    const statusCode =
      typeof element.status?.code === 'number' ? element.status.code : 0;
    if (
      element.condition === 'ROUTE_EXISTS' &&
      statusCode === 0 &&
      Number.isFinite(etaSeconds) &&
      etaSeconds >= 0 &&
      Number.isFinite(distanceMeters) &&
      distanceMeters >= 0
    ) {
      features.push({
        participantId,
        canonicalCandidateKey,
        etaSeconds,
        distanceMeters,
        status: 'OK',
        ...(Number.isFinite(staticDurationSeconds) && staticDurationSeconds >= 0
          ? { staticDurationSeconds }
          : {}),
      });
    } else {
      failures.push({
        participantId,
        canonicalCandidateKey,
        status: 'NO_ROUTE',
        ...(statusCode && statusCode !== 5
          ? { providerCode: String(statusCode) }
          : element.condition === 'ROUTE_NOT_FOUND' || statusCode === 5
            ? { providerCode: 'ROUTE_NOT_FOUND' }
            : typeof element.condition === 'string'
              ? { providerCode: element.condition }
              : {}),
      });
    }
  }
  return { features, failures };
}

function asIndex(value: unknown, length: number): number | null {
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) < length
    ? Number(value)
    : null;
}

function parseDuration(value: unknown): number {
  if (typeof value !== 'string' || !/^\d+(?:\.\d+)?s$/.test(value))
    return Number.NaN;
  return Number(value.slice(0, -1));
}
