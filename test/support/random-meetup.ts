import 'reflect-metadata';
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs, promisify } from 'node:util';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { parse } from 'dotenv';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { RecommendationsModule } from '../../src/bounded-contexts/recommendations/recommendations.module';
import { PLACE_SEARCH } from '../../src/bounded-contexts/recommendations/application/ports/place-search.port';
import { ROUTE_MATRIX } from '../../src/bounded-contexts/recommendations/application/ports/route-matrix.port';
import { GooglePlacesAdapter } from '../../src/bounded-contexts/recommendations/infrastructure/adapters/google-places.adapter';
import { GoogleRoutesAdapter } from '../../src/bounded-contexts/recommendations/infrastructure/adapters/google-routes.adapter';
import { configureApp } from '../../src/configure-app';
import { configuration } from '../../src/infrastructure/config/configuration';
import { validateEnvironment } from '../../src/infrastructure/config/environment.validation';
import { DatabaseModule } from '../../src/infrastructure/database/typeorm/database.module';
import { RedisModule } from '../../src/infrastructure/redis/redis.module';

const root = resolve(__dirname, '../..');
const exec = promisify(execFile);
const neighborhoods = [
  { name: 'Quận 1', latitude: 10.7769, longitude: 106.7009 },
  { name: 'Bình Thạnh', latitude: 10.7947, longitude: 106.7207 },
  { name: 'Quận 7', latitude: 10.7297, longitude: 106.7205 },
  { name: 'Quận 3', latitude: 10.7813, longitude: 106.6876 },
];
const categories = ['cafe', 'restaurant', 'park', 'movie_theater'] as const;
const openingFilters = [
  'ANY',
  'OPEN_AT_REQUEST_TIME',
  'OPEN_AT_SCHEDULED_TIME',
] as const;
const modes = ['mock', 'mock-places', 'google'] as const;
type Mode = (typeof modes)[number];
type Scenario = ReturnType<typeof makeScenarios>[number];
type ProviderCall = {
  provider: 'places' | 'routes';
  source: 'google' | 'fixture';
  httpStatus?: number;
  status?: string;
  reasons?: string[];
  networkError?: string;
};
type Stage = {
  name: string;
  method: string;
  path: string;
  requestBody?: object;
  httpStatus: number;
  contentType?: string;
  responseFile: string;
  providerCalls: ProviderCall[];
};

const help = `Usage: npm run test:meetup:random -- [options]

--runs <1..20>          Number of randomized meetups (default 4)
--seed <0..4294967295>  Reproduce the same scenario inputs (default random)
--min-members <2..10>   Minimum participants including organizer (default 2)
--max-members <2..10>   Maximum participants including organizer (default 5)
--mode <mode>           mock (default), mock-places, or google
--production-config    Use the production recommendation config with mock providers
--output <directory>    Parent for the run directory (default .tmp/meetup-smoke)
--help                  Show this message

Requires Docker with Compose. google calls both Google APIs; mock-places
calls only Google Routes. Live modes use GOOGLE_MAPS_API_KEY from the
process environment or the backend's .env. Failed scenarios produce a
nonzero exit code after all reports are saved.`;

function options() {
  const { values } = parseArgs({
    options: {
      runs: { type: 'string', default: '4' },
      seed: { type: 'string', default: String(randomBytes(4).readUInt32BE()) },
      'min-members': { type: 'string', default: '2' },
      'max-members': { type: 'string', default: '5' },
      mode: { type: 'string', default: 'mock' },
      output: { type: 'string', default: join(root, '.tmp', 'meetup-smoke') },
      'production-config': { type: 'boolean', default: false },
      help: { type: 'boolean' },
    },
  });
  if (values.help) return null;
  const mode = modes.find((value) => value === values.mode);
  if (!mode) throw new Error('Choose --mode mock, mock-places, or google.');
  if (values['production-config'] && mode !== 'mock') {
    throw new Error('--production-config requires --mode mock.');
  }
  const min = integer(values['min-members'], 'min-members', 2, 10);
  return {
    mode,
    productionConfig: values['production-config'],
    min,
    max: integer(values['max-members'], 'max-members', min, 10),
    runs: integer(values.runs, 'runs', 1, 20),
    seed: integer(values.seed, 'seed', 0, 0xffffffff),
    output: resolve(values.output),
  };
}

