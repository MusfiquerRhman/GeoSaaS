# Phase 1 migration and scale results

**24 December 2026 · Development rehearsal complete. Production photo reconciliation is blocked.**

[Development plan](../DEVELOPMENT-PLAN.md) · [Database commands](../packages/database/README.md) · [A/B/C isolation](PHASE-1-DATABASE.md)

The rehearsal reproduced the structure and relationships of the configured GeoPunch database in an isolated PostgreSQL instance. All 19 employees, 994 historical punches and 994 evidence references reconciled. The local photo collection matched **0 of the 994 current paths**. The remote files were outside the approved local check. Their existence and condition remain unknown.

## Data source and scope

The empty GeoPunch demo database and a network-disabled clone of the stopped local PostGIS volume had no application data to import. The rehearsal used the database configured in the original GeoPunch web project. PostgreSQL reported version 16.4, time zone `Etc/UTC` and `transaction_read_only=on`. The final aggregate report was recorded at 16:48 UTC.

- The source ran one repeatable-read, read-only transaction per rehearsal and rolled it back. The configured endpoint lacked TLS. To limit exposure, PostgreSQL masked personal fields and remapped IDs consistently before sending the logical snapshot. Technical metadata, event times and numeric statuses were retained. Use a protected connection or local backup for full-fidelity migration.
- The staging database used reviewed GeoPunch DDL and eight source tables. No production rows were put in A, B or C. The temporary database, roles, test login and local web container were removed after verification. Only aggregate results were saved.
- For this exercise both internal companies belonged to one temporary workspace. Confirm customer ownership and mapping before cutover. Employment assignment dates use the rehearsal date as a placeholder. Unavailable geofence radii remain null.
- Original identities, password hashes, note text, contact details, device secrets, GPS values and addresses were excluded or substituted. Counts, nulls and joins were checked on the masked rows. A later protected rehearsal must test original values and real credentials. No login against a production account was attempted.

## Source reconciliation

The working tree at GeoPunch commit `8ee12c38` included 32 modified tracked paths and 10 untracked entries. The comparison used those working files, including the admin read-only change. The Prisma scalar field names matched all eight database tables. Reviewed SQL column types, lengths, timestamp precision and nullability matched the source. The notes, trusted-device and read-only patches were represented.

Two indexes in `SQL/CREATE TABLES.sql` were absent in the configured database and GeoPunch Prisma model. They are `attendance_record_employee_submitted_at_idx` and `attendance_record_status_submitted_at_idx`. No production DDL was run. The AloHris employee and event-time index exists. Evaluate the need for status filtering on representative reports before adding another index.

| Source | Rows | Rehearsal outcome |
| --- | ---: | --- |
| Companies | 2 | Both retained as operating companies |
| Departments | 8 | All imported |
| Designations | 12 | All imported |
| Offices and office locations | 2 each | Both sets imported |
| Employees | 19 | 19 linked accounts and organizational assignments, plus a disabled migration service identity |
| Trusted devices | 0 | Table and constraint coverage only |
| Attendance records | 994 | 994 historical events, 994 distinct evidence references |
| Records with notes | 84 | Presence retained, content masked |

No employee lacked a card number, name, company or department. There were no duplicate normalized card numbers. The source reported 19 populated password hashes, no populated plaintext passwords and no read-only employees. The import generated 19 audit events, 19 pending history jobs and 19 projections. Replaying the projection added zero rows.

Attendance timestamps ranged from `2026-10-27 02:38:31.278` through `2026-12-24 16:00:49.228`. The source column has no time zone. The rehearsal preserved the raw value and applied GeoPunch's UTC interpretation. All 55 represented Dhaka calendar days had identical source and target totals. Numeric statuses were unchanged. Status 0 had 15 rows, status 1 had 15 and status 2 had 964. No timestamp or employee link was missing. Historical punches remained unpaired, with no inferred shifts or checkouts.

## Photo checks

| Location | Copies checked |
| --- | ---: |
| Working tree, public and private | 12 + 2 |
| Standalone Next.js build, private | 2 |
| Running local GeoPunch container, public and private | 12 + 1 |
| GeoPunch ZIP and maps deployment archive | 12 + 12 |
| **Total** | **53** |

