import { performance } from 'node:perf_hooks';

const sites = [
  { label: 'Tao Dan', latitude: 10.7731, longitude: 106.691 },
  { label: 'Gia Dinh', latitude: 10.8159, longitude: 106.6779 },
  { label: 'Thu Duc', latitude: 10.851, longitude: 106.758 },
];
const fields = [
  'precipitation_probability',
  'precipitation',
  'weather_code',
] as const;
type ResponseRow = {
  timezone: string;
  hourly: Record<(typeof fields)[number] | 'time', unknown[]>;
};

async function probe(points: typeof sites) {
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.search = new URLSearchParams({
    latitude: points.map((site) => site.latitude).join(','),
    longitude: points.map((site) => site.longitude).join(','),
    timezone: 'Asia/Ho_Chi_Minh',
    forecast_days: '7',
    hourly: fields.join(','),
  }).toString();
  const started = performance.now();
  let status: number | null = null;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    status = response.status;
    const text = await response.text();
    if (!response.ok) throw new Error('non_success_status');
    const parsed: unknown = JSON.parse(text);
    const rows = (Array.isArray(parsed) ? parsed : [parsed]) as ResponseRow[];
    if (rows.length !== points.length) throw new Error('row_count_mismatch');
    return {
      points: points.length,
      status,
      latencyMs: Math.round(performance.now() - started),
      responseBytes: Buffer.byteLength(text),
      locations: rows.map((row, index) => {
        const { hourly } = row;
        return {
          site: points[index].label,
          timezone: row.timezone,
          first: hourly.time[0],
          last: hourly.time.at(-1),
          totalHours: hourly.time.length,
          completeHours: hourly.time.filter((_, i) =>
            fields.every(
              (field) =>
                typeof hourly[field][i] === 'number' &&
                Number.isFinite(hourly[field][i]),
            ),
          ).length,
        };
      }),
    };
  } catch {
    return {
      points: points.length,
      status,
      latencyMs: Math.round(performance.now() - started),
      error: 'forecast_probe_failed',
    };
  }
}

async function main() {
  const startedAt = new Date().toISOString();
  const results = [];
  // Hard cap of four HTTP requests. Each request uses public venue coordinates.
  for (const points of [...sites.map((site) => [site]), sites])
    results.push(await probe(points));
  process.stdout.write(
    JSON.stringify({ startedAt, attempts: results.length, results }, null, 2) +
      '\n',
  );
  if (results.some((result) => 'error' in result)) process.exitCode = 1;
}
void main();
