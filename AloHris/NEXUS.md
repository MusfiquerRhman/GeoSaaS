# How AloHris follows NEXUS

[Project brief](README.md) · [Access and approvals](ACCESS.md) · [HRIS architecture](HRIS.md)

**Project decision.** Follow NEXUS code organization, folder structure and Atomic Design conventions. Use the [AloHris visual reference](DESIGN.md) for Android. Use [AloHris access rules](ACCESS.md) wherever a NEXUS example relies on a level, department, team or approval authority.

The examples below come from the local NEXUS working tree at `E:\RC Nexus\NEXUS\NEXUS` with HEAD `989be9d`. Paths are relative to that project. These paths document the reference application.

## Atomic Design in this codebase

| Layer | Where it lives | Examples in NEXUS | Application to AloHris |
| --- | --- | --- | --- |
| Atoms | `src/components/atoms/` | Button, CheckBox, Input, Label, Chip, TableCell | Admin checkbox, status chip, plain action button |
| Molecules | `src/components/molecules/` | TextField, FormSelect, SearchField, Toggle | Labeled company selector, department selector, user search |
| Organisms | `src/components/organisms/` | MultiSelect, table/TableForm, sidebar/NavTree, NotificationCenter | Repeatable company and department rows, personnel picker, notification center |
| Templates | `src/components/templates/` | Wrapper, Form, Table, Popup, ProtectedRoutes, SidebarWrapper | Shared list and editor shells, navigation and page guards |
| Pages | `src/app/(authed)/` | admin/users, admin/teams, admin/permissions, admin/authorizations | Compose templates, load data and connect module-specific actions |

NEXUS uses App Router pages as the fifth layer. Export reusable UI through `src/components/index.ts`. Keep one-module components beside the page, as with `admin/permissions/PermissionsTable.tsx`. Use `~/*` for `src/*` imports and relative paths for local configuration. In React Native, apply the same component responsibilities to native controls and screens. The Next.js route tree belongs to the web application.

## Model a new module on Users and Teams

The existing NEXUS Users feature illustrates the split between the list, creation and editing. The Teams feature also shows how to edit a collection of related rows.

```text
src/app/(authed)/admin/users/
├── page.tsx
├── new/page.tsx
├── edit/[id]/page.tsx
└── config/
    ├── columns.ts
    ├── formFields.ts
    ├── formSchema.ts
    └── useUserForm.ts
```

1. **List.** Use `Wrapper`, `SearchField`, `Button` and `Table`. Keep column definitions in `config/columns.ts`. The Users page debounces search, resets pagination on a changed term and uses `limit` and `offset`.
2. **Create and edit.** Share a React Hook Form hook, field descriptions and Zod validation. Reset the form when edit data arrives. Only load editable profile and access fields. Keep password changes separate from the returned user record.
3. **Related rows.** See `src/app/(authed)/admin/teams/membersConfig/` for `useMembersForm.ts`, `tableFormFields.ts`, `tableFormSchema.ts` and `tableFormColumns.ts`. The team editor uses `useFieldArray` and `TableForm`. Adapt this pattern to company and department selections on the user form.
4. **Save.** The page calls a typed mutation through `~/trpc/react`, shows pending feedback, handles errors through `parseTRPCError` and refreshes affected queries with `api.useUtils()`. Access changes also affect navigation and previously fetched records.
5. **Register.** Add a router under `src/server/api/routers/<area>/`, export it in `src/server/api/index.ts`, and mount it in `src/server/api/root.ts`. Register module identifiers in `src/utils/moduleMap.ts` and routes in `src/utils/url.config.ts`. Match AloHris database module records to its own identifiers.

## Trace a request through NEXUS

| Concern | Source files and behavior |
| --- | --- |
| Layout and transport | `src/app/layout.tsx` mounts the provider. `src/trpc/react.tsx` and `src/trpc/query-client.ts` connect the typed client to TanStack Query. `src/app/api/trpc/[trpc]/route.ts` builds request context. |
| Signed-in shell | `src/app/(authed)/layout.tsx` composes ProtectedRoute, TopBar and SidebarWrapper. `src/components/organisms/sidebar/SideBar.tsx` builds the tree. `NavTree.tsx` renders it recursively. |
| Route to action flags | `src/utils/modulePath.ts` normalizes paths such as `/admin/users/edit/123` to `/admin/users`. `src/hooks/useModulePermissions.ts` resolves the module through `src/store/useNavigationStore.ts` and reads `src/store/usePermissionStore.ts`. |
| Shared code | `src/hooks/` holds client hooks, `src/store/` holds Zustand stores, `src/utils/` holds common helpers, `src/types/` holds shared types, and `src/server/_utils/` holds server helpers. See `src/types/adminAPITypes.ts` for inferred router outputs. |
| Database and history | NEXUS uses `prisma/schema.prisma`, `prisma/migrations/` and `src/server/db.ts`. The Teams router records actor history via `src/server/queues/transactionWithQueuedHistory.ts`. [GeoPunch](GEOPUNCH.md) already uses Prisma. AloHris shares models through `packages/database/` and introduces [BullMQ and Redis workers](alohris-automation/README.md) in Phase 2. |

## Access patterns to adapt

For the NEXUS history queue, actor metadata and proposed transactional audit records, see [Record history](TENANCY.md#record-history).

| NEXUS evidence | Implication for AloHris |
| --- | --- |
| The schema contains both `permissions` keyed to a user and `level_permission` with a unique module, level and department combination. `src/server/api/trpc.ts` and `src/server/api/routers/admin/permissions.ts` read the latter for active module permissions. | Build the permission map directly from the signed-in user's grants. Use one entry per user and module. Change the cache identity as well as the editor. |
| `src/server/api/routers/admin/modules.ts` builds visible modules and their ancestors. `src/server/api/routers/system/notifications.ts` also uses level permissions for module filters. | Derive navigation and notification filters from the same user grants. A visible parent groups child links without granting access to sibling modules. |
| `src/server/api/routers/admin/teams.ts` uses membership in `getTeamsByBuyers`. `src/server/_utils/sampleChecklistAccess.ts` builds a reusable membership filter used in both `src/server/api/routers/quality/sampleChecklist.ts` and `src/app/api/sample_checklist/route.ts`. | Apply the same reuse pattern to company and department scope across tRPC and REST, including evidence downloads. Replace the level/department admin test with the user's Admin flag. |
| `src/app/(authed)/admin/authorizations/page.tsx` edits authorization rows. `src/server/api/routers/admin/authorizations.ts` saves a level and records who edited it. `src/server/api/routers/merchandising/factoryOrder.ts` checks eligibility and detects a changed approval status. | Retain a separate configuration screen and conflict handling. Store actual assignees separately from the administrator who edited the rule. Check the current assignment when deciding a request. |
