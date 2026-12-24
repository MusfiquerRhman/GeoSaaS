# Phase 2 web and automation

[Plan](../DEVELOPMENT-PLAN.md) · [NEXUS conventions](../NEXUS.md) · [Folder map](FOLDER-STRUCTURE.md) · [Docker](DOCKER.md)

## Start a local workspace

Use Node.js 22.16 or newer in the 22 series, npm and Docker Desktop with Linux containers. From the AloHris directory, run the setup command once on a development machine.

```powershell
Set-Location -LiteralPath 'E:\Geo Punch SaaS\AloHris'
node infra/docker/phase2.mjs setup
```

Setup preserves an existing `.env`, installs locked dependencies, builds the shared packages, initializes the local PostgreSQL database, applies tenant migration 0005, creates development access and starts the web, automation, PostgreSQL and Redis services. It checks the registration IDs of the synthetic fixtures before generating credentials. Allow extra time for the first Docker build.

Open [AloHris](http://127.0.0.1:3200/login). Enter `owner` and the password from the matching line of `.env.owners`. The port can be changed with `ALOHRIS_WEB_PORT`. The separate GeoPunch project uses port 3100.

| Company code | Local password entry |
| --- | --- |
| ALO-A | `ALO_A` |
| ALO-B | `ALO_B` |
| ALO-C | `ALO_C` |

These are development admins. Keep `.env`, `.env.phase1`, `.env.owners` and `.env.tenants.*` private. Each service receives only its own tenant role credentials. The browser receives an HTTP-only cookie valid for eight hours. The database stores a token digest and checks active admin status, tenant identity and generation. Logout revokes the session. To rotate one development owner and revoke their sessions, use `npm --prefix packages/database run db:access -- --rotate ALO-A`.

## Try the admin pages

1. In **Employees**, search by name or employee number, open **Add employee**, then edit the new profile. The employee number is fixed after creation. A stale revision fails so a concurrent edit cannot silently overwrite a newer change.
2. Reopen the profile to see its latest 25 revisions. The employee and audit event commit immediately. A pending indicator appears while automation adds the history entry.
3. Open **Activity** to see the latest 60 jobs. **Test notification** delivers an in-app message for the requesting admin. **Daily report** retrieves the workspace's daily CSV snapshot of employee audit counts. The first scheduler check each local day takes the snapshot. Later requests return that same file. **Retry** is available for failed work.
4. Sign out and open another company. Each workspace has its own `EMP-001` and history. Tenant identity comes from the verified server session. An API caller cannot select another database schema.

## Code layout

| Area | Entry points and responsibilities |
| --- | --- |
| Next.js App Router | [Login](../alohris-web/src/app/%28public%29/login/) and [admin routes](../alohris-web/src/app/%28authed%29/admin/). The employee list, `new` and `edit/[id]` reuse `config/` columns, fields, Zod schemas and a React Hook Form hook. |
| Atomic Design | [Components](../alohris-web/src/components/) exports atoms, molecules, organisms and templates. Pages assemble them. The admin design uses the existing AloHris branding and a responsive web layout. |
| Client state | [tRPC and TanStack Query](../alohris-web/src/trpc/) use a query client per account. Session changes clear cached queries and mutations. [Zustand](../alohris-web/src/store/) holds navigation state. |
| Web API | [tRPC routers](../alohris-web/src/server/api/) and [REST](../alohris-web/src/app/api/v1/) call the same [directory service](../alohris-web/src/server/services/directory.ts). Active admins may read. Read-only accounts cannot write. |
| Shared code | [Database](../packages/database/) owns Prisma, migrations, credentials, session and employee operations. [Job contracts](../packages/job-contracts/src/) validates versioned queue references. [Shared types](../packages/shared-types/src/) contains client-safe identities, profiles and statuses. |
| Automation | [Dispatcher and workers](../alohris-automation/README.md) use PostgreSQL, Redis and BullMQ. A database trigger records the employee event and outbox entry in the write transaction. The web server has no Redis dependency. |

Use the web `~/*` alias for `src/*`. Each package has its own npm lockfile. Build shared types, job contracts and database before building the applications. `node infra/docker/phase2.mjs install` does a clean locked install and builds all shared code without starting containers.

## API surface

REST uses JSON under `/api/v1`. Browser writes use the same origin. Both transports use the same session cookie. All request IDs are UUIDs. Reuse the same ID and body to retry a write.

| REST | tRPC under `/api/trpc` | Use |
| --- | --- | --- |
| `POST /session`, `GET /session`, `DELETE /session` | Shared session context | Sign in with `code`, `login` and `password`, inspect identity or sign out |
| `GET /employees`, `GET /employees/:id` | `employees.list`, `employees.get` | Search, paginate with `offset` and `limit`, retrieve a profile and history |
| `POST /employees` | `employees.create` | Supply `name`, `employeeNo` and `requestId` |
| `PATCH /employees/:id` | `employees.update` | Supply `name`, `expectedRevision` and `requestId`. tRPC also takes `employeeId` |
| `GET /jobs`, `GET /jobs/:id` | `jobs.list`, `jobs.get` | Check progress, attempts and failures |
| `POST /jobs` | `jobs.sample` | Supply `kind` as `notification.test` or `report.daily` and a `requestId` |
| `POST /jobs/:id/replay` | `jobs.replay` | Retry a failed job after correcting its cause |
| `GET /jobs/:id/download` | — | Download a completed report within the authenticated tenant |

## Operate and verify

Use the same Compose project and overlays for every command. The following PowerShell commands show independent service operations.

```powershell
$dev = @('-p','alohris-dev','-f','compose.yaml','-f','compose.dev.yaml')
docker compose @dev up -d --wait web automation
docker compose @dev ps
Invoke-RestMethod http://127.0.0.1:3200/api/health
docker compose @dev exec -T automation npm run --silent healthcheck
docker compose @dev stop automation
docker compose @dev start automation
docker compose @dev up -d --build --wait web automation
```

The dispatcher polls every two seconds and submits batches of up to 25 references per workspace. It checks stale deliveries after 30 seconds. BullMQ makes up to three attempts with exponential backoff. Failed work stays in PostgreSQL for authorized replay. The job key includes tenant, generation, outbox ID and replay counter. The processed marker and history row commit together. Report files use private tenant directories on a shared volume. The internal health endpoint reports polling time, errors, oldest pending age and recent queue timings in milliseconds.

Run local verification from the same directory. The database suite runs with automation stopped to avoid racing its synchronous history check. The Phase 2 integration test checks the local Docker project and fixture registrations, briefly stops its Redis, restarts automation, creates or reuses `TEST-PHASE2` in A, edits A and B fixture names and records test jobs. Leave the fixture records intact for repeat runs.

```powershell
node infra/docker/check.mjs
node infra/docker/phase2.mjs check
npm --prefix packages/database run db:diff
docker compose @dev stop automation
try { npm --prefix packages/database test } finally { docker compose @dev start automation }
npm --prefix packages/database run test:phase2
npm --prefix alohris-web run test:browser -- --edit-fixture --screenshots
```

The browser test uses Edge on Windows and Playwright Chromium on Linux. The optional `--edit-fixture` flag changes and restores the name of `TEST-PHASE2` in A, adding two audit entries. Omit this flag if the integration fixture has not been created. Screenshots are optional and saved locally under `artifacts/`. The [GitHub Actions workflow](../../.github/workflows/alohris.yml) installs dependencies, checks code, starts fresh fixtures and exercises delivery and the browser. Results below are from local runs.

## Local verification results

- Web and automation TypeScript, lint, unit tests and production builds passed. Prisma validated both schemas. The platform and A/B/C had no drift. The production web image returned HTTP 200 for sign-in and database readiness against the development stack.
- All eight database integration cases passed, including the B-only restore. The original GeoPunch project passed 82 tests with `npm run test:admin`. The legacy endpoints still run separately.
- REST and tRPC created one profile from concurrent identical requests. Retrying an update with Redis stopped returned the same event. PostgreSQL stored the audit event and pending job. After recovery, a second delivery of the same reference produced one history entry.
- The test simulated an exhausted notification, checked cross-tenant denial and verified one authorized retry. Two requests for the same report returned the same file ID. B could not download A's report.
- Browser checks covered signed-out redirects, sign-in, directory, employee editor, Activity, compact navigation, sign-out and switching from A to B. The credential form submits via POST and waits for hydration.

### Local export measurement

The test streamed one million synthetic CSV rows into a checksum inside a separate process in the automation container using A's database binding. B's save finished while the export was still running. The local development server handled ten sequential B directory reads per sample.

| Measurement | First verification | After clean install and rebuild |
| --- | ---: | ---: |
| Idle directory median / maximum | 24 / 185 ms | 19 / 26 ms |
| During export median / maximum | 22 / 32 ms | 24 / 37 ms |
| B profile save during export | 64 ms | 70 ms |
| B history wait / total time from outbox creation | 1,751 / 1,759 ms | 158 / 170 ms |

These observations confirm independent completion on this machine. A production capacity target needs a longer workload with representative data, file storage and concurrent users.

## Remaining work

React Native setup and legacy endpoint migration remain open. Phase 3 adds public registration and restricted provisioning. Phase 4 extends access beyond admins with individual permissions, internal company and department scopes, and named approval assignments. Before production, implement secure credential distribution, shared login throttling, report expiry and retention, and operational alerting. The sample notification is in-app only. The sample report is a first-run snapshot and has no missed-day backfill. The [GeoPunch photo verification requirement](PHASE-1-REHEARSAL.md) still applies to migration.
