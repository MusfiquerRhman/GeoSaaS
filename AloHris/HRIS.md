# HRIS scope and architecture

[Project brief](README.md) · [Android analysis](DESIGN.md) · [Screen gallery](gallery.html)

## Confirmed by the project owner

AloHris will be a full HRIS with a React Native Android app and a Next.js admin dashboard. Build on the [existing GeoPunch applications](GEOPUNCH.md) using the [AloHris features and screens](SCREEN-MAP.md). The target stack is TypeScript, PostgreSQL, Zustand, TanStack Query, tRPC, REST APIs and Tailwind CSS.

AloHris is a multi-tenant SaaS. Each registered company receives its own code and automatically provisioned workspace. See the [development plan](DEVELOPMENT-PLAN.md) and [company lifecycle and history](TENANCY.md) for the proposed database design and delivery sequence.

Phase 2 includes a separate [automation server](alohris-automation/README.md). Its [project folder](docs/FOLDER-STRUCTURE.md) sits alongside the Next.js and React Native applications. The main API owns authoritative writes and approval decisions. Workers handle detailed history, scheduled work and report generation.

Follow the [NEXUS project structure and Atomic Design](NEXUS.md) and provide NEXUS-style record history. Assign module permissions per user. Admins see all data within their own workspace. Other users see only data related to their internal company and department selections. A dedicated admin module assigns approval types to named personnel. [Access and approvals](ACCESS.md) records these requirements and separates them from proposed implementation details.

The Figma file covers employee self-service and mobile approvals. It has no web admin frames. The dashboard layout, API split and workflow below are proposals.

## Proposed admin dashboard

Start with a date and site selector, counts of scheduled staff, checked-in employees, open shifts and unresolved requests, and a list of items needing attention. Let an administrator drill into the employees behind each count. Distinguish missing uploads from absences. Show the last successful refresh so a delayed device does not look like a confirmed absence.

| Android evidence | Proposed web capability | Data shared across the two clients |
| --- | --- | --- |
| Company login, profile and badge · 03–05, 27–28 | Manage employees, companies, departments, reporting lines, user permissions and device policies | Employee, employment, user, Admin flag, module grants, data scopes, session |
| Home and breaks · 06–08 | Assign shifts, break rules, holidays and office zones. Review open shifts | Site, time zone, geofence, shift assignment, work session, break |
| Selfie attendance and receipt · 09–14, 21 | Review punches and exceptions, inspect permitted evidence and see sync history | Entry or exit event, capture time, location accuracy, proof reference, receipt |
| Outside zone, field visits and corrections · 15–18 | Review requests and visit evidence, reconcile failed uploads and record corrections | Visit, exception, correction, original punch, attachment, decision |
| Records, reports and insights · 19–22 | Filter by company, department, site, date and status within the user's scope. Export authorized records and reconcile payroll inputs | Daily totals, attendance status, adjusted time, export history |
| Tasks · 23 | Assign work, track due times and read shift handovers | Task, assignee, priority, completion, daily update |
| Leave and approvals · 15, 18, 24–25 | Manage leave types and balances. Configure approval assignments separately from the web and Android review inbox | Leave ledger, request, handover, approver assignment, decision history |
| Notices · 26 | Publish announcements and inspect delivery | Audience, notification, read state |

Use the same status vocabulary, brand colors and typography roles for both clients. Web layouts need independent designs for navigation, data tables, filters, bulk selection and employee detail views. Screen 25 illustrates the inbox for assigned reviewers.

## Proposed technical responsibilities

| Layer | Responsibility |
| --- | --- |
| Next.js and Tailwind CSS | Admin pages, forms, accessible tables and reports. Next.js can also host the first API handlers. |
| React Native and TypeScript | Extend GeoPunch's Expo Router app with shift-aware capture, permissions, a durable retry queue, employee workflows and assigned reviewer actions. Choose the mobile styling library separately. |
| tRPC and REST | Use tRPC for the TypeScript admin client and versioned REST for installed mobile clients, file transfers and integrations. Both adapters call the same application services for validation, permissions and transitions. |
| TanStack Query | Fetch and cache remote data. Scope query keys by workspace and user. Refresh affected views after writes, access changes or approval decisions. |
| Zustand | Keep temporary UI choices, filters and form progress. Durable offline submissions need their own storage and recovery strategy. |
| PostgreSQL | Store HR records, assignments, punches, adjustments, leave balances, decisions and audit history. Link evidence by reference. Choose media storage, retention and access rules before accepting real uploads. |
| Node.js, BullMQ and Redis | Relay committed outbox events to tenant-aware workers. Track progress, handle retries and deliver results through the API. |

## First end-to-end workflow to validate

1. An administrator creates an employee, assigns a company, department, site and shift, and sets the zone policy. The admin grants a reviewer the appropriate module access and data scope, then assigns that reviewer to outside-zone requests.
2. The employee signs in, checks permissions and submits a selfie punch. Keep the capture timestamp, site time zone, server receipt time and location accuracy distinct. Give each submission a stable client ID so retrying a timed-out upload can return the same receipt.
3. Track shift state, upload status, approval decision and payroll state independently. An out-of-zone event can be uploaded and still await approval. A device waiting to upload cannot claim a confirmed server receipt.
4. The employee starts and ends a break, then checks out. Both clients read elapsed time, break time and net work from one calculation. A correction preserves the original event and records who changed the result and why.
5. The assigned reviewer decides the exception on either client. The other client refreshes the same request, the employee receives the result, and the report reflects the decision once. Verify retries, simultaneous reviews and overnight shifts.

## Decisions the screens leave open

- **Organization and access.** Confirm the number of internal companies per workspace, self-service access, and who may share a selfie, GPS coordinates or a receipt. See [open policy choices](ACCESS.md#policy-choices-still-open).
- **Attendance policy.** Define shift boundaries, grace time, paid breaks, overtime, work-from-home and field rules, offline eligibility and correction quotas. Times, distances, names, currency and thresholds in the examples are sample data.
- **Identity and location.** Decide on SSO, biometrics, selfie verification, alternatives when verification fails, and any separately disclosed field tracking. [Design issues](DESIGN.md#resolve-before-implementation) include conflicting GPS descriptions.
- **Integrations and storage.** Determine whether HR and payroll are internal or external, what counts as accepted, and how a rejected submission is resolved. GeoPunch already uses Prisma with PostgreSQL and private photo storage. Reusing them is the migration recommendation. The mockup mentions encrypted SQLite for Android. Local queue storage and new authentication providers remain open.
- **Full HRIS beyond these screens.** Define the employee lifecycle, recruitment and onboarding, documentation, compensation, payroll processing, benefits, performance and offboarding scope separately. Payroll status labels alone do not define a payroll engine.