function integer(value: string, name: string, min: number, max: number) {
  const number = Number(value);
  if (
    !/^\d+$/.test(value) ||
    !Number.isInteger(number) ||
    number < min ||
    number > max
  ) {
    throw new Error(`--${name} must be an integer from ${min} to ${max}.`);
  }
  return number;
}

function makeScenarios(seed: number, runs: number, min: number, max: number) {
  let state = seed;
  const random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const pick = <T>(items: readonly T[]) =>
    items[Math.floor(random() * items.length)];
  const number = (start: number, end: number) =>
    start + Math.floor(random() * (end - start + 1));
  const tags = [1, 2, 3, 5, 20, 21, 22, 23, 34, 36, 40, 42];
  return Array.from({ length: runs }, (_, index) => {
    const area = pick(neighborhoods);
    const count = number(min, max);
    const placeType = pick(categories);
    const categoryMode = index % 2 === 0 ? 'explicit' : 'group_preferences';
    const extraCategory = pick(
      categories.filter((category) => category !== placeType),
    );
    const coordinate = (center: number) =>
      Number((center + (random() - 0.5) * 0.012).toFixed(6));
    return {
      id: `meetup-${String(index + 1).padStart(2, '0')}`,
      area: area.name,
      placeType,
      categoryMode,
      categories: number(0, 1) ? [placeType, extraCategory] : [placeType],
      openingFilter: pick(openingFilters),
      radiusMeters: number(10, 35) * 100,
      topK: number(2, 5),
      members: Array.from({ length: count }, () => {
        const preferred = pick(tags);
        return {
          latitude: coordinate(area.latitude),
          longitude: coordinate(area.longitude),
          preferences: [
            { activityTagId: preferred, level: 'high' },
            {
              activityTagId: pick(tags.filter((tag) => tag !== preferred)),
              level: pick(['normal', 'avoid'] as const),
            },
          ],
          budgetVnd: number(1, 6) * 50000,
          maxTravelSeconds: number(3, 12) * 300,
          voteIndex: number(0, 4),
        };
      }),
    };
  });
}

async function googleKey(mode: Mode) {
  if (mode === 'mock') return 'meetup-smoke-fixture';
  if (process.env.GOOGLE_MAPS_API_KEY?.trim())
    return process.env.GOOGLE_MAPS_API_KEY.trim();
  const env = await readFile(join(root, '.env'), 'utf8').catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') return '';
      throw error;
    },
  );
  const key = parse(env).GOOGLE_MAPS_API_KEY?.trim();
  if (!key)
    throw new Error(
      'Set GOOGLE_MAPS_API_KEY in the backend .env or environment for this mode.',
    );
  return key;
}

function dockerProject(project: string) {
  return async (...args: string[]) => {
    const { stdout } = await exec(
      'docker',
      [
        'compose',
        '-f',
        join(root, 'compose.yaml'),
        '-p',
        project,
        '--profile',
        'test',
        ...args,
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          POSTGRES_PORT: '127.0.0.1:0',
          REDIS_PORT: '127.0.0.1:0',
        },
      },
    );
    return stdout.trim();
  };
}

function localPort(value: string) {
  const port = Number(/^127\.0\.0\.1:(\d+)$/.exec(value)?.[1]);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('Docker did not publish a loopback port.');
  return port;
}

async function migrate(databaseUrl: string) {
  const migrations = new DataSource({
    type: 'postgres',
    url: databaseUrl,
    migrations: [join(root, 'src/infrastructure/database/migrations/*.ts')],
  });
  await migrations.initialize();
  try {
    await migrations.runMigrations();
  } finally {
    await migrations.destroy();
  }
}

async function waitForPostgres(docker: ReturnType<typeof dockerProject>) {
  // The image can report healthy via its temporary Unix socket during initialization.
  const deadline = Date.now() + 30_000;
  while (true) {
    try {
      await docker(
        'exec',
        '-T',
        'postgres',
        'pg_isready',
        '-h',
        '127.0.0.1',
        '-U',
        'meetup',
        '-d',
        'meetup',
      );
      return;
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await delay(500);
    }
  }
}

