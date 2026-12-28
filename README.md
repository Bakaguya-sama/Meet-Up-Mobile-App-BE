# MeetUp Backend

MeetUp Backend is the API for the MeetUp mobile app. It handles accounts and friend relationships, meetup scheduling and invitations, group venue recommendations, and voting on places. It also supports location sharing with privacy controls, direct and meetup chat, push notifications, and meetup moments.

The backend is a NestJS 11 and TypeScript modular monolith. PostgreSQL with PostGIS stores application data. Redis supports temporary state and real-time workflows. TypeORM migrations manage the database schema.

## Features

| Area                 | Capabilities                                                                            |
| -------------------- | --------------------------------------------------------------------------------------- |
| Accounts and friends | Email and Google sign-in, session management, friend requests, and QR-based connections |
| Meetups              | Invitations, scheduling, time polls, and participant preferences                        |
| Recommendations      | Group venue ranking, route estimates, voting, and final place selection                 |
| Location             | Location sharing, privacy controls, and nearby discovery                                |
| Communication        | Direct and meetup chat, media attachments, and push notifications                       |
| Moments              | Meetup-related media sharing and social interactions                                    |

## Technology stack

| Area                                   | Technology                                         |
| -------------------------------------- | -------------------------------------------------- |
| Runtime and application                | Node.js 22+, TypeScript, NestJS 11                 |
| Data and migrations                    | PostgreSQL 17 with PostGIS 3.5 in Compose, TypeORM |
| Temporary state and real-time delivery | Redis 7 in Compose, Socket.IO                      |
| API and tests                          | OpenAPI and Swagger UI, Jest and Supertest         |
| Local services and deployment          | Docker Compose, GitHub Actions                     |

## Quick start

Run these commands from the backend repository root. You need Node.js 22 or newer, npm, and Docker with Compose v2. CI and the production image use Node.js 24 and npm.

1. Install dependencies from the tracked npm lockfile.

   ```sh
   npm ci
   ```

2. Create a local `.env` from [`.env.example`](.env.example) if one does not already exist.

   **macOS or Linux**

   ```sh
   [ -f .env ] || cp .env.example .env
   ```

   **PowerShell**

   ```powershell
   if (-not (Test-Path .env)) { Copy-Item .env.example .env }
   ```

