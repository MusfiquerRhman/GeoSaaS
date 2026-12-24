# Company registration, data isolation and history

[Development plan](DEVELOPMENT-PLAN.md) · [Access rules](ACCESS.md) · [Migration assessment](GEOPUNCH.md)

**Required outcome.** A company can register on a public page, obtain a company code and receive a working HRIS automatically. Each registered company has separate data. Closing a company removes its data through a managed deletion process. Administrators can trace changes as in NEXUS.

**Proposed interpretation.** A registered customer is a **tenant**, also called a workspace in the app. Registration creates its first operating company. One customer may manage additional internal companies and departments through the existing selection feature. Independent customer registrations always have separate workspaces. If the product allows only one operating company per tenant, keep that company preselected and show the department selector.

## Storage decision

[Phase 1 results](docs/PHASE-1-DATABASE.md) cover the initial A/B/C isolation checks. Each development schema uses `t_` and the full tenant UUID without hyphens. Continue with this layout through Phase 2 after the [masked migration and 200-company test](docs/PHASE-1-REHEARSAL.md). Measure production capacity at pilot time. Keep the shared database grant serialized and the per-tenant migrations independent.

**Phase 1 recommendation.** Test one PostgreSQL schema per registered customer. Each schema contains the same customer tables with the same names. Company codes are user-facing. A permanent internal ID determines the database schema. The examples below abbreviate those internal IDs.

| Registered customer | Login code | Users | History | Attendance |
| --- | --- | --- | --- | --- |
| A | `ALO-A` | `t_01.users` | `t_01.users_history` | `t_01.attendance_events` |
| B | `ALO-B` | `t_02.users` | `t_02.users_history` | `t_02.attendance_events` |
| C | `ALO-C` | `t_03.users` | `t_03.users_history` | `t_03.attendance_events` |

