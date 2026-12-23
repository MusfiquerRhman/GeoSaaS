# GeoPunch to AloHris migration assessment

[Project brief](README.md) · [All 28 Android screens](SCREEN-MAP.md) · [Access and approvals](ACCESS.md) · [NEXUS conventions](NEXUS.md)

**Build AloHris on the two GeoPunch applications.** Keep the working capture, account, storage and reporting foundations. Prioritize two changes before expanding the interface. Allow authorized non-admin staff to use the web dashboard, and make every new entry or exit part of an explicit shift. Both affect mobile, admin, reports and approvals.

## Sources and confidence

Reviewed the local GeoPunch working tree on 23 December 2026 with HEAD `8ee12c38`. It includes uncommitted changes to sessions, trusted devices, SQL, navigation and compatibility tests. The findings describe those files. Production versions and data were not inspected.

| Reference | Purpose |
| --- | --- |
| `E:\GeoPunch\geo_punch_next_app` | Existing Next.js admin, REST endpoints, PostgreSQL schema, reports and tests. Web paths below are relative to this folder. |
| `E:\GeoPunch\geo_punch` | Existing Expo React Native app and native face detector. Android paths below are relative to this folder. |
| `E:\GeoPunch\SQL` and `E:\GeoPunch\infra` | Schema scripts, deployment notes and map service. |
| [AloHris design](DESIGN.md) and [HRIS architecture](HRIS.md) | Target features, design and project decisions. The NEXUS reference supplies code organization. The separate Next.js starter in `geo_saas` has no role in this migration. |

## Keep and extend

| Reuse | Source evidence | What it provides |
| --- | --- | --- |
| Web and mobile foundations | Both `package.json` files, web `components/provider.tsx`, Android `app/_layout.tsx` | TypeScript, Next.js App Router, Tailwind, Expo Router, TanStack Query on both clients, React Hook Form and Zod on web. Continue using the existing PostgreSQL and Prisma integration unless a separate change is approved. |
| Organization and people | Web `prisma/schema.prisma`, `components/admin/UserForm.tsx`, `components/admin/OfficeForm.tsx` | Existing employee IDs, company, department, designation, office and multiple office locations. Active and Admin checkboxes already exist, along with edit validation and password hashing. |
| Authentication and device management | Web `app/api/_utils/auth.ts`, `app/api/_utils/trustedDevices.ts`, `app/api/admin/trusted-devices/route.ts`. Android `context/AuthContext.tsx`, `context/authSession.ts`, `utils/deviceIdentity.ts` | Web cookies, mobile bearer sessions, SecureStore, optional biometric unlock, protection against stale logout responses and versioned device review. Keep device trust separate from HR approvals. |
| Photo and location capture | Android `components/selfie-camera.tsx`, `app/(tabs)/index.tsx`, `hooks/use-punch-address.ts`. Web `app/api/geo_punch/record/_submitAttendance.ts` | Camera preview, retake, notes, foreground GPS, address fallback, coordinate and image checks, 5 MB limit, private storage and cleanup on failed writes. |
| Maps and distance | Web `app/api/_utils/haversine_algorithm.ts`, `app/api/maps/tiles/[z]/[x]/[y]/route.ts`. Android `components/location-map-html.ts` | Office pins, distance in metres and a map fallback. The code loads Leaflet assets and tiles through the backend. The Android README's unpkg and public tile description is stale. |
| History and reports | Android `app/(tabs)/history.tsx`, `components/history/monthly-calendar.tsx`, `utils/attendanceHistory.ts`. Web `app/api/geo_punch/history/route.ts`, `utils/dailyAttendanceReport.ts` | Stable cursor pagination, monthly history, selected-day detail, protected photos, map modal and Excel generation. Keep the original reports for historical reconciliation. |
| Admin dashboard | Web `components/dashboard/AdminDashboard.tsx`, `app/api/admin/dashboard/scope.ts`, `utils/adminDashboard.ts` | Date, company and office filters, seven-day trend, pending cards, employee drilldowns, refresh and filtered export. Reuse the interaction patterns with HRIS measures. |

## Change before relying on these features

### Web access and approvals

