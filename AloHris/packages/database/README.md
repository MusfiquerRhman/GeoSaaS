# AloHris database

[Phase 1 results](../../docs/PHASE-1-DATABASE.md) · [Tenant lifecycle](../../TENANCY.md) · [Docker setup](../../docs/DOCKER.md)

This TypeScript package contains two Prisma 7 clients and a local three-company prototype. It runs in the `alohris-dev` Docker project on `127.0.0.1:5434`, database `alohris`, volume `alohris-dev_postgres_data`. GeoPunch keeps its own project and port 5433.

## Inspect the running database

```powershell
Set-Location -LiteralPath 'E:\Geo Punch SaaS\AloHris\packages\database'
npm run db:status
npm run db:diff
```

The status command uses real tenant and job logins. The diff command compares the platform and three tenant schemas with their Prisma models. SQL triggers, check constraints and grants have separate integration coverage.

## Bootstrap on a new development machine

Use Node.js 22.16 or later in the 22 series, npm and Docker Desktop with Linux containers. Start at the AloHris root.

```powershell
node infra/docker/setup.mjs
Set-Location -LiteralPath 'packages/database'
npm ci
npm run db:up
npm run validate
npm run generate
npm run typecheck
npm run db:setup
npm run db:status
npm test
```

- `db:up` starts PostgreSQL alone. The scripts compare its Compose port with the configured local endpoint. Set `ALOHRIS_DB_PORT` in the root `.env` to override 5434.
- `db:setup` deploys the platform migration and provisions `ALO-A`, `ALO-B` and `ALO-C` with synthetic data. Repeating it checks migration checksums and preserves existing employees and history. Each run records a provisioning attempt.
- `npm test` deliberately appends **one employee revision in A** on each successful run. B and C should stay unchanged. The restore check uses a fresh database with a random name, verifies B and removes that temporary database. Its in-memory backup is limited to 16 MiB for these fixtures.
- Keep the root `.env` and `.env.phase1` private and paired with the persistent volume. The latter stores separate random passwords for the six local tenant logins. Do not add them to source control or a mobile bundle. The sample `owner` accounts have no sign-in password.
- To stop only this database from the project root, use `docker compose -p alohris-dev -f compose.yaml -f compose.dev.yaml stop postgres`. Use `npm run db:up` from this package to start it again.

## Code and responsibilities

| File | Responsibility |
| --- | --- |
| [Platform schema](prisma/platform/schema.prisma) | Company codes, registrations, version ledger, lifecycle events and pending work |
| [Tenant schema](prisma/tenant/schema.prisma) | One reusable model for each customer with 28 tables |
| [Client routing](src/clients.ts) | Resolve a normalized code, validate an active tenant and generation, bind a restricted role and a fixed schema |
| [Local setup](scripts/setup.ts) and [tenant migrations](scripts/migrate.ts) | Reserve known test registrations, create dedicated logins, apply ordered SQL, seed fixtures and resume runs |
| [Employee service](src/employee.ts) and [database trigger](prisma/tenant/migrations/0003_audit/migration.sql) | Check the admin actor, update by revision, persist an allowlisted audit event and pending work atomically |
| [History projection](scripts/project-history.ts) | Process the employee history event once using the tenant job login. Leave queue publishing to Phase 2. |
| [Integration suite](tests/isolation.test.ts) and [B restore](scripts/restore.ts) | Exercise isolation, retries, permissions, recovery and evidence links |

## Change the schema

1. Change the appropriate Prisma model. Run `npm run validate` and `npm run generate`.
2. Add the next numbered migration. Platform migrations use Prisma Migrate. For tenants, put reviewed SQL in `prisma/tenant/migrations/NNNN_description/migration.sql` with consecutive numbers. Leave applied files immutable. Use unqualified tenant object names, with no references to `public` or a particular customer. The runner chooses and locks the workspace, selects its schema in a transaction and records the version and checksum.
3. Review grants for both tenant roles and audit coverage for new writes. Apply locally with `npm run db:setup`. Run `npm run db:diff`, `npm run typecheck` and `npm test`.

The [CLI configuration](prisma.config.ts) uses an offline fallback address for schema tooling. The local scripts supply their own migration URL. Keep bootstrap and migration credentials outside request handlers. The Prisma adapter selects a schema and PostgreSQL grants control access to the underlying objects. [Prisma adapter configuration](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/postgresql) · [PostgreSQL schema privileges](https://www.postgresql.org/docs/16/ddl-schemas.html)

## Prototype limits

The router accepts a tenant binding from an authenticated session or a validated job. The local CLI creates roles with the development owner. The router defaults to three resident tenant clients in tests, eight for the web app and four for automation. It replaces idle clients and queues up to 128 waiting operations. Admins can create employees, change names, request sample jobs and retry failed work. Production still needs a credential store and restricted provisioning.

For the [Phase 2 services](../../docs/PHASE-2.md), run `npm run db:access` after `db:setup`. It creates local owner credentials and exports separate tenant secrets for web and automation. The SQL integration suite uses a synchronous projection helper. Stop the development automation container for `npm test`, then restart it for `npm run test:phase2`.

## Phase 1 rehearsals

See [results and commands](../../docs/PHASE-1-REHEARSAL.md#reproduction). The scale test and migration dry run create disposable PostgreSQL 16 containers with loopback-only ports, temporary passwords and memory-backed database files. No changes are made to the A/B/C fixtures by these two commands.

The migration rehearsal reads the original GeoPunch web project's database configuration. Set `GEOPUNCH_ROOT` to the original checkout root if it differs from `E:\GeoPunch`. The checkout must include the reviewed SQL, Prisma model and both upload folders. Use the [GeoPunch Docker overlay](../../docs/DOCKER.md) to build the local web development image for the authenticated photo check. The commands use the Docker CLI, Git, tar, Node.js and the locked dependencies. Check `photoGate` separately from migration success. The production deployment requires full evidence and credential reconciliation.
