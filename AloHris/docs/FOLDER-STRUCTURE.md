# AloHris folder structure

[Development plan](../DEVELOPMENT-PLAN.md) · [Automation server](../alohris-automation/README.md) · [NEXUS conventions](../NEXUS.md)

The project folder contains the destination directories for three applications and their shared packages. The directories reserve locations for implementation. The existing GeoPunch projects remain the source for web and mobile functionality. The documentation and original `design/` assets stay at the project root.

## Directory tree

```text
AloHris/
├── compose.yaml                 PostgreSQL and Redis
├── compose.dev.yaml             Web, automation, optional Metro and Android builds
├── compose.geopunch.yaml        Isolated migration baseline
├── compose.prod.yaml            Web and automation deployment
├── compose.maps.yaml            Optional private tile server
├── .env.example
├── alohris-web/
│   ├── Dockerfile
│   ├── src/
│   │   ├── app/
│   │   │   ├── (public)/
│   │   │   ├── (authed)/
│   │   │   └── api/
│   │   │       ├── trpc/
│   │   │       ├── v1/
│   │   │       └── geo_punch/
│   │   ├── components/
│   │   │   ├── atoms/
│   │   │   ├── molecules/
│   │   │   ├── organisms/
│   │   │   └── templates/
│   │   ├── server/
│   │   │   ├── api/
│   │   │   │   └── routers/
│   │   │   ├── _utils/
│   │   │   ├── tenancy/
│   │   │   ├── services/
│   │   │   └── queues/
│   │   ├── trpc/
│   │   ├── hooks/
│   │   ├── store/
│   │   ├── types/
│   │   ├── utils/
│   │   ├── assets/
│   │   └── styles/
│   └── tests/
├── alohris-mobile/
│   ├── Dockerfile
│   ├── app/
│   │   ├── (auth)/
│   │   └── (tabs)/
│   ├── components/
│   │   ├── atoms/
│   │   ├── molecules/
│   │   ├── organisms/
│   │   └── templates/
│   ├── features/
│   │   ├── attendance/
│   │   ├── records/
│   │   ├── hr-hub/
│   │   └── account/
│   ├── services/
│   │   ├── api/
│   │   ├── capture/
│   │   └── sync/
│   ├── context/
│   ├── hooks/
│   ├── store/
│   ├── types/
│   ├── utils/
│   ├── assets/
│   ├── styles/
│   ├── modules/
│   └── tests/
├── alohris-automation/
│   ├── Dockerfile
│   ├── src/
│   │   ├── server/
│   │   ├── dispatcher/
│   │   ├── schedulers/
│   │   └── workers/
│   │       ├── history/
│   │       ├── notifications/
│   │       ├── reports/
│   │       ├── tenants/
│   │       ├── attendance/
│   │       ├── leave/
│   │       └── payroll/
│   └── tests/
├── packages/
│   ├── database/
│   │   ├── prisma/
│   │   │   ├── platform/
│   │   │   └── tenant/
│   │   └── src/
│   ├── job-contracts/
│   │   └── src/
│   └── shared-types/
│       └── src/
├── infra/
│   ├── docker/
│   │   ├── setup.mjs
│   │   ├── check.mjs
│   │   ├── postgres/
│   │   ├── probe/
│   │   ├── build-android.sh
│   │   └── start-tiles.sh
│   └── monitoring/
└── docs/
```

## Application boundaries

| Directory | Responsibility |
| --- | --- |
| `alohris-web/src/app/` | Next.js public registration, authenticated dashboard, tRPC, versioned REST and the existing GeoPunch routes. Preserve every legacy route path, including mobile login. |
| `alohris-web/src/server/` | Authenticate requests, resolve tenants and enforce permissions. Organize routers in `api/routers/<area>/` with `api/trpc.ts`, `api/index.ts` and `api/root.ts`. Put transactional business operations in `services/` and outbox producers in `queues/`. |
| `alohris-web/src/components/` | Follow Atomic Design. Use a component export index. Keep page-specific columns, form schemas, field definitions and hooks in the feature's `config/` folder with sibling `new/` and `edit/[id]/` routes. |
| `alohris-mobile/` | Expo Router, native Atomic Design components, TypeScript REST client, evidence capture, offline sync and native modules. Keep the on-device queue separate from server Redis. |
| `alohris-automation/src/` | TypeScript and Node.js startup, outbox dispatcher, BullMQ workers and schedulers. Expose job status through the web API. See the [worker rollout](../alohris-automation/README.md#worker-rollout). |
| `packages/database/` | Single source for platform and tenant Prisma models, migrations, seeds, transaction helpers and tenant-aware database access. Web and automation use the same schema versions with different privileges. |
| `packages/job-contracts/` | Versioned job names, payload validation and result types shared between the web server and automation process. |
| `packages/shared-types/` | Public data transfer types, action names and status enums that can be shared with mobile. Keep database clients, Redis credentials and server implementation out of the mobile bundle. |
| `infra/` | [Docker helpers](DOCKER.md), first-boot SQL, a development-only BullMQ test, dashboards and alerts. Runtime secrets stay outside version control. |

## Migration paths

- Adapt `E:\GeoPunch\geo_punch_next_app` into `alohris-web/` by feature. Move Prisma definitions to `packages/database/` once. Preserve the tested legacy endpoints until the [migration checks](../GEOPUNCH.md#rollout-order) pass.
- Adapt `E:\GeoPunch\geo_punch` into `alohris-mobile/`. Preserve Expo Router entry points, native modules and existing release identities during migration.
- Use the NEXUS automation worker layout as a reference for `alohris-automation/`. Define AloHris-specific job contracts and tenant boundaries in Phase 2. Build the workers in later phases as their business features become available.