3. Point the API and migrations at the local Compose services. These values use the development-only defaults in [`compose.yaml`](compose.yaml).

   ```dotenv
   DATABASE_URL=postgresql://meetup:meetup@localhost:5432/meetup
   DATABASE_DIRECT_URL=postgresql://meetup:meetup@localhost:5432/meetup
   REDIS_URL=redis://localhost:6379
   ```

   Set `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` to different random strings of at least 32 characters. Set `DEVICE_TOKEN_ENCRYPTION_KEY` to 32 random bytes encoded as Base64. Run the first command twice for the JWT secrets and use the second command for the device-token key.

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
   ```

   Keep the example's TTL and rate-limit settings for local development. For Google sign-in, set the OAuth client values and register the exact callback URL shown in the [configuration table](#configuration). The sample OAuth strings are sufficient for a local startup check, while sign-in requires valid Google credentials. Keep `.env` and generated secrets out of version control.

4. Start PostgreSQL/PostGIS and Redis in Docker, apply the migrations, and run the API on your host.

   ```sh
   docker compose --profile offline up -d --wait postgres redis
   npm run migration:run
   npm run start:dev
   ```

5. In a second terminal, verify that the process and its dependencies are ready.

   ```sh
   curl -fsS http://localhost:3000/api/v1/health
   curl -fsS http://localhost:3000/api/v1/health/ready
   ```

   On Windows, use `curl.exe` if `curl` resolves to a PowerShell alias. The first endpoint returns HTTP 200 with `status: "ok"` and a timestamp. The second returns HTTP 200 with `status: "ready"` when PostgreSQL, Redis, and the outbox worker are ready, or HTTP 503 when a dependency is unavailable.

Stop the API with Ctrl+C. Use `docker compose --profile offline stop postgres redis` to stop the local services and keep their data volumes.

## Configuration

The following settings cover local development. See [`.env.example`](.env.example) for the remaining defaults. Change host ports with `POSTGRES_PORT` or `REDIS_PORT` if necessary, and update the corresponding connection URLs.

| Setting                                                                    | When it matters               | What to configure                                                                                                                                                                                                                                                                               |
| -------------------------------------------------------------------------- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`, `DATABASE_DIRECT_URL`                                      | Startup and migrations        | Use the Compose values above for local development. The API reads `DATABASE_URL`. Migrations use `DATABASE_DIRECT_URL` when it is set, otherwise they use `DATABASE_URL`. With a managed PostgreSQL service, use a PostGIS-enabled database and a direct migration connection where applicable. |
| `REDIS_URL`                                                                | Startup and readiness         | Defaults to `redis://localhost:6379`.                                                                                                                                                                                                                                                           |
| `PUBLIC_APP_BASE_URL`                                                      | Required outside tests        | An HTTPS base URL for public app links. The example value is suitable for local startup checks. Use the actual app URL to test generated links.                                                                                                                                                 |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `DEVICE_TOKEN_ENCRYPTION_KEY`   | Required outside tests        | Set the three generated values from the quick start. The device-token key is required even when Firebase sending is disabled.                                                                                                                                                                   |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`          | Required outside tests        | Use your OAuth client settings to test Google sign-in. With the default host and API prefix, register `http://localhost:3000/api/v1/auth/google/callback`.                                                                                                                                      |
| `GOOGLE_MAPS_API_KEY`                                                      | Live venue search and routing | Provide a server-side key with Places API (New) and Routes API enabled. The API can start with an empty key. Live provider calls can incur charges.                                                                                                                                             |
| `FIREBASE_ENABLED` and Firebase service-account settings                   | Push delivery                 | Enable and configure Firebase to send FCM notifications. With it disabled, the backend skips external FCM delivery.                                                                                                                                                                             |
| `CLOUDINARY_ENABLED` and Cloudinary credentials                            | Media uploads                 | Enable Cloudinary and set the cloud name, API key, and secret. Text chat remains available with Cloudinary disabled.                                                                                                                                                                            |
| `GEMINI_API_KEY`, `AI_EXPLANATION_ENABLED`, `MEETUP_PREFERENCE_AI_ENABLED` | Optional AI features          | Keep the flags disabled for basic local work. Configure the key before enabling either feature.                                                                                                                                                                                                 |

## API access

| Interface    | Default local URL                 |
| ------------ | --------------------------------- |
| REST API     | `http://localhost:3000/api/v1`    |
| Swagger UI   | `http://localhost:3000/docs`      |
| OpenAPI JSON | `http://localhost:3000/docs-json` |

Swagger is enabled by default. Set `SWAGGER_ENABLED=false` to disable it. `PORT` and `API_PREFIX` control the API address and prefix.

Register with `POST /api/v1/auth/register` or sign in with `POST /api/v1/auth/login` to obtain an access token. Use Swagger for the request schema. After signing in, use its **Authorize** button or send the access token in an HTTP header.

```sh
curl -fsS http://localhost:3000/api/v1/auth/me \
  -H "Authorization: Bearer <access-token>"
```

Replace both stored tokens after a successful refresh. The backend rotates refresh tokens, so clients should serialize refresh requests for a session.

### Connecting from Android

| Client                                           | API base URL                                      |
| ------------------------------------------------ | ------------------------------------------------- |
| Browser or API client on the development machine | `http://localhost:3000/api/v1`                    |
| Android Studio Emulator                          | `http://10.0.2.2:3000/api/v1`                     |
| Physical Android device                          | `http://<development-machine-lan-ip>:3000/api/v1` |

For a physical device, connect it to the same network as the development machine and allow inbound connections to the API port on that network. If Android blocks local HTTP, check the app's debug network security configuration.

## Development and testing

