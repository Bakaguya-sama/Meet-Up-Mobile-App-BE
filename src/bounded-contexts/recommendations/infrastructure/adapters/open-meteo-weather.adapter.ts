import type {
  WeatherContextPort,
  WeatherForecast,
  WeatherForecastRequest,
} from '../../application/ports/weather-context.port';

const forecastUrl = 'https://api.open-meteo.com/v1/forecast';
const hourMs = 3_600_000;
const horizonMs = 7 * 24 * hourMs;
const fields = ['precipitation_probability', 'precipitation'] as const;
const probabilityWarningThreshold = 60;

export class OpenMeteoWeatherAdapter implements WeatherContextPort {
  constructor(
    private readonly dispatch: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  async forecast(input: WeatherForecastRequest): Promise<WeatherForecast> {
    try {
      const [forecast] = await this.forecastBatch(
        [input],
        input.scheduledAt,
        AbortSignal.timeout(1500),
      );
      return forecast;
    } catch {
      return unavailable();
    }
  }

  async forecastBatch(
    locations: Array<Pick<WeatherForecastRequest, 'latitude' | 'longitude'>>,
    scheduledAt: Date,
    signal: AbortSignal,
    onDispatch?: () => void,
  ): Promise<WeatherForecast[]> {
    if (!locations.length) return [];
    const now = this.now();
    const start = Math.floor(scheduledAt.getTime() / hourMs) * hourMs;
    const end = start + hourMs;
    if (
      !Number.isFinite(start) ||
      scheduledAt.getTime() < now ||
      end >= now + horizonMs
    )
      return locations.map(() => ({
        availability: 'OUT_OF_RANGE',
        provider: 'open-meteo',
      }));
    const url = new URL(forecastUrl);
    url.search = new URLSearchParams({
      latitude: locations.map((place) => place.latitude).join(','),
      longitude: locations.map((place) => place.longitude).join(','),
      hourly: fields.join(','),
      timezone: 'GMT',
      timeformat: 'unixtime',
      forecast_hours: String(
        Math.max(1, (end - Math.floor(now / hourMs) * hourMs) / hourMs + 1),
      ),
    }).toString();
    signal.throwIfAborted();
    onDispatch?.();
    const response = await this.dispatch(url, { signal });
    if (!response.ok) throw new Error('Open-Meteo forecast request failed');
    const body: unknown = await response.json();
    const rows: unknown[] = Array.isArray(body) ? body : [body];
    if (rows.length !== locations.length)
      throw new Error('Open-Meteo forecast count mismatch');
    const observedAt = new Date(this.now()).toISOString();
    return rows.map((row) => normalizeForecast(row, start, end, observedAt));
  }
}

function unavailable(): WeatherForecast {
  return { availability: 'UNAVAILABLE', provider: 'open-meteo' };
}

function normalizeForecast(
  row: unknown,
  start: number,
  end: number,
  observedAt: string,
): WeatherForecast {
  if (
    !row ||
    typeof row !== 'object' ||
    !('hourly' in row) ||
    !row.hourly ||
    typeof row.hourly !== 'object'
  )
    return unavailable();
  const hourly = row.hourly as Record<string, unknown>;
  const time = hourly.time;
  const probabilities = hourly.precipitation_probability;
  const amounts = hourly.precipitation;
  if (
    !Array.isArray(time) ||
    !Array.isArray(probabilities) ||
    !Array.isArray(amounts) ||
    time.length !== probabilities.length ||
    time.length !== amounts.length
  )
    return unavailable();
  const index = time.indexOf(end / 1000);
  if (index === -1 || time.lastIndexOf(end / 1000) !== index)
    return unavailable();
  const probability: unknown = probabilities[index];
  const mm: unknown = amounts[index];
  if (
    typeof probability !== 'number' ||
    !Number.isFinite(probability) ||
    probability < 0 ||
    probability > 100 ||
    typeof mm !== 'number' ||
    !Number.isFinite(mm) ||
    mm < 0
  )
    return unavailable();
  return {
    availability: 'AVAILABLE',
    provider: 'open-meteo',
    observedAt,
    forecastWindow: {
      startsAt: new Date(start).toISOString(),
      endsAt: new Date(end).toISOString(),
    },
    precipitationProbability: probability,
    precipitationMm: mm,
    ...(probability >= probabilityWarningThreshold && {
      rainWarning: 'POSSIBLE_RAIN',
    }),
  };
}