| Current behavior | Required change |
| --- | --- |
| The web login in `app/api/auth/login/route.ts`, `proxy.ts` and API admin guards restrict dashboard access to admins. The sidebar in `components/sidebar/NavTree.tsx` lists fixed links. | Allow an active user with appropriate web grants to enter the dashboard. Resolve View, Insert, Update and Delete per user and module. Derive navigation from grants. Retain Admin for all-data visibility and approval configuration. |
| An employee has one employment company and department. The department catalogue is global. Company and office filters narrow queries but do not grant access. | Keep employment fields. Model valid company–department relationships and separate user access pairs. Match both fields together. Apply the same scope to lists, counts, search choices, record IDs, exports, writes and photos. Keep employee self-service tied to the authenticated employee. |
| Web `app/api/geo_punch/uploads/[filename]/route.ts` serves the owner or an admin. Web photo access is also constrained by `app/api/_utils/session.ts`. | Give an assigned non-admin reviewer access only to the evidence needed for an authorized request. Enforce this on the file route as well as the inbox. Avoid giving all employees access to departmental selfies. |
| Web `app/api/admin/checkin/approve/route.ts` permits pending → approved. The reject handler allows pending or approved → rejected. `components/punchCard.tsx` offers Approve on a rejected punch, which the current handler refuses. | Define one transition rule shared by the UI and server. Add a named-person assignment editor and an inbox for zone, correction and leave requests. Store requester, approver, action, reason, time and revision. Reuse the conditional version check from trusted devices to handle competing decisions. |
| The current device-aware login trusts the first installation and queues later ones. Compatibility login also supports older apps. | Preserve installed clients during rollout. Decide whether the first-device policy should continue for new HRIS accounts. A trusted device, reporting title or generic Update grant alone gives no HR decision authority. |

### Timekeeping and mobile

| Current behavior | Required change |
| --- | --- |
| `attendance_record` is a standalone photo and location with submission time and a review status. Posting returns a success flag. | Add explicit entry, exit and break events tied to a shift assignment and work session. Record capture time, receipt time, accuracy, mode and evidence. Return a durable receipt and the current shift state. Track upload, approval and payroll outcomes separately. |
| The app fetches GPS on Home and refreshes it again at submission. The server records the nearest company office and permits a punch outside it or with no configured office location. | Bind capture and review to one position and timestamp. Centralize distance logic shared by `get_distance` and submission. Evaluate the assigned zone and radius with accuracy, site, shift and work mode. Route exceptions to an eligible reviewer. Decide the missing-zone policy explicitly. |
| Android `modules/selfie-face-detection/` checks a captured image for face presence. The camera allows flipping and accepts a photo after a warning. | Keep retake and framing. Use front-camera mode for attendance. Treat presence as a quality hint. Identity matching and liveness require separate capabilities, enrollment and failure handling. Avoid simulated confidence scores. |
| A local submission lock prevents double taps. A network failure leaves an in-memory form. Saved sessions are checked online at startup. | Add a protected, account-specific persistent queue for the event and its media. Assign a client event ID before upload and enforce uniqueness at the server. Retry in shift order and return the original receipt on replay. Define offline startup, expiry and sign-out behavior before promising offline attendance. |
| The web dashboard uses today's active roster for historical reports. The nearest office is a punch attribute. Excel uses the first and last punch per Dhaka day, including a single punch in both positions. | Keep legacy totals labeled. Use effective-dated assignments, schedules, holidays and approved leave for HRIS totals. Support overnight shifts. Calculate elapsed, breaks, net work and payable time independently. A missing punch alone cannot establish absence. |

### Code and design

- **Web.** Move reusable `components/UI/` primitives into NEXUS atoms and molecules. Promote shared tables, form shells and navigation to organisms and templates. Move `app/(authed)/` features into `src/app/(authed)/` module by module, preserving routes. Extract list columns, validation, field definitions and hooks. Use the [Users and Teams reference](NEXUS.md) for repeatable access rows.
- **APIs and state.** Both projects already use TanStack Query. Introduce tRPC for typed admin operations and Zustand for UI state such as selected filters. Keep versioned REST for mobile, uploads and integrations. Share authorization, validation and attendance services behind both transports. Keep the offline queue independent of UI state.
- **Android.** Retain Expo Router, native integrations and session handling. Replace Attendance, History and Profile navigation with Home, Records, Selfie, HR Hub and Profile. Apply AloHris components and [tokens](design/design-tokens.json). [13 frames can adapt existing functionality and 15 need new workflows](SCREEN-MAP.md).
- **New HRIS work.** Add workspace login and recovery, scheduling, breaks, zone exceptions, offline sync, field visits, corrections, day receipts, analytics, tasks, leave, assigned approvals, notifications and digital ID. Payroll calculation and external synchronization still require business rules and integration decisions.