async function startApp(
  databaseUrl: string,
  redisUrl: string,
  placesFetch: typeof fetch,
  routesFetch: typeof fetch,
  key: string,
  productionConfig: boolean,
) {
  Object.assign(process.env, {
    NODE_ENV: productionConfig ? 'production' : 'test',
    API_PREFIX: 'api/v1',
    SWAGGER_ENABLED: 'false',
    DATABASE_URL: databaseUrl,
    DATABASE_DIRECT_URL: databaseUrl,
    REDIS_URL: redisUrl,
    JWT_ACCESS_SECRET: randomBytes(32).toString('hex'),
    JWT_REFRESH_SECRET: randomBytes(32).toString('hex'),
    JWT_ISSUER: 'meetup-smoke',
    JWT_AUDIENCE: 'meetup-smoke',
    GOOGLE_CLIENT_ID: 'meetup-smoke',
    GOOGLE_CLIENT_SECRET: 'meetup-smoke',
    GOOGLE_CALLBACK_URL: 'http://127.0.0.1/google/callback',
    AI_EXPLANATION_ENABLED: 'false',
    MEETUP_PREFERENCE_AI_ENABLED: 'false',
    RECOMMENDATION_RETENTION_ENABLED: 'false',
    FIREBASE_ENABLED: 'false',
    CLOUDINARY_ENABLED: 'false',
    ...(productionConfig && {
      PUBLIC_APP_BASE_URL: 'https://localhost',
      FRIEND_QR_SESSION_TTL_SECONDS: '300',
      MEETUP_INVITE_RATE_LIMIT: '30',
      FRIEND_QR_RATE_LIMIT: '20',
      DEVICE_TOKEN_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    }),
  });
  const module = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [configuration],
        validate: validateEnvironment,
      }),
      DatabaseModule,
      RedisModule,
      RecommendationsModule,
    ],
  })
    .overrideProvider(PLACE_SEARCH)
    .useValue(new GooglePlacesAdapter(key, placesFetch))
    .overrideProvider(ROUTE_MATRIX)
    .useValue(new GoogleRoutesAdapter(key, routesFetch))
    .compile();
  const app = module.createNestApplication();
  try {
    configureApp(app);
    await app.init();
    return app;
  } catch (error) {
    await app.close();
    throw error;
  }
}

async function seedMember(db: DataSource, name: string) {
  const userId = randomUUID();
  const sessionId = randomUUID();
  // Only the accounts, sessions and permissions are fixtures. Meetup actions use HTTP.
  await db.query(
    'INSERT INTO user_accounts (id,email,display_name,created_at,updated_at) VALUES ($1,$2,$3,NOW(),NOW())',
    [userId, userId + '@test.invalid', name],
  );
  await db.query(
    "INSERT INTO user_sessions (id,user_account_id,refresh_token_hash,refresh_token_family_id,expires_at,created_at) VALUES ($1,$2,$3,$4,NOW()+interval '1 day',NOW())",
    [sessionId, userId, randomUUID(), randomUUID()],
  );
  await db.query(
    "INSERT INTO privacy_settings (id,user_id,sharing_mode,is_location_sharing_enabled,use_approximate_location,nearby_feature_enabled,selected_friend_ids,updated_at) VALUES ($1,$2,'meetup_only',true,false,false,'{}',NOW()-interval '1 minute')",
    [randomUUID(), userId],
  );
  const token = await new JwtService().signAsync(
    { sub: userId, sid: sessionId, type: 'access' },
    {
      secret: process.env.JWT_ACCESS_SECRET,
      issuer: process.env.JWT_ISSUER,
      audience: process.env.JWT_AUDIENCE,
      expiresIn: 3600,
    },
  );
  return { userId, token };
}

type Point = { latitude: number; longitude: number };

function fixturePlaces(body: string) {
  const input = JSON.parse(body) as {
    includedType: string;
    locationBias: { circle: { center: Point } };
  };
  const center = input.locationBias.circle.center;
  return Response.json({
    places: Array.from({ length: 6 }, (_, index) => ({
      id: `fixture-${input.includedType}-${index}`,
      displayName: { text: `Fixture ${input.includedType} ${index + 1}` },
      types: [input.includedType],
      primaryType: input.includedType,
      formattedAddress: 'Synthetic address',
      location: {
        latitude: center.latitude + index * 0.0002,
        longitude: center.longitude - index * 0.0002,
      },
      rating: 4 + index / 10,
      userRatingCount: 30 + index * 10,
      businessStatus: 'OPERATIONAL',
      currentOpeningHours: { openNow: true },
      regularOpeningHours: {
        periods: [{ open: { day: 0, hour: 0, minute: 0 } }],
      },
      utcOffsetMinutes: 420,
    })),
  });
}

