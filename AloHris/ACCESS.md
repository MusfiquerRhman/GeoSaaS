# User permissions, data access and approvals

[Project brief](README.md) · [NEXUS patterns](NEXUS.md) · [Android approvals screen](design/screens/25-approvals.png)

## Confirmed requirements

Each registered SaaS customer has a separate workspace. Apply the rules below inside that workspace. Company and department selectors only contain its internal organizational units. See [company codes, isolation and history](TENANCY.md).

| Admin panel area | Decision |
| --- | --- |
| Users | Include an **Admin** checkbox on the user creation page. An admin can see all data across the internal companies and departments of that workspace. |
| Data access | For a non-admin, select the companies and departments whose records the user may access. Follow the membership pattern of NEXUS Teams. |
| Permissions | Assign module permissions directly to each user. Level and department do not grant module actions. Two people in the same department can have different permissions. |
| Approval assignments | Provide a dedicated admin module where an admin selects the personnel responsible for each type of approval. |
| History | Keep a NEXUS-style record of changes and who made them within each workspace. |

These answer three separate questions. **Module permissions** determine what a person can do. **Company and department selections** determine which records they can work with. **Approval assignments** determine who can decide a request. A person's employment department, reporting manager and access settings can differ.

## Proposed admin workflow

### 1. Users

Adapt [GeoPunch's existing user form](GEOPUNCH.md) to the [NEXUS Users list, new and edit structure](NEXUS.md). It already has independent **Active** and **Admin** fields with Admin unchecked for a new user. Keep the employee's current company and department separate from the new access selections.

- **Admin checked** shows “All companies and departments” and removes the need to select individual scopes. Keep the person's employment record intact.
- **Admin unchecked** shows one company selector per row, followed by a department selector limited to that company. Allow more rows for additional companies and multiple departments per company. Clear invalid department selections when the company changes.
- Save the user and validated selections together. Only admins should be able to grant administrative access. When removing Admin, require an explicit review of the remaining access. An empty selection grants no organizational records.

### 2. Permissions

Use the NEXUS permissions table with a **User** selector in place of level and department selectors. Group rows by section and module. Keep the familiar View, Insert, Update and Delete columns mapped to `can_view`, `can_add`, `can_update` and `can_delete`. Selecting a write action enables View. Clearing View clears the other actions. Apply the same validation on save.

A scope selection alone grants no module action. A module grant alone gives a non-admin no access outside their selected scope. Keep approval authority in Approval Assignments. Add a proposed History column backed by `can_trace` for non-admin users. Require View and the applicable record scope for history.

### 3. Approval Assignments

Use the NEXUS Authorizations table as the starting layout. Let an admin select an approval type, search active personnel, assign or remove named individuals and save changes. Show who changed the assignment and when. Display out-of-scope or inactive assignments for correction.

| Candidate approval type from the Android design | Request | Reviewer | Outcome |
| --- | --- | --- | --- |
| Outside work zone | [15](design/screens/15-outside-zone.png) | [25](design/screens/25-approvals.png) | Decision on the location exception |
| Missed punch or correction | [18](design/screens/18-punch-correction.png) | [25](design/screens/25-approvals.png) | Approved change linked to the original attendance record |
| Leave | [24](design/screens/24-leave-request.png) | [25](design/screens/25-approvals.png) | Leave status and any resulting balance change |

These are initial examples. Keep assignment management separate from the pending inbox. Show each reviewer only applicable requests on web and Android. Notify the requester of the decision through the [notices flow](design/screens/26-notifications.png). If nobody is eligible, keep the request pending and flag the configuration gap to an admin.

## Proposed data model

| Record | Key fields and constraints |
| --- | --- |
| `users` | Stable internal ID, `is_active`, `is_admin`. Keep login name and employment details separate from access grants. |
| `modules` and `user_permissions` | Module tree and one unique `(user_id, module_id)` row with action flags. Missing grants deny ordinary user actions. |
| `user_data_scopes` | Unique `(user_id, company_id, department_id)` rows. Validate that each department belongs to the selected company. |
| `approval_assignments` | Approval type, approver user ID, active state, changed by and changed at. Add scope to the rule if the business needs different approvers per company or department. |
| `approval_requests` and `approval_decisions` | Link the source record and requester to request type, organizational scope, current status and revision. Record each decision with actor, time and reason. Retain history across assignment changes. |

**Example.** One registered workspace contains two internal operating companies, A and B. A user has Attendance View and Update for **A / HR** and **B / Sales**. The admin assigns this user to leave approvals only and grants access to the approvals inbox.

| Attempt | Expected result |
| --- | --- |
| View or update attendance in A / HR or B / Sales | Allowed |
| View attendance in A / Sales or B / HR | Denied. Neither exact pair is assigned. |
| Delete an attendance record in A / HR | Denied. Delete is off. |
| Review a pending leave request in B / Sales | Allowed under the leave assignment |
| Approve a missed punch in B / Sales | Denied. Attendance Update does not authorize this decision. |

## Implementation checks

- Resolve the active user on the server. Use the same authorization and scope helpers for tRPC procedures and REST handlers. The UI can hide actions using Zustand, while the server checks every operation.
- Match the company and department **together**. Combine the allowed pairs with the user's search filters before counting or paginating. Check details, selectors, exports, dashboard totals, photos, notices and bulk actions as well as list rows. Check the current and destination scope when moving a record.
- Key cached permissions by workspace and user. Replace the permission map on refresh. Invalidate access, navigation, inbox and scoped results after changes. Test two users from the same department, access revocation, demotion and account switching.
- Recheck the current approver assignment, record scope and pending state when a decision is submitted. Validate every selected request. Commit each accepted decision, its business effect and history together. Test concurrent decisions, replay after a timeout and removal of a reviewer with an open inbox.
- Test that an admin sees a newly added internal company in the same workspace and cannot access any other registered customer, including their files, history and exports.

## Policy choices still open

- **Admin actions.** All-data visibility and approval configuration are confirmed. Decide whether administrators also receive every write action or may approve unassigned requests. The proposed default requires explicit approval assignment.
- **Scope granularity.** The example assumes multiple exact pairs. Decide whether whole-company grants are useful, how to handle company-only records and whether historical records follow an employee transfer.
- **Approval routing.** Decide whether assignment varies by company or department, whether one or all assigned reviewers must act, and how to handle self-approval, escalation and reassignment of pending requests.
- **Employee self-service.** Define access to a person's own punches, leave and profile separately from administrative access to company and department records.
