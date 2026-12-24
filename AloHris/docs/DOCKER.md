# Running AloHris with Docker

Run these PowerShell commands in `E:\Geo Punch SaaS\AloHris`. Use Docker Desktop with Linux containers, Compose with `!override` support and Node.js 22. The local checks used Compose 5.2.0. The base stack works immediately. The GeoPunch overlay provides working app code while the three AloHris projects are being developed.

| Configuration | Purpose | Default project |
| --- | --- | --- |
| [compose.yaml](../compose.yaml) | Private PostgreSQL 16 and Redis 7 with persistent volumes | `alohris-dev` |
| Add [compose.dev.yaml](../compose.dev.yaml) | Next.js development, independent automation, optional Android profiles | `alohris-dev` |
| Also add [compose.geopunch.yaml](../compose.geopunch.yaml) | Use snapshots of GeoPunch and a test worker, with an empty GeoPunch schema | `alohris-geopunch` |
| Base plus [compose.prod.yaml](../compose.prod.yaml) | Production image targets, restart policies and a host reverse proxy upstream | `alohris-prod` |
| Append [compose.maps.yaml](../compose.maps.yaml) to a web stack | Optional private OpenStreetMap tiles | Same as the chosen stack |

Keep these project names distinct. A shared `-p` or `COMPOSE_PROJECT_NAME` overrides the separation of their volumes. Use the same files and project name for every command on one stack.

For the current AloHris web app, run `node infra/docker/phase2.mjs setup`. This installs dependencies, applies development migrations, creates fixture access and starts the four services. [Sign in and verify Phase 2](PHASE-2.md). Use sections 1–3 below for database-only work or the separate legacy project.

## 1. Start the database and Redis

```powershell
Set-Location -LiteralPath 'E:\Geo Punch SaaS\AloHris'
node infra/docker/setup.mjs
docker compose up -d --wait
docker compose ps
docker compose exec postgres psql -U alohris_owner -d alohris -c '\du'
docker compose exec redis redis-cli ping
```

[Setup](../infra/docker/setup.mjs) creates a local, ignored `.env` from [.env.example](../.env.example) with independent random hexadecimal credentials. It preserves an existing file. Keep these secrets private. Avoid sharing unredacted `docker compose config` output. Use `node infra/docker/check.mjs` to validate the Compose combinations using placeholders.

The base publishes no ports. To connect a host database tool, run `docker compose -f compose.yaml -f compose.dev.yaml up -d --wait postgres redis` and use `127.0.0.1:5434`, database `alohris`. The development stack reads `ALOHRIS_DB_PORT` and GeoPunch uses `POSTGRES_PORT` (5433). Keep those ports distinct. See the [database package](../packages/database/README.md) for the optional Phase 1 migrations and synthetic A/B/C fixtures.

The [first-boot SQL](../infra/docker/postgres/10-roles.sql) creates separate logins for web, automation and migrations. The bootstrap owner stays inside PostgreSQL. Only `alohris_migrate` gets permission to create schemas among the three app roles. Future migrations must explicitly grant access to platform and tenant objects. No tenant, HR tables or admin account are seeded by default. See the [tenancy plan](../TENANCY.md).

## 2. Run the existing GeoPunch apps locally

The project already has a local snapshot on the development machine. On a fresh checkout, the same command prepares it from `E:\GeoPunch`. For a different source location append the folder path after `--geopunch`.

```powershell
node infra/docker/setup.mjs --geopunch
$geo = @('-f','compose.yaml','-f','compose.dev.yaml','-f','compose.geopunch.yaml')
docker compose @geo --profile mobile up -d --build --wait
docker compose @geo --profile mobile ps
docker compose @geo exec automation npm run --silent healthcheck
```