There were 14 distinct upload paths and 10 distinct byte sequences. All 53 copies decoded. Three public paths contained PNG images named with a JPG extension, appearing in 12 copies. Identical paths held consistent bytes. No file was renamed or deleted.

A disposable GeoPunch web instance used read-only mounts and synthetic attendance links. Anonymous retrieval returned HTTP 401. A synthetic signed-in user retrieved all 14 working-tree files and each response matched the local byte digest. This verifies the local download mechanism for both storage paths.

All 994 source references used the private endpoint. No local path matched, even when checking the alternate folder. The rehearsal left the 994 storage keys empty and recorded `missing_local`. It never attached an unrelated photo. The 14 local paths have no reference in this snapshot. Treat them as unmatched until ownership and retention are established.

**Release requirement.** Reconcile the corresponding private and legacy upload volumes from the same deployment and snapshot window. Verify each file's bytes, type, access restrictions and source link before assigning a storage key. Review any missing paths, format mismatches and unreferenced files. Keep migration blocked while unresolved evidence remains.

## Scalability

PostgreSQL 16 ran in disposable, memory-backed Docker containers. The test used version 4 of the tenant migrations and real Prisma clients. No customer target was specified, so the runs used 10, 100 and 200 registered customers. The larger run used synthetic data matching the GeoPunch row counts per customer. These are single local runs, sensitive to CPU, caching and Docker overhead.

| Metric | 10 companies | 100 companies | 200 companies |
| --- | ---: | ---: | ---: |
| Employees per company | 1 | 1 | 19 |
| Punches per company | 1 | 1 | 994 |
| Tenant tables | 280 | 2,800 | 5,600 |
| Total table and index space | 8.91 MiB | 89.06 MiB | 311.74 MiB |
| Provisioning, four at a time | 0.71 s | 3.92 s | 8.75 s |
| Reapply existing migrations and grants | 24.5 ms | 202.3 ms | 365.8 ms |
| Read p95 across eight resident companies | 173.9 ms | 133.9 ms | 131.1 ms |
| Read p95 rotating through every company | 319.2 ms | 324.5 ms | 286.1 ms |
| Cross-company role pairs checked | 180 | 19,800 | 79,600 |
| Unexpected access | 0 | 0 | 0 |

The 200-company run added 3,800 employee records in total, 198,800 punches and matching synthetic evidence references. The extra population step took 2.97 seconds after provisioning. It also checked 200 audited renames, projected 4,000 history records and replayed the work without duplicates. The read checks verified tenant ID, role, schema, employee, history and, in the expanded run, attendance and evidence counts. A sample single-company custom database dump took 736 ms including Docker startup for the command. It contained 280,330 bytes. Photos were outside this measurement.

**Findings and decision.** Parallel provisioning exposed contention on the shared database access control list. The provisioning code now serializes just the database grant. Tenant schema work remains concurrent. The router now recycles idle clients instead of refusing every new company beyond its initial pool. Each client retains a single credential and schema. Tests allocated eight web clients, four worker clients and two registry clients, separate from the setup and measurement connections.

Keep schema-per-customer for Phase 2. With 24 concurrent callers at 200 companies, rotating reads were about 2.2 times slower at p95 than requests focused on eight companies. The rotating run completed 93.6 checks per second. Before launch, repeat on the intended storage and network with the expected customer count, real concurrency and heavy reports. Measure pool churn, queue waits, backup and restore time, and catalogue growth. These tests do not establish a production capacity guarantee.

## Reproduction

From `packages/database`, use the [package instructions](../packages/database/README.md) for installation. The [rehearsal](../packages/database/scripts/legacy/rehearse.ts) needs the original GeoPunch checkout and the local `alohris-geopunch-web` development image. Its default database connection requires TLS. The [scale script](../packages/database/scripts/scale.ts) uses generated data only. Results are stored locally in `artifacts/phase1/` and replaced on each rerun.

```powershell
npm run db:rehearse
npm run db:scale -- 10
npm run db:scale -- 100
npm run db:scale -- 200 --expanded
```

For the specific non-TLS source used here, the masked run was invoked with `npm run db:rehearse -- --masked-no-tls`. The flag allows unencrypted transport for that run and keeps source-side masking enabled. Prefer a TLS-enabled endpoint for future tests. Check `photoGate` in the results separately from the command exit status. A completed rehearsal can report a blocked release.
