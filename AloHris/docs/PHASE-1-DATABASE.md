# Phase 1 database and company isolation results

**Follow-up.** This page captures the original version 3 baseline. All eight scenarios passed again after version 4 added GeoPunch compatibility fields. See the [migration, evidence and scale report](PHASE-1-REHEARSAL.md) for the final Phase 1 findings.

[Run the database package](../packages/database/README.md) · [Integration tests](../packages/database/tests/isolation.test.ts) · [Development plan](../DEVELOPMENT-PLAN.md)

**24 December 2026 · Local development.** Two runs of the eight integration scenarios passed on PostgreSQL 16.15 with Prisma Client and the PostgreSQL adapter at 7.8.0. The second run also checked attempts to switch to a different tenant's role. Both schemas passed Prisma validation, client generation and TypeScript checking. Prisma's live diff reported no differences for the platform and all three tenant schemas.

## What changed

The local database `alohris` runs on `127.0.0.1:5434`. The platform schema has 10 modeled tables plus the Prisma migration ledger. Each company has 28 tables at tenant migration version 3 and a separate pair of web and job logins. The runtime logins have no schema creation grant. The GeoPunch database on port 5433 was left running separately.

All three fixtures began with an `owner` account, an employee numbered `EMP-001`, one audit event and one employee history entry. Two test runs each committed one change in A. The following snapshot was taken after both runs.

| Code | Employee number | Employee name | Revision | History entries | Outbox records | Tables and indexes |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| ALO-A | EMP-001 | Employee ALO-A v3 | 3 | 3 | 3 | 920 kB |
| ALO-B | EMP-001 | Employee ALO-B | 1 | 1 | 1 | 904 kB |
| ALO-C | EMP-001 | Employee ALO-C | 1 | 1 | 1 | 904 kB |

The registry maps each code to a permanent UUID. The schema name is derived from that UUID. Run `npm run db:status` inside `packages/database` for current schema names and counts. A fresh volume generates new identifiers.

## Evidence

| Test | Observed result |
| --- | --- |
| Company resolution | Normalized codes resolved to three distinct tenants. Unknown codes, malformed input and a stale job generation were rejected. |
| Concurrent access | 90 concurrent requests used generated Prisma queries and raw SQL. Employee IDs, namespaces and current roles matched. The three web clients used three distinct PostgreSQL backend processes. |
| Cross-company access | All six source and target combinations denied direct reads and updates in the other schema, including audit and evidence reads, role switching and worker access to outbox and history. Looking up a foreign employee ID through the local client returned no record. |
| Successful write and replay | Each change in A produced one additional audit event, one pending job and one employee history projection. Retrying the request and replaying the job added no duplicates. B and C matched their original snapshots. |
| Failed write | A missing actor or request context blocked the update. A forced failure after observing the new audit event rolled back the employee change, audit and pending work. |
| Local constraints | Duplicate global codes, local logins, employee numbers and attendance submission IDs were rejected. Invalid company and department pairs were rejected. |
| Upgrade interruption | A simulated schema change and version increment on B rolled back while A and C were readable. Two concurrent migration reruns left B at version 3 with unchanged records. |
| Restore | A B-only schema dump was restored to a fresh temporary database. Only B was present. All 28 table counts, the projected history snapshot and the evidence-to-attendance-to-employee link matched. The temporary database was removed. |

## Decision and remaining work

Keep one schema per registered company for the next development step. A single customer Prisma model worked across A, B and C. Company selection and authentication remain separate. The tests use trusted fixture bindings and restricted PostgreSQL logins. They do not establish end-user authentication or enforce all future within-company workflows.

Each additional tenant adds 28 tables and two logins. The A/B/C test routers together allow up to eight connections, including one registry connection per router. The scale tests used larger configurable limits with idle client replacement. The table sizes above are local fixture measurements only.

The history projection runs directly in the test process. Phase 2 will implement queue delivery, retries and the independent worker. The A/B/C evidence rows are synthetic references. The subsequent GeoPunch rehearsal ran in a separate temporary cluster.
