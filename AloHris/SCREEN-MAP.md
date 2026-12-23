# Android migration by screen

[GeoPunch assessment](GEOPUNCH.md) · [Gallery](gallery.html) · [Design notes](DESIGN.md) · [Screen IDs and Figma links](design/screens.json)

**13 screens can adapt an existing flow or substantial control. 15 need a new workflow.** All 28 use the AloHris visual design. These counts describe the primary task on each frame. They do not estimate engineering effort or imply every frame needs its own route. For example, 06 and 07 can share Home, and 09 and 12 can share one camera implementation.

## Access & setup

| Screen | Work | GeoPunch starting point | AloHris change |
| --- | --- | --- | --- |
| [01 · Splash & Brand Launch](gallery.html#screen-01) | Adapt | Expo splash, app layout, saved-session restore | Apply AloHris artwork, show the real connection state and handle unavailable service during restore. |
| [02 · Feature Onboarding](gallery.html#screen-02) | New | Login route can receive the final action | Add the onboarding sequence, Skip and completion state. |
| [03 · Company Login](gallery.html#screen-03) | Adapt | ID card login, remember me, SecureStore biometric unlock, pending device feedback | Resolve workspace and email or employee ID. Keep a legacy ID login path. Microsoft SSO needs a provider and account linking. |
| [04 · Forgot Password & OTP](gallery.html#screen-04) | New | Forgot Password currently opens HR or IT help | Create the recovery API, verification code, expiry, resend, new password and recovery failure states. |
| [05 · Android Permissions Setup](gallery.html#screen-05) | Adapt | Camera and foreground location requests | Add readiness checks, denial recovery, notifications and sync preferences. Decide when GPS can run. |

## Live shift

| Screen | Work | GeoPunch starting point | AloHris change |
| --- | --- | --- | --- |
| [06 · Home Dashboard (Ready)](gallery.html#screen-06) | Adapt | Today’s summary, office list, nearest distance, map and capture action | Drive Home from assigned shift and work zone. Add quick actions and day-level metrics. |
| [07 · Home Dashboard (Checked In)](gallery.html#screen-07) | New | The success banner confirms a submitted punch | Fetch an open session with start time, break totals, receipt and checkout action. Reconstruct it after a restart. |
| [08 · Break / Pause Tracker](gallery.html#screen-08) | New | No break records | Define break types, allowances, paid time, start and resume transitions. Keep the shift open. |

## Selfie attendance

| Screen | Work | GeoPunch starting point | AloHris change |
| --- | --- | --- | --- |
| [09 · Check-In Camera (Selfie)](gallery.html#screen-09) | Adapt | SelfieCamera, front-camera default, no gallery, optional face-presence feedback | Use an entry-only camera mode with a teal guide. Capture location, accuracy and time with the photo. Only show verified checks. |
| [10 · Review Check-In](gallery.html#screen-10) | Adapt | Use selfie, Retake, notes and multipart submission | Bind the preview to the same capture and position. Add work mode, shift, zone evaluation and a stable submission ID. |
| [11 · Check-In Recorded & HR Sync](gallery.html#screen-11) | New | Online success message and query invalidation | Return a durable receipt, shift state and upload status. Show HR or payroll acknowledgements only when available. |
| [12 · Check-Out Camera (Selfie)](gallery.html#screen-12) | Adapt | Share the camera and location primitives from 09 | Add an explicit exit event linked to an open shift, coral styling, duration and exit evidence. |
| [13 · Review Check-Out](gallery.html#screen-13) | New | Protected selfie retrieval and notes | Compare both captures, compute net work and breaks, display overtime under the applicable rule and collect handover. |
| [14 · Check-Out Complete](gallery.html#screen-14) | New | History and sign-out destinations | Close the correct shift once, show elapsed and net time separately, then display sync, payroll and next-shift data. |

## Exceptions & field work

| Screen | Work | GeoPunch starting point | AloHris change |
| --- | --- | --- | --- |
| [15 · Outside Work Zone (Geofence)](gallery.html#screen-15) | Adapt | Office pins and distance in metres | Evaluate assigned zones server-side. Attach the reason, explanation and evidence to an exception routed to a named reviewer. |
| [16 · Offline Queue & HR Auto-Sync](gallery.html#screen-16) | New | Foreground requests and an in-memory double-tap guard | Create a durable, account-bound queue with protected evidence, ordered retries, duplicate prevention, recovery and visible failures. |
| [17 · Client / Field Visit Log](gallery.html#screen-17) | New | Reuse map, GPS, photo and notes controls | Create site visits, outcome, timeline and claim rules. Define how distance is measured before adding tracking. |
| [18 · Missed Punch / Regularization](gallery.html#screen-18) | New | Reuse historical punches | Request a change against the missing or disputed event. Add supporting proof, review and adjustment history. |

## Records & tasks

| Screen | Work | GeoPunch starting point | AloHris change |
| --- | --- | --- | --- |
| [19 · Attendance Calendar](gallery.html#screen-19) | Adapt | Monthly history, day grid, selected-day punches and status dots | Keep the calendar mechanics. Derive present, late, absent, leave and holidays from schedules and outcomes. |
| [20 · Attendance Report Log](gallery.html#screen-20) | Adapt | Cursor-paged list and web Excel report helpers | Add employee-scoped shift rows, filters and CSV/PDF export. Preserve access to individual legacy punches. |
| [21 · Single Day Punch Receipt](gallery.html#screen-21) | Adapt | Authenticated images, location, notes and map modal | Link entry and exit, GPS accuracy, breaks, receipt ID, sync history and query or sharing controls. Support incomplete shifts. |
| [22 · My Analytics & Insights](gallery.html#screen-22) | New | Dashboard counts exist for administrators | Define personal punctuality, working hours, overtime, streaks and sync metrics from the same day calculations as reports. |
| [23 · Today's Work & Tasks](gallery.html#screen-23) | New | No task model | Add assignment, due times, priority, progress and shift handover. |

## HR & account

| Screen | Work | GeoPunch starting point | AloHris change |
| --- | --- | --- | --- |
| [24 · Leave Balance & Apply](gallery.html#screen-24) | New | Reuse employee lookup and form validation patterns | Add leave types, balances, calendar-aware duration, handover, submission and decision effects. |
| [25 · Manager Approvals Hub](gallery.html#screen-25) | New | Web punch cards and versioned device decisions are reference patterns | Build an assigned inbox for zone exceptions, corrections and leave. Recheck authority and revision per decision, including bulk actions. |
| [26 · Notifications & HR Notices](gallery.html#screen-26) | New | Existing alerts and device badge are local feedback | Add a persistent inbox, read state, targeted notices and reminder delivery. |
| [27 · Profile, Digital ID & Settings](gallery.html#screen-27) | Adapt | Own profile, employment fields, biometric sign-in and logout | Add digital badge, device and sync state, shift and zone, settings, language and support. Define QR validation. |
| [28 · Sign Out & Shift Guard](gallery.html#screen-28) | Adapt | Session revision checks, credential removal and Query cache clearing | Check the open shift and unsent evidence before exit. Offer checkout or cancel and isolate any retained queue by account. |

## What to share across screens

- **06–14 and 28** use one authoritative shift state. Keep local draft and queue status distinct from server confirmation.
- **09, 10, 12, 13, 15 and 17** share a capture and review flow. Pass explicit event type and work context. Field evidence may need a different camera policy.
- **15, 18, 24, 25 and 26** share request routing, decisions and notice delivery. The [admin assignments](ACCESS.md) determine reviewers.
- **19–22 and web reports** use the same workday and time calculations. A legacy punch can appear as historical evidence even when its shift is unknown.
