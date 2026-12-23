# AloHris development plan

[Project brief](README.md) · [Company provisioning and history](TENANCY.md) · [Access rules](ACCESS.md) · [GeoPunch migration](GEOPUNCH.md) · [Android screen map](SCREEN-MAP.md)

**Goal.** A company registers, receives its own code and signs in to a ready-to-configure HRIS. Its admin manages people, access, shifts and approvals. Employees use the Android app to record work and request changes. The web and mobile apps use the same records and history.

**Starting point.** Evolve the existing GeoPunch Next.js and Expo React Native projects. Follow [NEXUS code organization](NEXUS.md) and the [AloHris Android designs](gallery.html). Preserve existing employee IDs, punch history, evidence and installed Android clients during migration.

**Proposed database decision.** Give each registered customer a PostgreSQL schema with its own tables, such as `t_01.users` and `t_01.users_history`. Keep a small shared registry for company codes and lifecycle operations. A company code identifies the customer at sign-in. An administrator's access ends at that customer's boundary. [Compare this with prefixed tables and see the A/B/C example](TENANCY.md#storage-decision).

## Delivery order

| Phase | Deliverable | Completion milestone |
| --- | --- | --- |
| 1 | PostgreSQL and data migration design | A, B and C have separate, upgradeable data and history |
| 2 | Folder structure, shared packages and automation server | Web and REST writes survive a queue outage. History, test notifications and a scheduled report run independently. |
| 3 | Company registration and provisioning | A new customer can reach a working admin account without manual SQL |
| 4 | Admin organization, access and history | The admin sets up staff and controls who can see, edit and review records |
| 5 | Admin attendance and HR operations | A shift, an exception and a leave request can be processed end to end |
| 6 | React Native sign-in, attendance and records | Employees can complete a shift, including interrupted uploads |
| 7 | React Native HR Hub and remaining screens | All 28 designs have acceptance coverage |
| 8 | Migration, pilot and SaaS launch | Existing and new customers pass isolation, recovery and cutover checks |
| 9 | Broader HRIS releases | Prioritized HR modules extend the same access and history model |

Work proceeds in dependency order. The checkboxes are implementation tasks. Dates depend on team capacity, legacy data volume and the chosen integrations.

## Phase 1 · Database and migration foundations

- [ ] Inventory the GeoPunch working tree and reconcile the Prisma model, actual database, SQL patches and both photo locations on a restored copy. Record baseline counts, timestamps, status totals and missing references.
- [ ] Define the shared registry and a versioned customer schema using the [database blueprint](TENANCY.md#database-blueprint). Start with organization, accounts, grants, history and lifecycle records. Design stable references for shifts, attendance, requests and evidence before building screens.
- [ ] Prove that the existing Prisma PostgreSQL adapter can address separate A/B/C schemas with one customer model, restricted database roles and bounded connections. Test generated queries, raw SQL, jobs and migrations under concurrent requests. Compare operational cost before fixing the layout.
- [ ] Implement the first repeatable provisioning, migration and recovery scripts. Exercise an interrupted upgrade on B while A and C continue working.
- [ ] Define [NEXUS-style history](TENANCY.md#record-history), durable outbox records and unique event IDs for Phase 2. Save the audit event and pending work with the first audited write. Keep the action log separate from employee attendance history. Build a repeatable dry run for legacy import.

**Exit test.** Provision three fixture tenants from the scripts with the same employee number. Change one employee in A. Only A's record and history change. Prove that a failed write leaves neither a partial record nor orphan history. Restore B independently and compare its counts and evidence links.

## Phase 2 · Folder structure, shared services and automation server

**Deliver three applications.** Adapt the GeoPunch web and Expo projects by feature. Build the automation server as an independent Node.js service. The [complete folder structure](docs/FOLDER-STRUCTURE.md) maps each existing project to its destination and defines shared package ownership.

```text
AloHris/
├── alohris-web/                 Next.js admin, tRPC and REST
│   └── src/                     app, components, server, trpc, hooks and store
├── alohris-mobile/              Expo Router and React Native
│   ├── app/                     auth, tabs and screen entry points
│   └── services/                REST, capture and local sync
├── alohris-automation/          TypeScript and Node.js
│   └── src/
│       ├── server/              connections, health and shutdown
│       ├── dispatcher/          PostgreSQL outbox delivery to BullMQ
│       ├── schedulers/          time-based jobs
│       └── workers/             history, notifications, reports, tenants,
│                                attendance, leave and payroll
├── packages/
│   ├── database/                Prisma models, migrations and tenant access
│   ├── job-contracts/           job schemas and result types
│   └── shared-types/            client-safe API types
├── infra/                       Docker and monitoring
├── design/                      existing AloHris design reference
└── docs/                        implementation references
```

### Web, mobile and shared packages

- [ ] Establish TypeScript aliases, lint, tests and CI. Address the [existing web lint failures](GEOPUNCH.md#verification-baseline). Retain Expo Router and the native camera module. Use React Native controls for Android and Tailwind for the web.
- [ ] Set up the NEXUS list, `new`, `edit/[id]` and `config/` convention. Share form schemas, table columns and field definitions. Use React Hook Form and Zod for web forms.
- [ ] Use shared tenant-aware database operations behind tRPC and REST. Resolve identity and permissions on the server. Keep API types, job contracts and database clients in their respective packages.
- [ ] Use TanStack Query for remote data and Zustand for UI state. Partition caches by tenant and user. Keep durable attendance drafts in a separate local store.

### Automation server

- [ ] Configure Redis, BullMQ, PostgreSQL and separate Docker services for web and automation. Add independent start, stop, health and test commands. Keep the worker independently deployable.
- [ ] Implement the [transactional outbox and dispatcher](alohris-automation/README.md#request-and-job-flow). Commit the business change, audit event and pending jobs together. Respond after PostgreSQL commits. Run background work outside the request.
- [ ] Deliver the history worker, a test notification and a scheduled sample report. Pass tenant-aware, versioned references through the queue. Record job progress and expose status through the web API.
- [ ] Add bounded retries, duplicate protection, failed-job inspection, safe replay, graceful shutdown and monitoring. Limit concurrent database use by job type and tenant.
- [ ] Measure baseline and loaded API response times, queue wait and job completion time. Run a large export while another tenant saves a record. Verify the save completes independently.

**Exit test.** Exercise the same profile update through tRPC and REST. Stop Redis, commit an update and confirm its audit event is durable. Restore Redis, restart the worker and replay the event. Verify a single detailed history entry for the change. Run the sample report twice for the same tenant and period and confirm one output. Validate tenant isolation, cache clearing on account switch and the existing GeoPunch compatibility suite.

## Phase 3 · Registration and company lifecycle

- [ ] Build public registration, verification, provisioning status, retry and sign-in pages. Collect company name, initial admin details and time zone. Reserve a globally unique company code and deliver it after verification.
- [ ] Implement the [registration workflow](TENANCY.md#registration-and-provisioning) through the automation server's restricted tenant worker. Create the schema, grants, tables, initial company, admin, settings, module catalogue, history and private storage. Report progress through the API and send the welcome message through the notification worker.
- [ ] Require company code plus user credentials for new web and mobile sign-in. Bind sessions, password recovery, device approval and invitations to that company. Preserve older GeoPunch logins only through the explicit legacy mapping.
- [ ] Provide platform operations for retry, suspension, reactivation, export and [company deletion](TENANCY.md#company-deletion). Stop schedules and invalidate outdated jobs before cleanup. Restrict lifecycle worker privileges independently of tenant admins and ordinary workers.

**Exit test.** Submit the same registration twice and interrupt provisioning after schema creation. Retrying produces one ready company and one initial admin. Suspend and purge a disposable B with a pending job. A and C remain usable and B cannot be recreated by a late job.

## Phase 4 · Admin panel, permissions and history

- [ ] Deliver the signed-in web shell, company identity, module-driven navigation and setup checklist. Adapt GeoPunch forms for companies, departments, designations, offices and multiple locations.
- [ ] Build employee and user management. Keep Active and Admin separate. Admins see all data inside their registered workspace. Non-admins receive direct View, Insert, Update and Delete grants plus exact company–department selections.
- [ ] Add **Approval Assignments** for named personnel by request type. Separate the configuration page from the review inbox. Define who can decide, delegate and handle unassigned requests.
- [ ] Build **History** from the worker's searchable entries. Show actor, action, date and field changes with the correct scope and history permission. Include Admin, grants, departments, device trust and approver assignments. Indicate pending processing when the latest audit revision has not reached the timeline.

**Exit test.** Two users in the same department have different module access. A reviewer with Sales access cannot read an HR photo, export or history entry. Changing a permission takes effect on the next request. A tenant admin cannot see another registered customer.

## Phase 5 · Admin attendance and HR operations

- [ ] Configure sites, zones, shifts, employee assignments, calendars, holidays, breaks, grace periods and time rules. Define overnight shifts, rounding, paid breaks and missing-punch treatment.
- [ ] Implement explicit check-in and check-out events, break intervals, receipts, device evidence, offline replay and separate sync, approval and payroll status. Keep original punches when corrections are approved.
- [ ] Deliver the approval inbox for outside-zone requests, corrections and leave. Add leave balances and ledger entries, team tasks, field visits, HR notices and notification delivery. Define the effect of each decision once.
- [ ] Adapt dashboard counts, drilldowns and maps. Use the report worker for scheduled and large Excel, CSV and PDF exports. Let users track jobs, receive completion notices and download private files after a fresh permission check.
- [ ] Add scheduled attendance summaries, reminders, leave accruals and reconciliation. Use the same calculation for elapsed time, net work and overtime across clients and workers. Commit the immediate leave balance effect with each approval.

**Exit test.** Use API fixtures before the Android UI is ready. Run an overnight shift with two breaks, a repeated upload, an exception and two simultaneous approval attempts. The result has one valid decision and consistent time totals, receipts, reports and history. An approved leave request adjusts the balance once.

## Phase 6 · React Native core attendance

- [ ] **01–05** implement launch, onboarding, company-code login, recovery and permissions. Retain SecureStore, biometric unlock, trusted-device review and session expiry handling. Connect SSO when configured.
- [ ] **06–14** replace the GeoPunch home with ready, active and break states. Reuse the camera and retake controls for explicit entry and exit. Capture GPS accuracy, time, work mode and notes. Show actual sync and verification results.
- [ ] **15–16** add zone exception requests and a protected offline queue. Persist evidence before submission, retry in order, isolate accounts and show conflicts. Confirm the offline start and sign-out policy.
- [ ] **19–21 and 27–28** adapt calendar, report, receipt, profile, digital ID, settings and sign-out guard. Introduce Home, Records, Selfie, HR Hub and Profile navigation.

**Exit test.** On a physical Android device, test permission denial, device revocation, camera retake, network loss during entry, restart, replay, checkout and account switching. Verify the correct tenant receives exactly one copy of each event and the web report agrees.

## Phase 7 · React Native HR Hub and analytics

- [ ] **17–18** add field visits, proof, distance policy and corrections linked to original punches.
- [ ] **22–24** add personal insights, tasks, handover and leave requests with current balances.
- [ ] **25–26** connect assigned approvals, bulk decision results, worker-delivered notifications and announcements. Refresh both clients after a committed decision, even when delivery is delayed.
- [ ] Review all [28 screens](SCREEN-MAP.md) against the [saved gallery](gallery.html). Cover loading, no access, empty, offline, error, accessibility and large-text states.

**Exit test.** An employee submits leave from Android. The assigned reviewer sees it on web and Android, decides once, and the employee receives the correct notice and balance. A different customer with the same employee ID sees nothing.

## Phase 8 · Migration, pilot and SaaS launch

- [ ] Map each legacy organization to an approved tenant. Rehearse the import on a copy. Compare employees, active accounts, devices, raw punches, statuses, timestamps, files and report totals. Investigate every mismatch. Preserve unpaired punches as historical evidence.
- [ ] Pilot an existing GeoPunch customer and a new registration. Test independent upgrades, backups, single-customer restore, expiring exports, deletion, queued work and rollback. Measure connection use and migration duration at the expected tenant count.
- [ ] Release the compatible backend before Android. Use a per-tenant rollout switch and reconcile writes during rollback. Retire old endpoints only after checking installed-client use.
- [ ] Rehearse independent web and worker upgrades. Test paused queues, failed-job replay, missed schedules and Redis recovery. Compare API latency under report load with Phase 2 measurements. Adjust worker concurrency before scaling hosts.
- [ ] Prepare deployment, monitoring, support and retention procedures. Decide trial, subscription, billing and entitlement rules before commercial launch.

**Exit test.** Both pilot companies complete registration or import, daily attendance, approval and reporting without manual data repair. Rehearse recovery from a failed release. Record the release decision and outstanding exceptions.

## Phase 9 · Broader HRIS releases

The following are candidate releases to prioritize with pilot customers. Each inherits company isolation, per-user permissions, history, export controls, migrations and deletion coverage.

- [ ] **Employee lifecycle.** Extend the directory with employment documents, transfers, promotions, contract changes and offboarding. Preserve historical assignments when people move.
- [ ] **Compensation and payroll.** Choose an integration or an internal calculation engine. Model pay periods, attendance and leave inputs, adjustments, review, payslips and reversals. Add a payroll worker for authorized runs and payslips. Reconcile sample runs and prove retry safety before enabling live processing.
- [ ] **Recruitment and onboarding.** Track vacancies, applications, offers and onboarding checklists. Convert accepted candidates into employees without duplicating identities.
- [ ] **Performance and benefits.** Scope review cycles, goals, eligibility, enrollment and employee self-service with pilot feedback.

**Exit test.** For each approved release, exercise a complete workflow in two tenants, verify the history and access boundaries, reconcile reports and rehearse rollback. For payroll, include an approved correction after period close.

## Decisions to settle at the point of implementation

| Before | Decision |
| --- | --- |
| Finalizing Phase 1 | Confirm expected customer count, isolation requirements, one or multiple internal companies per customer, retention and restore targets. Use the A/B/C prototype to validate the schema choice. |
| Enabling registration | Confirm who can register or close a company, code format, owner verification, code reuse and account recovery. |
| Enabling approvals | Confirm self-approval, administrator override, delegation, multiple reviewers and pending-request reassignment. |
| Enabling mobile verification | Choose liveness and identity providers, permitted location collection, offline sign-in behavior and evidence retention. GeoPunch's face detector provides a presence hint. |
| Launching payroll or paid plans | Confirm payroll responsibility, provider integrations, pricing and subscription terms. |