| Command                           | Purpose                                         |
| --------------------------------- | ----------------------------------------------- |
| `npm run start:dev`               | Start the API in watch mode.                    |
| `npm run typecheck`               | Check TypeScript using the build configuration. |
| `npm run build`                   | Compile the API into `dist/`.                   |
| `npm run lint`                    | Run ESLint with automatic fixes enabled.        |
| `npm run format`                  | Rewrite source and test files with Prettier.    |
| `npm test -- --runInBand`         | Run the Jest unit suite.                        |
| `npm run test:integration`        | Run the integration suite.                      |
| `npm run test:e2e -- --runInBand` | Run the end-to-end suite serially.              |
| `npm run migration:run`           | Apply pending TypeORM migrations.               |

### Isolated test environment

| Test type                   | Dependencies                                                        |
| --------------------------- | ------------------------------------------------------------------- |
| Unit tests                  | Usually run without PostgreSQL, Redis, or live providers            |
| Integration tests           | PostgreSQL/PostGIS and Redis as required by the suite               |
| Recommendation HTTP E2E     | PostgreSQL/PostGIS and Redis, with fixture-based provider responses |
| Random meetup smoke         | Starts its own test services and supports mock or live providers    |
| Recommendation dataset mock | Uses in-memory test adapters and provider fixtures                  |

The following example runs a recommendation persistence test in its own Compose project. Use a dedicated terminal. If either port is already in use, choose a free port and update the matching connection URL.

**macOS or Linux**

```sh
export POSTGRES_PORT=127.0.0.1:55432
export REDIS_PORT=127.0.0.1:56379
export PREFERENCE_TEST_DATABASE_URL=postgresql://meetup:meetup@127.0.0.1:55432/meetup
export PREFERENCE_TEST_REDIS_URL=redis://127.0.0.1:56379
export DATABASE_DIRECT_URL="$PREFERENCE_TEST_DATABASE_URL"
```

**PowerShell**

```powershell
$env:POSTGRES_PORT = '127.0.0.1:55432'
$env:REDIS_PORT = '127.0.0.1:56379'
$env:PREFERENCE_TEST_DATABASE_URL = 'postgresql://meetup:meetup@127.0.0.1:55432/meetup'
$env:PREFERENCE_TEST_REDIS_URL = 'redis://127.0.0.1:56379'
$env:DATABASE_DIRECT_URL = $env:PREFERENCE_TEST_DATABASE_URL
```

Then run these commands in order. Continue to the next command after the preceding one succeeds.

```sh
docker compose -p meetup-readme-test --profile test up -d --wait postgres redis
npm run migration:run
npm run test:e2e -- --runInBand recommendation-runs.e2e-spec.ts -t "persists default ranking penalties" --forceExit
```

Migrations give priority to `DATABASE_DIRECT_URL`. The integration and E2E Jest setup loads `.env` and then applies the two `PREFERENCE_TEST_*` overrides. The values above put migrations and the tests on the same database. Run database-backed fixtures only against a test database. The one-off command uses `--forceExit` so Jest exits after reporting results if a test handle remains open.

When finished, remove the containers and data volumes for this dedicated test project.

```sh
docker compose -p meetup-readme-test --profile test down --volumes
```

### Meetup smoke and recommendation evaluation

The meetup smoke script starts its own test services. Its default mode mocks Google Places and Routes. Use a fixed seed to reproduce the generated inputs.

```sh
npm run test:meetup:random -- --runs 6 --seed 42 --min-members 2 --max-members 6
```

Use `npm run test:meetup:random -- --help` for options. The `google` and `mock-places` modes call live Google APIs and can incur charges. The script writes its reports under `.tmp/meetup-smoke/` by default.

See the [recommendation dataset guide](docs/recommendation_dataset_v2_vi.md) for fixture-based ranking checks and the [offline evaluation guide](docs/recommendation_offline_evaluation.md) for evaluation and smoke-test details.

## Architecture

