import { classifyPlace } from './group-taxonomy';
import type { WeatherPolicy } from '../../domain/recommendation-run';
import type { EligibleCandidate } from './candidate-filter';
import type {
  PlaceExposure,
  WeatherContextPort,
  WeatherForecast,
} from '../ports/weather-context.port';

export const WEATHER_POLICY_VERSION = 'weather-policy-v2';
const rainReferenceMm = 2;
const severityThreshold = 0.4;
const precipitationThresholdMm = 5;

export type WeatherEligibleCandidate = EligibleCandidate & {
  weatherEvidence?: WeatherForecast;
};

export interface WeatherPolicyOutcome {
  candidates: WeatherEligibleCandidate[];
  filtered: Array<{
    candidate: WeatherEligibleCandidate;
    reason: 'WEATHER_UNSUITABLE';
  }>;
  warnings: string[];
  effectivePolicy: WeatherPolicy;
}

/** Policy deliberately treats missing, provider-error and unknown exposure as retain. */
export async function applyWeatherPolicy(
  candidates: EligibleCandidate[],
  scheduledAt: Date,
  policy: 'OFF' | 'FILTER_OUTDOOR',
  provider?: WeatherContextPort,
): Promise<WeatherPolicyOutcome> {
  if (policy === 'OFF') {
    return { candidates, filtered: [], warnings: [], effectivePolicy: 'OFF' };
  }
  if (!provider) {
    return {
      candidates,
      filtered: [],
      warnings: ['WEATHER_DATA_UNAVAILABLE'],
      effectivePolicy: 'OFF',
    };
  }
  const enriched = await Promise.all(
    candidates.map(async (candidate): Promise<WeatherEligibleCandidate> => {
      if (weatherExposureOf(candidate) !== 'OUTDOOR') return candidate;
      try {
        const weatherEvidence = await provider.forecast({
          latitude: candidate.latitude,
          longitude: candidate.longitude,
          scheduledAt,
        });
        return {
          ...candidate,
          weatherEvidence: scoreWeatherForecast(weatherEvidence),
        };
      } catch {
        return {
          ...candidate,
          weatherEvidence: {
            availability: 'UNAVAILABLE' as const,
            provider: 'unavailable',
          },
        };
      }
    }),
  );
  const filtered: WeatherPolicyOutcome['filtered'] = [];
  const retained: WeatherEligibleCandidate[] = [];
  for (const candidate of enriched) {
    const evidence = candidate.weatherEvidence;
    if (
      evidence?.availability === 'AVAILABLE' &&
      evidence.severity !== undefined &&
      (evidence.severity >= severityThreshold ||
        (evidence.precipitationMm ?? 0) >= precipitationThresholdMm)
    ) {
      filtered.push({ candidate, reason: 'WEATHER_UNSUITABLE' });
    } else {
      retained.push(candidate);
    }
  }
  const warnings = enriched.some(
    ({ weatherEvidence }) =>
      weatherEvidence && weatherEvidence.availability !== 'AVAILABLE',
  )
    ? ['WEATHER_DATA_UNAVAILABLE']
    : [];
  if (!retained.length && enriched.length) {
    return {
      candidates: enriched,
      filtered: [],
      warnings: [...warnings, 'WEATHER_FILTER_RELAXED'],
      effectivePolicy: 'WARN_ONLY',
    };
  }
  return {
    candidates: retained,
    filtered,
    warnings,
    effectivePolicy: policy,
  };
}

export function weatherExposureOf(candidate: EligibleCandidate): PlaceExposure {
  return (
    candidate.taxonomyEvidence?.exposure ??
    classifyPlace(
      candidate.providerTypes,
      candidate.primaryType ? [candidate.primaryType] : [],
    ).exposure
  );
}

export function scoreWeatherForecast(
  forecast: WeatherForecast,
): WeatherForecast {
  if (forecast.availability !== 'AVAILABLE') return forecast;
  const { precipitationProbability, precipitationMm } = forecast;
  if (
    typeof precipitationProbability !== 'number' ||
    !Number.isFinite(precipitationProbability) ||
    precipitationProbability < 0 ||
    precipitationProbability > 100 ||
    typeof precipitationMm !== 'number' ||
    !Number.isFinite(precipitationMm) ||
    precipitationMm < 0
  ) {
    return { availability: 'UNAVAILABLE', provider: forecast.provider };
  }
  return {
    ...forecast,
    severity:
      (precipitationProbability / 100) *
      Math.min(precipitationMm / rainReferenceMm, 1),
  };
}
