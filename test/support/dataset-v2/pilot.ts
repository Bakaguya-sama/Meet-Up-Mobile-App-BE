import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { GooglePlacesAdapter } from '../../../src/bounded-contexts/recommendations/infrastructure/adapters/google-places.adapter';
import { GoogleRoutesAdapter } from '../../../src/bounded-contexts/recommendations/infrastructure/adapters/google-routes.adapter';
import { OpenMeteoWeatherAdapter } from '../../../src/bounded-contexts/recommendations/infrastructure/adapters/open-meteo-weather.adapter';
import type { RouteMatrixPort } from '../../../src/bounded-contexts/recommendations/application/ports/route-matrix.port';
import { runFixture, tag, type Fixture } from './harness';

const limits = { places: 60, routes: 400, weather: 60 };
type Provider = keyof typeof limits;
type Usage = Record<Provider, number>;
const emptyUsage = (): Usage => ({ places: 0, routes: 0, weather: 0 });
const upperEstimate = (usage: Usage) =>
  (usage.places * 40 + usage.routes * 15) / 1000;
const pilotCases: Array<{ id: string; fixture: Fixture }> = [
  { id: 'smoke-coffee-drive', fixture: { topK: 2, tags: [[tag('coffee')]] } },
  {
    id: 'smoke-park-mixed',
    fixture: {
      topK: 2,
      mixed: true,
      tags: [[tag('park')]],
      filters: { weatherPolicy: 'WARN_ONLY' },
    },
  },
  {
    id: 'park-filter',
    fixture: {
      topK: 2,
      mixed: true,
      tags: [[tag('park')]],
      filters: { weatherPolicy: 'FILTER_OUTDOOR' },
    },
  },
  {
    id: 'coffee-aware',
    fixture: { topK: 2, routing: 'TRAFFIC_AWARE', tags: [[tag('coffee')]] },
  },
  {
    id: 'opening-food',
    fixture: {
      topK: 2,
      tags: [[tag('food')]],
      filters: { openingFilter: 'OPEN_AT_SCHEDULED_TIME' },
    },
  },
  { id: 'mall', fixture: { topK: 2, tags: [[tag('mall')]] } },
];

