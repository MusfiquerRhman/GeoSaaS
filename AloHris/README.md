# AloHris

AloHris is a multi-tenant SaaS HRIS with an Android app for employees and assigned reviewers and a web dashboard for admins and other authorized users. A company registers online, receives a unique company code and gets its own workspace automatically.

**[Start with the phased development plan](DEVELOPMENT-PLAN.md)** · [Company registration, isolation and history](TENANCY.md)

**[Project folder structure](docs/FOLDER-STRUCTURE.md)** · [Phase 2 automation server](alohris-automation/README.md)

**[Run the Phase 2 web app and automation server](docs/PHASE-2.md)** · [Local sign-in](http://127.0.0.1:3200/login). Use `ALO-A`, `ALO-B` or `ALO-C`, username `owner` and the corresponding entry in the local `.env.owners`. The admin workspace currently covers employee profiles, revision history and background jobs.

**[Phase 1 PostgreSQL and Prisma setup](packages/database/README.md)** · [A/B/C isolation and restore results](docs/PHASE-1-DATABASE.md). The development database runs on `127.0.0.1:5434`. The separate GeoPunch stack uses port 5433.

**[GeoPunch migration, photo verification and scale report](docs/PHASE-1-REHEARSAL.md)** · The masked rehearsal reconciled 994 punches. Production migration still requires the corresponding photo volumes.

**[Docker setup and commands](docs/DOCKER.md)** · Run Next.js, automation, PostgreSQL and Redis together. The legacy GeoPunch web, Expo and probe use their own Compose project.

**[Browse all 28 Android screens offline](gallery.html)** · [Open the source in Figma](https://www.figma.com/design/4Wn5qeMkc1NwP24KOIeBvj/AloHris-Attendance-%E2%80%94-Android-UI--28-Screens-?node-id=0-1) · [View the style guide](design/style-guide.png)

## Project reference

| When you need to… | Start here |
| --- | --- |
| Decide what to keep, change, build or retire from the two existing apps | [GeoPunch migration assessment](GEOPUNCH.md) · [Android screen comparison](SCREEN-MAP.md) |
| Structure a module or choose the right Atomic Design layer | [NEXUS code and folder conventions](NEXUS.md) |
| Create users, scope records, set permissions or assign approvers | [User access and approval rules](ACCESS.md) |
| Find a screen, inspect its state or open the matching Figma frame | [Offline gallery](gallery.html) or [screen manifest](design/screens.json) |
| Build a flow, reuse visual patterns or check inconsistencies | [Android design analysis](DESIGN.md) |
| Map mobile behavior to admin responsibilities, APIs and data | [HRIS architecture and decisions](HRIS.md) |
| Implement colors, type, controls and spacing | [Measured design tokens](design/design-tokens.json) and [original style guide](design/style-guide.png) |
| Use the brand artwork | [Full logo](design/alohris-logo.png) · [Small logo](design/alohris-logo-512.png) · [Emblem SVG](design/alohris-emblem.svg) · [Emblem PNG](design/alohris-emblem.png) |

## Confirmed direction

Build on the existing **GeoPunch** Next.js and Expo React Native applications. **AloHris** defines the target features and design. **NEXUS** defines the code organization and Atomic Design conventions.

Phase 2 includes a separately deployable automation server. The main API commits business changes and audit events in PostgreSQL. Background workers build detailed history, deliver notifications and generate reports. Later phases add tenant operations, attendance summaries, leave accruals and payroll jobs.

Follow the **NEXUS code and folder structure** and **Atomic Design**. Implement NEXUS-style record history. Assign module permissions to each user individually. The user creation form has an **Admin** checkbox. Admins see all data within their registered workspace. Other users see data for their selected internal companies and departments. A separate admin module assigns named personnel to each approval type.

| Area | Technology |
| --- | --- |
| Language | TypeScript |
| Android | React Native |
| Web admin | Next.js and Tailwind CSS |
| Persistent data | PostgreSQL |
| Client state and server data | Zustand and TanStack Query |
| APIs | tRPC and REST |
| Automation | TypeScript, Node.js, Redis, BullMQ and Docker |

The target stack comes from the project brief. [HRIS.md](HRIS.md) labels proposed responsibilities and open choices. The AloHris database prototype is in `packages/database`. The working GeoPunch applications remain at `E:\GeoPunch\geo_punch_next_app` and `E:\GeoPunch\geo_punch`.

## Source and upkeep

Snapshot taken **23 December 2026** from Figma file `4Wn5qeMkc1NwP24KOIeBvj`, page `0:1`, style guide [`1:3887`](https://www.figma.com/design/4Wn5qeMkc1NwP24KOIeBvj/AloHris-Attendance-%E2%80%94-Android-UI--28-Screens-?node-id=1-3887). The 28 PNGs include the original phone mockups, headings and captions. Open `gallery.html` directly in a browser. Only links to Figma require a connection.

Use the numbered screens as stable shorthand in issues and reviews, for example **09–11** for check-in. The manifest includes both the annotated frame ID and the inner phone ID. When the design changes, compare the live nodes, refresh affected exports and gallery entries, and update the measurements and date. Keep the original design editable in Figma. This snapshot does not update automatically.