Open [the login page](http://127.0.0.1:3100/login) and [Metro status](http://127.0.0.1:8081/status). Omit `--profile mobile` to start only the backend. The login page uses the original GeoPunch routes. Sign-in requires a separately created test account. No customer records, upload directories, environment files, precompiled native project or signing keys are imported.

- The ignored `.docker-src/` folder contains snapshots of selected source directories, manifests and lockfiles. Setup verifies the empty [legacy schema initializer](../infra/docker/postgres/20-geopunch.sql) input against the reviewed GeoPunch DDL checksum. It leaves both original projects unchanged. To refresh, move the old snapshot aside, rerun setup and rebuild. Changes in the original directories do not sync automatically.
- The [test worker](../infra/docker/probe/probe.mjs) uses one dedicated BullMQ queue. Its health command enqueues a job, waits for the worker to run `SELECT 1` as `alohris_automation` and checks the result. It requires no employee access. History, notifications, scheduled reports and outbox processing are still [Phase 2 work](../alohris-automation/README.md).
- GeoPunch tables are created only on first boot of this stack's fresh database. The web login can access those tables. The worker receives no grants on them.

## 3. Android development and debug APK

The [mobile Dockerfile](../alohris-mobile/Dockerfile) provides Metro and an optional Linux x86-64 Android build image. Run the device or emulator on the host. Use an Expo development client for the native selfie module.

```powershell
docker compose @geo --profile android run --build --rm --no-deps android
```

This downloads the SDK image and Gradle dependencies on first use. Reserve several gigabytes for the initial toolchain. The `android_sdk` and `gradle_cache` volumes keep project-specific SDK, NDK and Gradle downloads across runs. When switching SDK images, check the cached tool versions.

The [build script](../infra/docker/build-android.sh) runs Expo prebuild when needed and builds a debug APK for ARM64 and x86-64 at `artifacts/android/app-debug.apk`. Use a separate emulator or test device. The snapshot retains GeoPunch's package ID and a debug signature can conflict with an installed release. Release signing and Play Store distribution remain outside Compose.

- **Android emulator** uses `http://10.0.2.2:3100` as the API origin and `10.0.2.2:8081` for Metro. The app adds `/api`. Keep Metro on port 8081 for automatic discovery.
- **Physical device over USB** can use `adb reverse tcp:3100 tcp:3100` and `adb reverse tcp:8081 tcp:8081`. Set `METRO_HOST=127.0.0.1` and `EXPO_PUBLIC_API_URL=http://127.0.0.1:3100` in `.env`.
- **Trusted LAN** requires the host LAN IP in `DEV_BIND_ADDRESS`, `METRO_HOST` and the API origin. Restrict access to test devices. PostgreSQL remains on loopback. After changing the origin, recreate Metro. Rebuild the debug client after changing the HTTP policy or native modules.

Only public mobile options go to Expo. Use HTTP solely for local testing. Use an HTTPS API origin and disable cleartext for release builds.

## 4. Switch to the AloHris applications

After [first setup](PHASE-2.md), rebuild or watch the web and worker with the following commands. AloHris uses port 3200 locally. The mobile target remains reserved for the React Native work.

```powershell
$dev = @('-f','compose.yaml','-f','compose.dev.yaml')
docker compose @dev up -d --build --wait
docker compose @dev watch web automation
```

| Build | Expected contract |
| --- | --- |
| [Web](../alohris-web/Dockerfile) | `npm run dev` starts Next.js on 3000. Docker generates clients before building standalone Next.js. The health check uses `/api/health`. The same service hosts the dashboard, tRPC and REST. |
| [Automation](../alohris-automation/Dockerfile) | `npm run build`, then production dependencies only. `npm start` runs workers and handles shutdown. `npm run healthcheck` must verify worker readiness. The worker has no published port. |
| [Mobile](../alohris-mobile/Dockerfile) | Expo CLI, Expo Router, native modules and an Android debug target. Use the same profile commands with `@dev` in place of `@geo`. |

The build context is the project root. Web and automation share `/workspace/packages`. Expo receives only `packages/shared-types` from the shared code. Keep dependencies and generated assets reproducible from the consuming package's lockfile and scripts. Compose Watch rebuilds the servers and syncs mobile source for the actual AloHris projects.

## 5. Production deployment contract

Use an independent, protected environment file with fresh secrets matching [.env.example](../.env.example). The example below assumes a Linux host with a TLS reverse proxy forwarding to `127.0.0.1:3100`. Use a separate production host or choose a different web port if development is also running.

```sh
docker compose --env-file /etc/alohris/production.env -f compose.yaml -f compose.prod.yaml config --quiet
docker compose --env-file /etc/alohris/production.env -f compose.yaml -f compose.prod.yaml build web automation
docker compose --env-file /etc/alohris/production.env -f compose.yaml -f compose.prod.yaml up -d --wait postgres redis
# Apply the reviewed platform and tenant migrations before starting application services.
docker compose --env-file /etc/alohris/production.env -f compose.yaml -f compose.prod.yaml up -d --wait
```

The production configuration is a deployment template. Supply separate web and worker tenant credentials from a production secret store, configure TLS, apply reviewed migrations and test recovery before launch. Keep all development credential files and the GeoPunch overlay off production hosts. Only the worker writes private reports. Web uses secure cookies and a read-only reports mount. Redis uses append-only persistence and `noeviction`. PostgreSQL holds the audit log and transactional outbox.

## Optional maps

Set `MAP_TILE_UPSTREAM_URL` to an existing tile server URL ending in `/tile`, or run a dedicated tile server with the extra overlay. The original GeoPunch web server proxies the tiles. Only the web container joins both networks.

```powershell
docker compose @geo -f compose.maps.yaml up -d tiles web
docker compose @geo -f compose.maps.yaml logs -f tiles
```

The first start downloads a Bangladesh OpenStreetMap extract by default. Set `MAP_PBF_URL` before first boot to select a different extract. The import uses its own volumes and up to 6 GiB of memory. Budget extra disk space and startup time. This is a static snapshot with automatic map updates disabled. The [startup script](../infra/docker/start-tiles.sh) stops after an interrupted import so the incomplete database can be inspected.

## Operations and persistence

```powershell
docker compose @geo logs --tail 80 web automation
docker compose @geo stop automation
docker compose @geo start automation
docker compose @geo --profile mobile down
```

Include `-f compose.maps.yaml` when stopping a stack started with maps. Use `docker compose down` for the base stack. Ordinary shutdown preserves named volumes. **Adding `--volumes` deletes persistent data.** Back up PostgreSQL and private files together before upgrades. Changing passwords in an environment file does not change existing PostgreSQL roles or rerun initialization. Rotate role credentials in PostgreSQL and update the matching services together.
