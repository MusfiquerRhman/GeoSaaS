# Android design analysis

[Gallery](gallery.html) · [Frame IDs, captions and PNG paths](design/screens.json) · [Figma page](https://www.figma.com/design/4Wn5qeMkc1NwP24KOIeBvj/AloHris-Attendance-%E2%80%94-Android-UI--28-Screens-?node-id=0-1) · [Style guide](design/style-guide.png) · [Measured tokens](design/design-tokens.json)

The Figma page contains 28 annotated Android frames and one Material 3 style guide. No prototype reactions, component instances, component definitions or local variable collections were detected. Screen numbers below refer to the source captions. The proposed transitions follow visible actions, labels and states.

## What each flow covers

| Flow | Screens | What to preserve |
| --- | --- | --- |
| Access and setup | [01–05](gallery.html#screen-01) | Launch and session check, onboarding, company sign-in, email OTP reset and device readiness. Camera and precise GPS are marked required. |
| Live shift | [06–08](gallery.html#screen-06) | Two states of Home share a clock card. A running shift adds duration, break, check-out, receipt and tasks. A break keeps the shift open. |
| Selfie attendance | [09–14](gallery.html#screen-09) | Entry and exit each have camera, review and confirmation. Entry collects work mode and an optional note. Exit compares both photos and adds breaks, overtime and handover. |
| Exceptions and field work | [15–18](gallery.html#screen-15) | Outside-zone approval, offline upload queue, client visit timeline and missed-punch correction are separate operations. |
| Records and tasks | [19–23](gallery.html#screen-19) | Calendar, filtered report with CSV/PDF export, paired receipt, personal insights and the daily checklist. |
| HR and account | [24–28](gallery.html#screen-24) | Leave request, manager decisions, notices, QR employee ID, settings and the sign-out guard. |

## Navigation and state

The bottom bar shows **Home · Records · Selfie · HR Hub · Profile**. The center camera is visually raised. Home is active on 06–07, Records on 19, 20 and 22, HR Hub on 17 and 24–26, and Profile on 27. There is no dedicated HR Hub landing frame. Screen 25 is labeled as a manager queue. In AloHris, its decisions belong to the personnel selected in [Approval Assignments](ACCESS.md). A manager title alone grants no approval authority.

| User intent | Inferred path | Important branch |
| --- | --- | --- |
| Start a shift | 06 → 09 → 10 → 11 → 07 | Retake returns to 09. A successful submission can also open a receipt. |
| Pause and resume | 07 → 08 → 07 | Record the break against the same shift. The example shows multiple breaks. |
| End a shift | 07 → 12 → 13 → 14 → 20 | Retake returns to 12. A second action at 14 opens sign-out. |
| Resolve an exception | 15 or 18 → 25 → 26 | The employee submits proof, the assigned reviewer decides, and the employee needs a decision status. |
| Request leave | 24 → 25 → 26 | The balance, handover and affected dates belong to the same request. |
| Review a day | 19 → 20 or 22, then 21 from a selected record | A receipt should also support an open shift when reached from 07 or 11. Frame 21 shows a complete pair only. |
| Sign out | 27 → 28 | Offer check-out first for an open shift. The design also offers direct sign-out and cancel. |

Screen numbers identify designs. Screens 06 and 07 can share one Home view. The central Selfie action can select entry or exit based on current shift state, subject to a decision on breaks and pending uploads.

## Reusable visual patterns

| Element | Source measurements and behavior |
| --- | --- |
| Shell | Phone mockup 340 × 716 with a 4 px outline. Home has a 332 px inner width, 15 px side padding, 11 px gaps, a 302 px usable column and a 58 px bottom bar. The 400 × 783 PNG includes the heading, shadow and caption. Exclude that presentation material and the simulated system bar from the app. |
| Type | Plus Jakarta Sans 800 for headings and controls. Sample heading 17 px, guide clock 24 px, actual Home clock 31 px. Inter for body, fields and badges. JetBrains Mono 10.5 px for receipt metadata. |
| Cards and controls | White surface, 22 px hero corners, 18 px snapshot card, 13 px primary buttons, 10 px compact buttons, 12 px fields, pill status chips and 26 px sign-out sheet. Focus adds a teal border and halo. |
| Camera | Reuse the preview, oval face guide, GPS accuracy, time and place stamp, shutter and retake controls. Distinguish entry and exit with the title, stamp and accent. |
| Evidence and status | Reuse the paired entry/exit photos, status chips, metadata rows and receipt number in checkout, reports and employee proof. Use text alongside color for every status. |

| Brand color | Hex | Examples |
| --- | --- | --- |
| Navy | `#003050` | Primary text, submit, selected filters |
| Teal | `#008F9F` | Entry, focus, active navigation |
| Coral | `#FF382B` | Exit, outside-zone warnings, sign-out |
| Emerald | `#10B981` | Success, synced, approved |
| Amber | `#F59E0B` | Breaks, lateness, pending attention |
| Violet | `#7C3AED` | Leave, corrections, insights |

The guide uses filled teal and coral actions. Inside the gradient Home cards, the same actions use a white surface and colored text. Preserve both variants. Map the shared colors and type roles to React Native and Tailwind separately. Scale for text size and touch input, especially the 8.8 px tab labels, 9.2 px badges and 30–38 px buttons.

## Resolve before implementation

1. **Hours and payroll.** [13](design/screens/13-check-out-review.png) and [21](design/screens/21-day-receipt.png) show 8 h 26 min of net work after 38 minutes of breaks. [14](design/screens/14-check-out-complete.png) calls 9 h 04 min “Total Worked Today”. Label elapsed and net time separately. Confirm paid breaks, rounding and the basis of the displayed four minutes of overtime.
2. **Location use.** [05](design/screens/05-permissions.png) promises access only at check-in/out. [16](design/screens/16-offline-sync.png) shows batched GPS points and [17](design/screens/17-field-visit.png) shows mileage. Decide whether field visits use explicit stamps, entered distances or a separate tracking mode before requesting background access.
3. **Offline behavior.** [16](design/screens/16-offline-sync.png) shows queued uploads. [28](design/screens/28-sign-out.png) only shows all records synced. Specify offline checkout, retries, conflicts, account switching and sign-out with pending evidence. An upload acknowledgement alone cannot tell the user whether HR approved the punch.
4. **Manager review.** [25](design/screens/25-approvals.png) counts four pending and shows three cards and a bulk action for three, with no visible selection controls. Define selection, partial failures, rejection reasons and the employee's pending and rejected views.
5. **Missing views.** Design denied permissions, unavailable GPS, failed selfie verification, expired OTP, duplicate punches, empty and loading records, post-shift Home and a complete six-week calendar when needed. Map HR Hub actions to user permissions and approval assignments.
6. **Visual fidelity.** The guide labels body copy Inter Medium 13 px. Layer `1:4011` measures Inter Regular 12.5 px. Both are recorded in the tokens. Some source emoji render as empty areas in exports, including camera side controls and notice icons. Check the live layers and use labeled icons for implementation.

Claims in the mockups about liveness, identity matching, encryption, instant payroll updates and automatic approval express design intent. Validate each capability and its failure states before showing it as a result. The tokens are a project reference derived from layers. The original design's mention of a Tokens Studio file does not establish a compatible export format.
