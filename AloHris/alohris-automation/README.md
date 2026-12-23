# AloHris automation server

[Development plan](../DEVELOPMENT-PLAN.md) · [Folder structure](../docs/FOLDER-STRUCTURE.md) · [Tenant lifecycle and history](../TENANCY.md)

The [Dockerfile](Dockerfile) builds the independent worker image. During migration, the [Docker guide](../docs/DOCKER.md) explains how to exercise its queue and database connections with an isolated probe. Business queues and the outbox dispatcher remain Phase 2 work.

**Phase 2 deliverable.** Build an independently deployable TypeScript and Node.js process using BullMQ, Redis and the shared Prisma/PostgreSQL package. Start with a separate Docker container on the same host as the web service. Allow the worker to move to another host or scale by queue if measurements justify it.

## Request and job flow

1. The web API validates the tenant, user, action and target record. A single PostgreSQL transaction writes the business change, an immutable audit event and the outbox entries needed for follow-up work. The audit event holds only approved fields and enough information to reconstruct that revision.
2. The API acknowledges the committed change. An export request returns a job reference and a pending status. The UI can continue without waiting for the file.
3. The dispatcher reads committed outbox entries in bounded batches. It publishes a tenant ID, tenant generation, event ID, job type, payload version and correlation ID to BullMQ. The queue carries references. Keep photos, HR snapshots, credentials and report contents in protected storage.
4. A worker verifies the tenant state and generation, resolves its database access and loads the referenced event. It uses a unique processing key per tenant, event and job type. A replay observes the same completed result. For external delivery, use provider idempotency where available and reconcile uncertain outcomes before resending.
5. Persist completion and output references in PostgreSQL. Retry transient failures with backoff. Retain exhausted work for authorized inspection and replay. Reconcile stalled or missing jobs against durable records after outages. Track each recipient separately for notifications.

## Worker rollout

| Folder under `src/` | First phase | Work |
| --- | --- | --- |
| `server/`, `dispatcher/` | 2 | Startup, database connections, Redis, job publishing, health, shutdown and reconciliation |
| `workers/history/` | 2 | Build searchable per-entity history from immutable events. Order by record revision and prevent duplicate entries. |
| `workers/notifications/` | 2 | Prove delivery with a test notification. Add registration and HR notices in later phases. |
| `workers/reports/`, `schedulers/` | 2 | Exercise a scheduled test export. Add tenant schedules, Excel, CSV and PDF downloads in Phase 5. |
| `workers/tenants/` | 3 | Provisioning, upgrades, suspension and cleanup. Run with isolated credentials for lifecycle operations. |
| `workers/attendance/`, `workers/leave/` | 5 | Attendance summaries, reminders, leave accruals and reconciliation. Approval decisions and their immediate balance effects commit together in the API. |
| `workers/payroll/` | 9 | Approved pay runs, reconciliation and payslip generation, subject to payroll scope and release checks |

## Operating rules

- Schedule recurring jobs by tenant time zone and period. Use a unique run key so restarts or multiple schedulers cannot duplicate a period. Define catch-up behavior for missed runs.
- Recheck current access before generating and downloading reports. Store output privately with an expiry. If the original scope has shrunk, deny access to the old file and require regeneration.
- Use per-tenant limits and separate worker concurrency for exports and time-sensitive jobs. Give ordinary workers only the permissions they need. The lifecycle worker validates each requested state transition separately.
- Monitor oldest pending outbox age, queue wait time, retries, terminal failures, report duration and worker health. Compare API response times with idle workers and under export load before claiming a performance improvement.
- Test a Redis outage after a successful write, a worker restart after a side effect, a revoked report grant and a tenant closed with pending jobs. Verify one business result, recoverable history, no duplicate files and no cross-tenant access.