function fixtureRoutes(body: string) {
  type Waypoint = { waypoint: { location: { latLng: Point } } };
  const input = JSON.parse(body) as {
    origins: Waypoint[];
    destinations: Waypoint[];
  };
  return Response.json(
    input.origins.flatMap((origin, originIndex) =>
      input.destinations.map((destination, destinationIndex) => {
        const a = origin.waypoint.location.latLng;
        const b = destination.waypoint.location.latLng;
        const distanceMeters = Math.round(
          Math.hypot(
            (a.latitude - b.latitude) * 111200,
            (a.longitude - b.longitude) * 109200,
          ) * 1.3,
        );
        return {
          originIndex,
          destinationIndex,
          condition: 'ROUTE_EXISTS',
          distanceMeters,
          duration: `${75 + Math.ceil(distanceMeters / 5.5)}s`,
        };
      }),
    ),
  );
}

function observeProvider(
  provider: ProviderCall['provider'],
  fixture: ((body: string) => Response) | undefined,
  record: (call: ProviderCall) => void,
): typeof fetch {
  return async (url, init) => {
    if (fixture) {
      const response = fixture(String(init?.body));
      record({ provider, source: 'fixture', httpStatus: response.status });
      return response;
    }
    try {
      const response = await fetch(url, init);
      const call: ProviderCall = {
        provider,
        source: 'google',
        httpStatus: response.status,
      };
      if (!response.ok) {
        const payload = (await response
          .clone()
          .json()
          .catch(() => undefined)) as
          | { error?: { status?: unknown; details?: { reason?: unknown }[] } }
          | { error?: { status?: unknown; details?: { reason?: unknown }[] } }[]
          | undefined;
        const envelope = Array.isArray(payload)
          ? payload.find((entry) => entry?.error)
          : payload;
        const error = envelope?.error;
        const code = (value: unknown): value is string =>
          typeof value === 'string' && /^[A-Z][A-Z_0-9]{0,79}$/.test(value);
        if (code(error?.status)) call.status = error.status;
        if (Array.isArray(error?.details)) {
          call.reasons = error.details
            .map((detail) => detail?.reason)
            .filter(code);
        }
      }
      record(call);
      return response;
    } catch (error) {
      record({
        provider,
        source: 'google',
        networkError: error instanceof Error ? error.name : 'unknown',
      });
      throw error;
    }
  };
}