The tables are separate. PostgreSQL allows identical names in different schemas. Access depends on grants, so each customer needs restricted database access in addition to the namespace. [PostgreSQL schemas and privileges](https://www.postgresql.org/docs/current/ddl-schemas.html)

| Option | Advantage | Cost and fit |
| --- | --- | --- |
| Prefixed tables such as `a_user`, `b_user`, `c_user` | Directly follows the proposed naming scheme. | Every model, join, history table and upgrade needs a customer-specific table mapping. The prefix alone gives no access control. This is the hardest fit for the existing typed Prisma queries. |
| **Schema per tenant** | Separate tables, stable model names, one customer namespace to create and retire. | Apply each migration to every tenant. Manage grants, connection limits and per-tenant restores. Best match for the requested table lifecycle if the Phase 1 tests pass. |
| Shared tables with `tenant_id` | One schema migration per release and fewer database objects as the customer count grows. | Every relationship and query needs tenant-aware constraints and isolation. Consider this if per-schema operations become too costly and the owner accepts shared tables. PostgreSQL row-level security also needs an appropriate runtime role. [Row security policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) |
| Separate database per tenant | Independent database boundary and a clear unit for backup and restore. | More databases, connections, upgrades and operational work. Evaluate for customers with stronger isolation requirements. |

**Prisma approach.** Keep two generated clients, one for a fixed platform model and one reusable customer model. Prototype the PostgreSQL adapter's schema option with a server-selected tenant role. The current GeoPunch adapter includes this option. Prisma's declared multi-schema feature lists schema names in the model, which would require configuration changes as customers register. Test the single-customer model with dynamic adapter configuration before rollout. [Prisma PostgreSQL adapter](https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/postgresql) · [Prisma multi-schema configuration](https://www.prisma.io/docs/orm/v7/prisma-schema/data-model/multi-schema)

## Database blueprint

| Location | Proposed records | Purpose |
| --- | --- | --- |
| Shared `platform` schema | `tenants`, `company_codes`, `registrations`, `provisioning_runs`, `tenant_migrations`, `deletion_requests`, `lifecycle_events` | Resolve a code to a stable tenant ID, schema, state and version. Record verification, retry progress and lifecycle actions. Keep HR data inside the customer schema. |
| Each tenant · accounts | `users`, `employees`, `sessions`, `trusted_devices` | Keep account identity and employment separate. Preserve legacy employee IDs and allow the initial owner account before an employee profile exists. |
| Each tenant · organization | `companies`, `departments`, `company_departments`, `designations`, `offices`, `office_locations`, `employment_assignments` | Support effective dates, site time zones, geofences and valid company–department pairs. |
| Each tenant · access | `modules`, `user_permissions`, `user_data_scopes`, `approval_assignments` | One grant per user and module. Scope rows must reference valid company–department pairs. Configure approvers by request type. |
| Each tenant · operations | Shift rules, assignments, work sessions, break intervals, attendance events, evidence, receipts, leave ledger, requests, decisions, visits, tasks and notices | Add these through versioned migrations as features ship. Preserve original events and record corrections separately. |
| Each tenant · history | `audit_events`, `users_history`, `employees_history`, `user_permissions_history`, `approval_assignments_history` and related tables | Persist immutable events with each write. The history worker builds searchable per-entity timelines from those events. |
| Platform and tenant automation | `outbox_events`, `job_runs` and `processed_events` in the owning schema | Keep lifecycle work in the platform schema and customer jobs in the tenant schema. Track retries and enforce unique processing keys. |

Normalize company codes consistently and enforce global uniqueness at the registry. Enforce employee number and login uniqueness inside the tenant. The same employee number can exist in A and B. Scope client event IDs to the submitting account and reject duplicate writes. Keep foreign keys within a customer schema. Store the internal tenant ID on sessions, queued jobs, media references and exported files.

## Registration and provisioning

1. **Register.** A visitor opens `/register` and enters company name, owner name, verified contact, credentials and time zone. Show the proposed code or allow an available code. Reserve it atomically and expire incomplete registrations. Verify the owner before provisioning.
2. **Reserve.** Record a unique registration request ID, immutable tenant ID and system-generated schema name. Put the tenant into `provisioning`. A duplicate request returns its existing status. Concurrent requests cannot claim the same code.
3. **Provision.** A restricted provisioning worker creates the tenant schema and database permissions, applies the canonical customer migrations, records the version and prepares a private storage prefix. Resume from verified steps on retry. The normal web and mobile request handlers cannot create or drop schemas.
4. **Seed.** Create the first company, initial owner with Admin access, settings, module catalogue, permission definitions, approval types and baseline history. Keep real employees, departments, approvers, zones and pay rules for the administrator to configure.
5. **Verify and activate.** Check the schema version, initial account, grants, history and storage. Mark the tenant `active` only when all checks pass. Display the code and login link. Provide a setup checklist for sites, departments, employees, permissions, shifts and approvers.
6. **Recover.** Failed runs remain unavailable for sign-in. Show a reference number and a retry state. Log failed steps without credentials. Retry with the same IDs and reconcile partial resources before cleanup. An email delivery failure should retry the email without provisioning a second workspace.

## Access and upgrades

- On web and Android, resolve the company code against the registry, verify the tenant is active, then authenticate inside that tenant. Bind the resulting session to the immutable tenant ID and user. A company code is an identifier, never proof of authorization.
- Resolve the schema and database role on the server. Use a role with access only to the selected tenant's objects. Keep registry operations separate. Never interpolate user-entered company codes into SQL. Restrict schema creation and the search path. Exercise concurrent tenants with reused connections and a bounded client pool.
- Within the tenant, enforce [per-user grants, company–department scope and named approvers](ACCESS.md). Admin visibility covers that workspace only. Cross-customer access requires a separately authenticated account in the other workspace.
- Apply the same boundary to raw queries, photos, cache keys, exports, background jobs, mobile drafts, notifications, history and support tools. Reject stale job or session generations after suspension, restoration or deletion.
- GeoPunch's old login lacks a company code. Pin existing installations to an explicit legacy workspace or a verified installation mapping. Never search all tenants for an employee number. If the mapping is ambiguous, require company selection through the upgraded client.
- Version the tenant schema once per release. Roll out additive changes to a test tenant, then a small batch, then the remaining customers. Lock upgrades per tenant, record attempts and resume failures individually. Keep the application compatible with the previous version until rollout completes.

## Record history

NEXUS uses per-entity history rows with actor and action metadata. Its `src/server/queues/transactionWithQueuedHistory.ts` collects history writes and submits them to the BullMQ history queue after the main transaction commits. The companion automation project processes those jobs in `src/workers/history/history.worker.ts`. The existing action names include `ADDED`, `UPDATE`, `DELETE` and `RESTORE`.

**AloHris design.** Save the change, its immutable audit event and the required outbox entries in a single PostgreSQL transaction. Failure to persist an audit event or required outbox entry rolls back the change. After commit, the [Phase 2 automation server](alohris-automation/README.md#request-and-job-flow) publishes pending work to BullMQ. The history worker builds detailed rows from the captured changes. A delayed worker can catch up without reading a newer version of the source record. [PostgreSQL transaction semantics](https://www.postgresql.org/docs/current/tutorial-transactions.html)

- Store event ID, source record ID, revision, action, actor ID or service identity, server time, request ID, organizational scope and an allowlisted before/after change set. Include a reason for decisions and corrections. Capture assignment changes as well as decisions.
- Never copy passwords, hashes, recovery codes, session tokens, device credentials or selfie files into history. Use protected evidence references where needed. Preserve historical actor references when accounts are disabled.
- Expose a per-record timeline and a filterable admin History page. Show who changed what, when and why. Apply a proposed `can_trace` grant plus record scope for non-admins. For transfers, restrict each historical snapshot to its authorized scope and redact fields from the other side of a transfer.
- Make audit rows append-only for normal users. A supported restore creates a new revision and another history entry. It must revalidate current permissions and constraints. Employee attendance history remains a separate feature.
- Test create, update, delete, restore, grant changes, bulk approvals, failed writes, retries, redaction and cross-tenant denial. A retried business action should have one committed effect and one corresponding history event per affected record.

## Company deletion

Distinguish **closing a registered tenant** from **archiving an internal operating company**. An internal company action must never trigger a workspace purge.

1. Verify an authorized owner, require fresh confirmation using the exact tenant identity and show the affected workspace. Offer an export. Confirm the retention, recovery and hold policy before enabling permanent deletion.
2. Mark the tenant `deletion_pending`. Block login and writes, revoke sessions and device access, stop schedules and reject pending uploads. Permit cancellation only until the agreed purge point.
3. A restricted worker locks the tenant, verifies its immutable schema and storage mapping, drains connections and checks for dependencies outside the schema. Stop for review on any mismatch. PostgreSQL warns that a cascading schema removal can affect dependent objects in other schemas. [PostgreSQL schema removal](https://www.postgresql.org/docs/current/sql-dropschema.html)
4. After the retention window and any holds clear, remove that tenant's private files, exports, queue payloads, caches, schema including history, and dedicated database grants or roles. Retry incomplete cleanup from its recorded step. Preserve only the minimal platform deletion record allowed by the chosen policy.
5. Verify A and C still work after B is removed. Confirm B's old code, links, sessions, delayed jobs and offline submissions cannot access or recreate it. Keep retired codes reserved by default. Document backup expiry, prevent deleted tenants from returning after a restore, and clear offline app data on the next authenticated lifecycle check.

**Completion evidence.** Record the deletion request ID, verified target, component cleanup results, completion time and pending backup expiry. Treat deletion from live systems and expiration from backups as separate milestones.