## Discard or retire

| Candidate | When to retire |
| --- | --- |
| Expo example modal in `app/modal.tsx`, its stack registration, sample assets and reset script | Remove from the new app after checking imports. Keep reusable camera and history dialogs. |
| GeoPunch banners, parallax shell, fixed three tabs, old theme and static web menu | Replace as each AloHris flow becomes usable. Decide app identity and signing continuity separately from visual branding. |
| Repeated list-fetch effects and duplicate nearest-office calculations | Retire once shared queries and one tested location calculation cover their callers. |
| Admin-only dashboard gates, implicit approvers, standalone numeric review status as the new workflow model | Replace after server and client permission tests pass. Preserve old status values for existing clients and historical exports. |
| Legacy plaintext-password fallback and old upload path | Remove only after confirming every account has migrated or reset and every referenced photo resolves from private storage. |
| Build outputs, APKs, caches, QA screenshots, archive ZIPs and generated Prisma client as hand-edited source | Exclude from the new source baseline. Keep release artifacts separately where needed. Regenerate the client from the schema. |

**Preserve** employee identifiers, organizational links, passwords already stored as hashes, device records, original punches, timestamps, notes, review statuses, photo references and test fixtures. None of these recommendations deletes or migrates live data.

## Rollout order

Follow the [SaaS development plan](DEVELOPMENT-PLAN.md) for sequencing. Each registered customer's data and admin visibility stay within that customer's workspace. Older clients without a company code need an explicit [legacy workspace mapping](TENANCY.md#access-and-upgrades).

1. **Establish a reproducible baseline.** Account for local changes before branching. Compare the actual database with `prisma/schema.prisma`, `SQL/CREATE TABLES.sql`, `SQL/ADD ATTENDANCE NOTES.sql` and `SQL/ADD TRUSTED DEVICES.sql`. The SQL includes attendance indexes absent from the Prisma model. Check indexes, nulls, duplicate identities and timezone assumptions on a restored copy. The timestamp column lacks a timezone while the reporting code assumes UTC storage and Dhaka days.
2. **Reconcile evidence.** Inventory both `public/uploads` and `data/attendance-uploads`. The checked-in app Compose file mounts the private directory. Verify how older photos are persisted in the actual deployment. Restore a sample of both paths through authenticated requests and reconcile counts before any storage change.
3. **Add scope and workflow tables alongside the originals.** Preserve stable employee IDs when introducing user accounts. Use explicit user-to-module grants, company–department pairs and named approvers. Introduce shifts, break intervals, events, receipts and request history. Keep ambiguous legacy punches identifiable as legacy evidence. Never manufacture a checkout from a single punch.
4. **Keep existing mobile contracts live.** Preserve `POST /api/auth/geo_punch/login` and the existing `/api/geo_punch/` routes for session, users, get_offices, get_distance, record, record/with-notes, history and uploads. Preserve the latest-20 response, numeric statuses, optional address and notes behavior. Route older punches to the legacy record stream until a reconciliation policy is approved. Keep new shift submissions explicit and avoid double counting across both streams.
5. **Pilot one complete flow.** Configure an employee, scoped reviewer, site and shift. Test entry, offline retry, break, exit, outside-zone review on either client, notification and report reconciliation. Check wrong-scope access, reviewer removal, duplicate submissions and overnight work. Run old and new reports side by side. Roll back by switching the pilot UI and routing while retaining new records for reconciliation.
6. **Expand after the pilot.** Add corrections and leave through the shared request workflow, then visits, tasks, insights and remaining self-service features. Retire compatibility endpoints only after confirming older clients are no longer in use.

## Verification baseline

| Local check | Result |
| --- | --- |
| GeoPunch web `npm run test:admin` | 77 passed, 0 failed. Includes mobile compatibility, sessions, forms, employee history, maps, dashboard and Excel tests. |
| TypeScript `tsc --noEmit --incremental false` | Passed in both applications. |
| ESLint on Android application sources | Passed. |
| ESLint on web app, components, utilities, hooks and proxy, excluding generated files | 7 errors and 8 warnings. Six errors concern state updates in effects on Users, four library lists and Accordion. One concerns an explicit `any` in the auth wrapper. Warnings cover hook dependencies, one unused import and two image elements. |

These are local source and fixture checks. There was no live database inspection, physical Android camera test, production build or deployment. The legacy tests establish today's behavior. Tests asserting admin-only web access need separate cases for deliberately authorized non-admin users as the new model is introduced.