async function saveJson(path: string, value: unknown) {
  await writeFile(path, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

async function runScenario(
  app: INestApplication,
  dir: string,
  scenario: Scenario,
  providerCalls: ProviderCall[],
  productionConfig: boolean,
  mode: Mode,
) {
  await mkdir(dir);
  const db = app.get(DataSource);
  const api = request(app.getHttpServer());
  const summary: {
    scenario: Scenario;
    stages: Stage[];
    meetupId?: string;
    runId?: string;
    candidates?: number;
    outcome?: string;
    error?: string;
  } = { scenario, stages: [] };

  async function step(
    name: string,
    method: 'post' | 'put' | 'get',
    path: string,
    token: string,
    body?: object,
  ) {
    const from = providerCalls.length;
    const call = api[method](path)
      .set('Authorization', `Bearer ${token}`)
      .timeout({ deadline: 90000 });
    if (name === 'recommendation-create')
      call.set('Idempotency-Key', randomUUID());
    if (body !== undefined) call.send(body);
    const response = await call;
    const contentType: string | undefined = response.headers['content-type'];
    const extension = contentType?.includes('json') ? 'json' : 'txt';
    const responseFile = `${String(summary.stages.length + 1).padStart(2, '0')}-${name}.${extension}`;
    await writeFile(join(dir, responseFile), response.text ?? '', 'utf8');
    summary.stages.push({
      name,
      method: method.toUpperCase(),
      path,
      requestBody: body,
      httpStatus: response.status,
      contentType,
      responseFile,
      providerCalls: providerCalls.slice(from),
    });
    await saveJson(join(dir, 'stages.json'), summary);
    if (response.status >= 400) {
      const code = response.body.error?.code ?? response.body.code;
      throw new Error(
        `${name} returned HTTP ${response.status}${typeof code === 'string' ? ` (${code})` : ''}`,
      );
    }
    return response.body;
  }

  try {
    const users = await Promise.all(
      scenario.members.map((_, index) =>
        seedMember(db, `${scenario.id} member ${index + 1}`),
      ),
    );
    const [organizer, ...invitees] = users;
    for (const invitee of invitees) {
      const [first, second] = [organizer.userId, invitee.userId].sort();
      await db.query(
        "INSERT INTO friendships (id,user_a_id,user_b_id,requested_by_id,status,requested_at,updated_at,responded_at) VALUES ($1,$2,$3,$2,'accepted',NOW(),NOW(),NOW())",
        [randomUUID(), first, second],
      );
    }
    const created = await step(
      'create',
      'post',
      '/api/v1/meetups',
      organizer.token,
      {
        title: `${scenario.id} – ${scenario.area}`,
        scheduledAt: new Date(Date.now() + 7200000).toISOString(),
        invitationDeadlineAt: new Date(Date.now() + 3600000).toISOString(),
        searchRadiusM: scenario.radiusMeters,
        placeType: scenario.placeType,
        inviteeIds: invitees.map(({ userId }) => userId),
      },
    );
    summary.meetupId = created.id;
    const base = `/api/v1/meetups/${created.id}`;
    for (const [index, invitee] of invitees.entries()) {
      await step(
        `accept-${index + 2}`,
        'post',
        base + '/invitations/accept',
        invitee.token,
      );
    }
    for (const [index, user] of users.entries()) {
      const { latitude, longitude, preferences, budgetVnd, maxTravelSeconds } =
        scenario.members[index];
      const location = await step(
        `location-${index + 1}`,
        'post',
        '/api/v1/locations',
        user.token,
        {
          meetupId: created.id,
          latitude,
          longitude,
          accuracy: 10,
          recordedAt: new Date().toISOString(),
        },
      );
      if (location.accepted !== true)
        throw new Error(`Location rejected for member ${index + 1}.`);
      await step(
        `preferences-${index + 1}`,
        'put',
        base + '/preferences',
        user.token,
        {
          preferences,
          budgetVnd,
          maxTravelSeconds,
        },
      );
    }
    await step(
      'preferences-summary',
      'get',
      base + '/preferences/summary',
      organizer.token,
    );
    const recommendation = await step(
      'recommendation-create',
      'post',
      base + '/recommendation-runs',
      organizer.token,
      {
        topK: scenario.topK,
        ...(scenario.categoryMode === 'group_preferences'
          ? { categoryMode: scenario.categoryMode }
          : {}),
        filters: {
          openingFilter: scenario.openingFilter,
          radiusMeters: scenario.radiusMeters,
          ...(mode === 'mock' && { weatherPolicy: 'OFF' }),
          ...(scenario.categoryMode === 'explicit'
            ? { categories: scenario.categories }
            : {}),
        },
      },
    );
    summary.runId = recommendation.id;
    summary.candidates = recommendation.results?.length ?? 0;
    const run = `${base}/recommendation-runs/${recommendation.id}`;
    if (recommendation.id)
      await step('recommendation-read', 'get', run, organizer.token);
    if (recommendation.status !== 'COMPLETED' || !summary.candidates) {
      throw new Error(
        `Recommendation returned ${recommendation.status} with ${summary.candidates} candidates.`,
      );
    }
    if (
      productionConfig &&
      (recommendation.configVersion !== 'recommendation-config-production-v2' ||
        recommendation.closingPolicyVersion !== 'closing-policy-off-v1')
    ) {
      throw new Error('The run did not use the expected production recommendation policy.');
    }
    const places: { id: string }[] = await db.query(
      'SELECT id FROM recommendation_places WHERE run_id=$1 ORDER BY rank LIMIT $2',
      [recommendation.id, summary.candidates],
    );
    if (!places.length)
      throw new Error('No persisted recommendation places were found.');
    for (const [index, user] of users.entries()) {
      const place = places[scenario.members[index].voteIndex % places.length];
      await step(`vote-${index + 1}`, 'put', run + '/vote', user.token, {
        recommendationPlaceId: place.id,
      });
    }
    await step('finalize', 'post', run + '/finalize', organizer.token, {});
    const selected = await step(
      'meetup-selected',
      'get',
      base,
      organizer.token,
    );
    if (selected.status !== 'selected')
      throw new Error('Meetup did not reach selected.');
    // Advance the scheduled start in the isolated database to exercise the finish endpoint.
    await db.query(
      "UPDATE meetup_sessions SET scheduled_at=NOW()-interval '1 minute', invitation_deadline_at=NOW()-interval '2 minutes' WHERE id=$1",
      [created.id],
    );
    const finished = await step(
      'finish',
      'post',
      base + '/finish',
      organizer.token,
    );
    if (finished.status !== 'finished')
      throw new Error('Meetup did not reach finished.');
    const history = await step(
      'history-member-2',
      'get',
      '/api/v1/meetups/history',
      invitees[0].token,
    );
    if (!JSON.stringify(history).includes(created.id))
      throw new Error('Meetup is missing from history.');
    summary.outcome = 'finished';
  } catch (error) {
    summary.outcome = 'failed';
    summary.error = error instanceof Error ? error.message : String(error);
  } finally {
    await saveJson(join(dir, 'stages.json'), summary);
  }
  return {
    id: scenario.id,
    area: scenario.area,
    members: scenario.members.length,
    meetupId: summary.meetupId,
    runId: summary.runId,
    candidates: summary.candidates ?? 0,
    outcome: summary.outcome,
    error: summary.error,
    stages: summary.stages.length,
    manifest: `${scenario.id}/stages.json`,
  };
}

async function main() {
  const config = options();
  if (!config) {
    console.log(help);
    return;
  }
  const key = await googleKey(config.mode);
  const suffix = randomUUID().slice(0, 8);
  const project = `meetup-smoke-${suffix}`;
  const docker = dockerProject(project);
  const output = join(config.output, `seed-${config.seed}-${suffix}`);
  const scenarios = makeScenarios(
    config.seed,
    config.runs,
    config.min,
    config.max,
  );
  const results: Awaited<ReturnType<typeof runScenario>>[] = [];
  let activeCalls: ProviderCall[] = [];
  const record = (call: ProviderCall) => activeCalls.push(call);
  let app: INestApplication | undefined;
  console.log(
    `Seed ${config.seed}, mode ${config.mode}, Docker project ${project}\nOutput: ${output}`,
  );
  await mkdir(output, { recursive: true });
  await saveJson(join(output, 'scenarios.json'), {
    seed: config.seed,
    mode: config.mode,
    scenarios,
  });
  try {
    await docker(
      'up',
      '-d',
      '--wait',
      '--wait-timeout',
      '90',
      'postgres',
      'redis',
    );
    await waitForPostgres(docker);
    const [postgres, redis] = await Promise.all([
      docker('port', 'postgres', '5432'),
      docker('port', 'redis', '6379'),
    ]);
    const databaseUrl = `postgresql://meetup:meetup@127.0.0.1:${localPort(postgres)}/meetup`;
    const redisUrl = `redis://127.0.0.1:${localPort(redis)}`;
    await migrate(databaseUrl);
    app = await startApp(
      databaseUrl,
      redisUrl,
      observeProvider(
        'places',
        config.mode === 'google' ? undefined : fixturePlaces,
        record,
      ),
      observeProvider(
        'routes',
        config.mode === 'mock' ? fixtureRoutes : undefined,
        record,
      ),
      key,
      config.productionConfig,
    );
    for (const scenario of scenarios) {
      activeCalls = [];
      const result = await runScenario(
        app,
        join(output, scenario.id),
        scenario,
        activeCalls,
        config.productionConfig,
        config.mode,
      );
      results.push(result);
      await saveJson(join(output, 'index.json'), {
        seed: config.seed,
        mode: config.mode,
        productionConfig: config.productionConfig,
        results,
      });
      console.log(
        `${result.id}: ${result.outcome}, ${result.members} members, ${result.candidates} candidates${result.error ? ` — ${result.error}` : ''}`,
      );
    }
    if (results.some((result) => result.outcome !== 'finished'))
      process.exitCode = 1;
  } finally {
    try {
      await app?.close();
    } finally {
      await docker('down', '--volumes').catch(() => {
        console.error(`Could not clean up Docker project ${project}.`);
        process.exitCode = 1;
      });
    }
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
