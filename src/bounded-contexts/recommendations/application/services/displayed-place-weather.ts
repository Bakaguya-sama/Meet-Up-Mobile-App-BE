import { performance } from 'node:perf_hooks';
import type {
  WeatherContextPort,
  WeatherForecast,
} from '../ports/weather-context.port';
import type { EligibleCandidate } from './candidate-filter';
import { weatherExposureOf } from './weather-policy';

export const DISPLAYED_WEATHER_VERSION = 'open-meteo-hourly-warning-v1';

export async function forecastDisplayedPlaces(
  candidates: EligibleCandidate[],
  scheduledAt: Date,
  provider: WeatherContextPort | undefined,
  timeoutMs: number,
) {
  const outdoor = candidates.filter(
    (candidate) => weatherExposureOf(candidate) === 'OUTDOOR',
  );
  const forecasts = new Map<string, WeatherForecast>();
  const measurement = {
    locations: outdoor.length,
    attempts: 0,
    available: 0,
    outOfRange: 0,
    unavailable: 0,
    latencyMs: 0,
  };
  if (!outdoor.length) return { forecasts, measurement };
  if (!provider?.forecastBatch || timeoutMs < 1) {
    measurement.unavailable = outdoor.length;
    return { forecasts, measurement };
  }
  const started = performance.now();
  const signal = AbortSignal.timeout(Math.floor(timeoutMs));
  let results: WeatherForecast[];
  try {
    results = await provider.forecastBatch(
      outdoor,
      scheduledAt,
      signal,
      () => measurement.attempts++,
    );
  } catch {
    results = [];
  }
  measurement.latencyMs = Math.round(performance.now() - started);
  outdoor.forEach((candidate, index) => {
    const evidence = results[index];
    if (evidence) forecasts.set(candidate.canonicalCandidateKey, evidence);
    if (evidence?.availability === 'AVAILABLE') measurement.available++;
    else if (evidence?.availability === 'OUT_OF_RANGE')
      measurement.outOfRange++;
    else measurement.unavailable++;
  });
  return { forecasts, measurement };
}