```mermaid
flowchart LR
    Mobile[Mobile app]
    subgraph Backend[MeetUp Backend]
        HTTP[REST API]
        Realtime[Socket.IO gateway]
        Contexts[Application and domain modules]
        Worker[Outbox worker]
        HTTP --> Contexts
        Contexts --> Database[(PostgreSQL and PostGIS)]
        Worker -->|Reads queued events| Database
        Worker --> Realtime
    end
    Mobile --> HTTP
    Mobile <--> Realtime
    Contexts --> Cache[(Redis)]
    Contexts --> Providers[Maps, weather, AI, and media providers]
    Worker --> Push[Firebase Cloud Messaging]
```

### Repository layout

```text
src/
  bounded-contexts/
    admin/ auth/ friends/ locations/ nearby/
    meetups/ recommendations/ chat/ notifications/
    media/ moments/
  app.module.ts      Root module
  main.ts            Application bootstrap
  infrastructure/    Shared configuration, database, Redis, and outbox infrastructure
  presentation/http/ Shared HTTP controllers and filters
  shared-kernel/     Shared domain primitives
test/                Integration and E2E suites, fixtures, and smoke scripts
docs/                API contracts, architecture notes, and operational guides
```

Inside a bounded context, presentation handles the transport, application coordinates use cases, and domain owns business rules. Infrastructure implements persistence and external-provider adapters. See the [DDD guide](docs/08_huong_dan_cau_truc_ddd.md) for the repository conventions.

## Troubleshooting

| Symptom                                             | What to check                                                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| A port is already in use                            | Change `PORT`, `POSTGRES_PORT`, or `REDIS_PORT` as appropriate and update the client or service URL.                      |
| Migration cannot enable PostGIS                     | Verify that the database selected by `DATABASE_DIRECT_URL` has PostGIS available. The supplied Compose image includes it. |
| Startup reports invalid configuration               | Compare required values with `.env.example` and check the variables named in the startup error.                           |
| Readiness returns HTTP 503                          | Check PostgreSQL and Redis with `docker compose --profile offline ps`. Review application logs for outbox startup errors. |
| Swagger is unavailable                              | Check `SWAGGER_ENABLED` and the `/docs` URL.                                                                              |
| Live venue search fails                             | Check that the server key permits Places API (New) and Routes API and that billing is active.                             |
| Android cannot reach the API                        | Confirm the emulator or LAN address, firewall settings, and the app's debug HTTP policy.                                  |
| An integration or E2E suite uses the wrong database | Check `DATABASE_DIRECT_URL` for migrations and the `PREFERENCE_TEST_*` overrides for Jest.                                |

## Security

- Keep environment files, API keys, and service-account credentials outside version control.
- Use separate JWT secrets and restrict provider keys to the required services.
- Use synthetic credentials and locations in test fixtures. Keep real tokens and private location data out of logs.

## Documentation

The [documentation index](docs/README.md) links to the full project documentation. Start with the guide for the area you are working on.

- [Group recommendation engine](docs/12_meetup_group_recommendation_engine.md) covers candidate retrieval, filtering, routing, Fair Pareto ranking, and replay. New runs apply travel limit, group fit, budget, daylight, and parking adjustments when the necessary evidence is available.
- [Database schema](docs/06_database_schema.dbml) describes the data model.
- [Friends API](docs/friends/friends_api.md), [Chat API](docs/chat/chat_api.md), [Notifications API](docs/outbox_event/notifications_api.md), and [Moments API](docs/25_moments_backend_contract.md) describe the integration contracts.
- [Real-time event contracts](docs/outbox_event/realtime_event_contracts.md) documents socket events and outbox delivery.

## Deployment

Production uses [`compose.prod.yaml`](compose.prod.yaml) with the API, PostgreSQL/PostGIS, and Redis as separate services. The [production workflow](.github/workflows/deploy-production.yml) installs locked npm dependencies, runs checks, builds the Docker image, and applies migrations with `npm run migration:run:prod` before starting the API. Configure deployment values through the production environment.

## License

See the [MIT license file](LICENSE). The private npm package is marked `UNLICENSED` in [`package.json`](package.json).