export async function runPilot(
  acceptancePath?: string,
  phase: 'all' | 'smoke' | 'remaining' = 'all',
) {
  const selected =
    phase === 'smoke'
      ? pilotCases.slice(0, 2)
      : phase === 'remaining'
        ? pilotCases.slice(2)
        : pilotCases;
  const key = process.env.MEETUP_V2_PILOT_GOOGLE_KEY;
  const acceptance =
    acceptancePath && existsSync(acceptancePath)
      ? JSON.parse(readFileSync(acceptancePath, 'utf8'))
      : null;
  const acceptanceReady =
    acceptance?.mode === 'mock' &&
    acceptance.designItems === 16 &&
    acceptance.passed === 15 &&
    acceptance.mutations?.length === 3 &&
    acceptance.mutations.every((row: { detected: boolean }) => row.detected);
  const blockers = [
    !acceptanceReady &&
      'Pass the mock acceptance report as the second pilot argument',
    !key && 'MEETUP_V2_PILOT_GOOGLE_KEY: dedicated test credential unavailable',
    process.env.MEETUP_V2_PILOT_BILLING_VERIFIED !== 'yes' &&
      'MEETUP_V2_PILOT_BILLING_VERIFIED: project, monthly SKU usage and applicable quotas unverified',
    process.env.MEETUP_V2_PILOT_WEATHER_TERMS !== 'non-commercial' &&
      'MEETUP_V2_PILOT_WEATHER_TERMS: eligibility for free endpoint unverified',
  ].filter(Boolean);
  if (blockers.length)
    return {
      mode: 'pilot',
      phase,
      status: 'blocked',
      reasons: blockers,
      usage: emptyUsage(),
      costUsd: 0,
      cases: selected.map(({ id }) => ({ id, status: 'not_run' })),
    };

  const directory = resolve('tmp/recommendation-dataset-v2-pilot');
  mkdirSync(directory, { recursive: true });
  const lock = join(directory, 'pilot.lock');
  const ledger = join(directory, 'usage.json');
  const lockFile = openSync(lock, 'wx');
  try {
    const total: Usage = existsSync(ledger)
      ? JSON.parse(readFileSync(ledger, 'utf8'))
      : emptyUsage();
    for (const provider of Object.keys(limits) as Provider[]) {
      if (
        !Number.isSafeInteger(total[provider]) ||
        total[provider] < 0 ||
        total[provider] > limits[provider]
      ) {
        throw new Error('Pilot ledger is invalid: ' + provider);
      }
    }
    const usage = emptyUsage();
    let halt: string | null = null;
    let current = '';
    const attempts: Array<Record<string, unknown>> = [];
    function guarded(provider: Provider): typeof fetch {
      return async (url, init) => {
        const raw = typeof init?.body === 'string' ? JSON.parse(init.body) : {};
        const units =
          provider === 'routes'
            ? raw.origins.length * raw.destinations.length
            : 1;
        const next = { ...total, [provider]: total[provider] + units };
        if (
          halt ||
          next[provider] > limits[provider] ||
          upperEstimate(next) > 15
        ) {
          halt ??= 'Pilot limit reached: ' + provider;
          throw new Error(halt);
        }
        // Reserve before dispatch. A failed/aborted attempt still consumes capacity.
        Object.assign(total, next);
        usage[provider] += units;
        writeFileSync(ledger, JSON.stringify(total) + '\n');
        const started = Date.now();
        const attempt: Record<string, unknown> = {
          caseId: current,
          provider,
          units,
          startedAt: new Date(started).toISOString(),
          fieldMask: new Headers(init?.headers).get('X-Goog-FieldMask'),
          mode: raw.travelMode,
          policy: raw.routingPreference,
        };
        attempts.push(attempt);
        try {
          const response = await fetch(url, init);
          attempt.httpStatus = response.status;
          return response;
        } catch (error) {
          attempt.transportError =
            error instanceof Error ? error.name : 'unknown';
          throw error;
        } finally {
          attempt.latencyMs = Date.now() - started;
        }
      };
    }

    const cases: Array<Record<string, unknown>> = [];
    const trafficPairs: Array<Record<string, unknown>> = [];
    const googleRoutes = new GoogleRoutesAdapter(key!, guarded('routes'));
    const routes: RouteMatrixPort = {
      async calculateBatch(batch, accounting) {
        const primary = await googleRoutes.calculateBatch(batch, accounting);
        if (
          current === 'coffee-aware' &&
          batch.travelMode === 'DRIVE' &&
          batch.routingPreference === 'TRAFFIC_AWARE'
        ) {
          try {
            const control = await googleRoutes.calculateBatch(
              { ...batch, routingPreference: 'TRAFFIC_UNAWARE' },
              accounting,
            );
            const pairKey = ({
              participantId,
              canonicalCandidateKey,
            }: (typeof control.features)[number]) =>
              JSON.stringify([participantId, canonicalCandidateKey]);
            const unaware = new Map(
              control.features.map((feature) => [
                pairKey(feature),
                feature.etaSeconds,
              ]),
            );
            const deltas = primary.features.flatMap((feature) => {
              const eta = unaware.get(pairKey(feature));
              return eta === undefined ? [] : [feature.etaSeconds - eta];
            });
            trafficPairs.push({
              caseId: current,
              observedAt: new Date().toISOString(),
              mode: batch.travelMode,
              comparablePairs: deltas.length,
              averageDeltaSeconds: deltas.length
                ? deltas.reduce((a, b) => a + b, 0) / deltas.length
                : null,
            });
          } catch {
            trafficPairs.push({
              caseId: current,
              comparablePairs: 0,
              reason: halt ?? 'Control request failed',
            });
          }
        }
        return primary;
      },
    };
    const adapters = {
      places: new GooglePlacesAdapter(key!, guarded('places')),
      routes,
      weather: new OpenMeteoWeatherAdapter(guarded('weather')),
      now: () => new Date(),
    };
    for (const { id, fixture } of selected) {
      if (halt) {
        cases.push({ id, status: 'not_run', reason: halt });
        continue;
      }
      current = id;
      const result = await runFixture(fixture, adapters);
      const trace = result.events.map(({ stage, evidence }) => ({
        stage,
        ...(stage === 'places'
          ? { occurrences: (evidence.occurrences as unknown[]).length }
          : {}),
        ...(stage === 'filter' ? filterCounts(evidence) : {}),
        ...(stage === 'weather'
          ? {
              availability: (evidence.result as { availability: string })
                .availability,
            }
          : {}),
        ...(stage === 'weather-batch-result'
          ? { availability: evidence.availability }
          : {}),
        ...(stage === 'routes-outcome' ? routeCounts(evidence) : {}),
      }));
      cases.push({
        id,
        status: result.failure ? 'failed' : 'completed',
        failureCode:
          result.failure && /^[A-Z_]+$/.test(result.failure)
            ? result.failure
            : result.failure
              ? 'UNKNOWN'
              : null,
        calls: result.calls,
        displayed: result.run?.effectiveK ?? 0,
        trace,
      });
      if (
        attempts.some(
          ({ httpStatus }) => httpStatus === 401 || httpStatus === 403,
        )
      )
        halt = 'Provider rejected pilot credentials';
    }
    return {
      mode: 'pilot',
      phase,
      status: halt ? 'stopped' : 'executed',
      limits,
      usage,
      cumulativeUsage: total,
      costUsd: null,
      estimatedUpperUsd: upperEstimate(usage),
      cases,
      attempts,
      trafficPairs,
      halt,
    };
  } finally {
    closeSync(lockFile);
    unlinkSync(lock);
  }
}

function filterCounts(evidence: Record<string, unknown>) {
  const residual = evidence.residualOutcome as {
    eligible: unknown[];
    filtered: unknown[];
  };
  const closing = evidence.closingCandidates as Array<{
    taxonomyEvidence?: { exposure: string };
  }>;
  const weather = evidence.weatherPolicy as {
    filtered: unknown[];
    effectivePolicy: string;
    warnings: string[];
  };
  return {
    unique: residual.eligible.length + residual.filtered.length,
    outdoor: closing.filter(
      (row) => row.taxonomyEvidence?.exposure === 'OUTDOOR',
    ).length,
    eligible: (evidence.eligible as unknown[]).length,
    weatherExcluded: weather.filtered.length,
    weatherPolicy: weather.effectivePolicy,
    warnings: weather.warnings,
  };
}

function routeCounts(evidence: Record<string, unknown>) {
  const outcome = evidence.outcome as {
    candidates: unknown[];
    failures: unknown[];
    effectiveRoutingPreference: string;
  };
  return {
    routable: outcome.candidates.length,
    failures: outcome.failures.length,
    routingPreference: outcome.effectiveRoutingPreference,
  };
}
