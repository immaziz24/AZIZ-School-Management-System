# Oxford Royal route matrix

Read-only walk of each portal in a signed-in test session. Structure only, no student data recorded.

## Tuition Teacher (`/tuition`), walked 7 Dec 2026 on the live site, before any Oxford Royal deploy

Look today: dark Obsidian (`body.t-obs`). Owner decision 7 Dec: Oxford Royal replaces it in Phase 3.

| # | Route | Page | What is on it (existing functions to keep) | Notes for the redesign |
|---|---|---|---|---|
| 1 | `#Dashboard` | Dashboard | Setup checklist (58%, 7 steps, Hide, per-step Skip for now), Quick actions: Add student, Record payment, Mark attendance; 10 icon/chart elements | OR-031, 032, 033 |
| 2 | `#Students` | Students | Search, Add student, table with History, Edit, Pause, Archive | OR-035 |
| 3 | `#Batches` | Batches | Add batch (empty state shown) | OR-036 |
| 4 | `#Fees` | Fees | Tabs Fee dues / Payments, Record payment, History, Adjust, table | OR-041 |
| 5 | `#Attendance` | Attendance | Empty state in this account | OR-042 |
| 6 | `#Reports` | Reports | 5 summary cards, Received by method, Download payments (CSV) | OR-043 |
| 7 | `#Settings/profile` | Settings | 6 sub-pages (below) | OR-034, 037 to 040, 044 |

Settings sub-pages: Centre Profile (5-step Professional Profile wizard: Professional Profile, Tuition Centre, Photo & Logo, Card Designer, Preview & Download), Academic Setup (class and subject lists, mapping), Fee Settings, Branding & Logo, Account & Security, Data & Privacy. About 87 inputs on the profile page.

Not yet walked: sub-screens that open from buttons (Add student form, History, Adjust, Record payment dialog, receipts). These need a click that opens a form, so they are walked in Phase 3.

## Coaching Centre (`/coaching`), walked 7 Dec 2026 on the live site, before any Oxford Royal deploy

Look today: dark gold, no Obsidian class. 13 menu items.

| # | Page | What is on it (existing functions to keep) | Requirement |
|---|---|---|---|
| 1 | Dashboard | AZIZ Intelligence: 13 tabs (Executive Overview, Smart Insights, Fees & Collections, Revenue, Expenses, Profit & Cash Flow, Students, Classes & Batches, Teachers, Attendance, Academics, Operations, Export Report); about 40 chart elements, 2 tables, 6 filters; sections Financial position, Centre at a glance, Revenue and collections, Revenue vs expenses, Fee collection trend, Collection target, Class-wise collection | OR-046, 056 |
| 2 | Students | Search, Add student, table with History, Edit, Pause, Archive | OR-047 |
| 3 | Teachers | Tabs Teachers / Assign to classes / Assign to batches, Add teacher, table with Edit, Download PDF, Download Card, Switch off | OR-048 |
| 4 | Subjects | Add subject (empty) | OR-049 |
| 5 | Batches | Add batch, table with Edit, Archive | OR-049 |
| 6 | Fees & Finance | 10 tabs: Overview, Class-wise Fees, Payments, Daily Register, Other Income, Profit & Loss, Reminders, Reports, Audit History, Fee Settings; Record payment; Outstanding fees by age; Received by method; Class-wise collection | OR-051, 054, 055, 057 |
| 7 | Expenses | Tabs Salaries / Expenses, month arrows, teacher table with Ledger and Set salary | OR-052, 053 |
| 8 | Attendance | Mark attendance, History, Mark all present, P/A/L/E buttons per student, table | OR-050 |
| 9 | Timetable | Add class (empty) | OR-059 |
| 10 | Examinations | Add exam (empty) | OR-059 |
| 11 | Announcements | New announcement (empty) | OR-059 |
| 12 | Reports | Received by method, Attendance by batch, Download payments (CSV), 3 filters | OR-055, 057 |
| 13 | Settings | 6 sub-pages like Tuition; Centre Profile with Save profile | OR-058 |

Not yet walked: forms and dialogs that open from buttons, and the sub-tabs of Dashboard and Fees & Finance (each is a separate screen to restyle and check).

## School Owner (`/app`, ABCD School demo school), walked 7 Dec 2026 on the live site, before any Oxford Royal deploy

Look today: Black & Gold (`body.signed-in`, one stylesheet shared with sign-in). The Owner home is a launcher of **102 module tiles** in 8 groups (tile counts as shown): Daily work 14 | Students and admissions 19 | Classes and exams 16 | Fees and accounts 12 | Staff 16 | Transport and campus 11 | Parents and website 7 | Settings and data 6 | More 1. Opening a tile shows that one module (a `section.mod`, 143 of 149 sections in the page) and "← All modules" returns. Plus the Messages from AZIZ inbox, Admission desk, "Platform administration" link (hidden for non-platform users) and a 2-step sign-in setup button.

Tile names (102), alphabetical, as the Owner sees them: Academic Setup; Accounts Ledger; Activities and Clubs; Activity Log; Activity Members; Admission Enquiries; Alumni; Approval Requests; Approval Rules; Assets Register; Attendance Review; Behaviour Notes; Book Reservations; Canteen Meal Plans; Canteen Menu; Certificates Issued; Class Attendance Report; Class Roster; Class Teachers; Complaints; Daily Diary; Data Backup; Departments and Heads of Department; E-Library; Event Registrations; Exams; Expenses; Fee Concessions; Fee Dues Report; Fee Reminders; Fees; Finance Summary; Homework (all classes); Hostel Allocation; Hostel Rooms; ID Cards and Admit Cards; Import from a Spreadsheet; Inventory; Leave Requests; Lesson Plans (all teachers); Library; Lost and Found; Maintenance Tickets; Marks Review; Meeting Minutes; Messages from Parents; Missed Check-in Requests; Needs Attention; Notice Board; Online Tests; Parent Consent Forms; Parent-Teacher Meetings; Pass Marks and Grades; People and roles; Pickup Gate Check; Plan, billing and support; Principal Access; Promote Students to the Next Year; Public Website Content; Question Bank; Report Card; Reports; Risk and Benchmarks; Sales Ledger; Scholarship Applications; Scholarship Schemes; School Calendar; School Profile; School QR Screen; School Settings; School Summary; Setup Checklist; Shifts, Hours and Payroll Check; Staff Appraisals; Staff Attendance; Staff Contact Details; Staff Contact Directory; Staff Directory; Staff Document Vault; Staff Payroll; Staff Training; Storage Records; Student Achievements; Student and Parent Access; Student Health Records; Student Leave; Student Pickup People; Student Profile; Student QR Cards; Students; Substitute Cover; Syllabus Tracker; Teacher Assignment; Teacher Check-ins; Teacher Workload; Timetable; Transport Riders; Transport Routes; Vehicles and Compliance; Vendors; Visitor Log; Website Look and Admission Form.

Principal, School Teacher, Student and Parent share the same page and the same module sections, filtered by role. The module list per role is recorded when each role is walked. Mapping tiles to the 158 feature IDs (OR-006) is not done yet.

## Student (`/app`, ABCD School demo student), walked 7 Dec 2026 on the live site, before any Oxford Royal deploy

Look today: Black & Gold (`body.signed-in`). The Student home is `#portal-dashboard`: a welcome header (`#portal-head`, `#portal-home`) and a launcher of **16 module tiles** in 3 groups: Study 9, Fees and safety 2, School and messages 5. One module opens at a time, like the Owner.

Tiles (16): Apply for Leave; Class Test Scores; Digital ID Card; E-Library; Exams & Results; Homework & Assignments; My Attendance; My Bus & Activities; My Profile; My Timetable; Notices & Notifications; Online Tests; School Calendar; School Events; Study Materials; Submit Homework.

Module sections seen for the Student (16 `portal-*` sections): profile, attendance (1 table), timetable, homework, submit (5 buttons), results (1 table, 4 buttons), assessments, materials, e-library, online tests (1 form, 7 buttons), notices (9 buttons), calendar, events (4 buttons), leave (1 form), bus and activities, digital ID card. The dashboard section also holds fee, parent-meeting, messages, consents, pickup, reminders and push sections that are shared with the Parent view.

Requirements: OR-106 to OR-120.

## Parent (`/app`, ABCD School demo parent), walked 7 Dec 2026 on the live site, before any Oxford Royal deploy

Look today: Black & Gold (`body.signed-in`). The Parent home is `#portal-dashboard` ("Parent Dashboard"), a launcher of **21 module tiles** in 3 groups: Study 8, Fees and safety 5, School and messages 8. One module opens at a time.

Tiles (21): Attendance; Bus & Route; Class Test Scores; Consent Forms; E-Library; Exams & Results; Fee Reminders; Fees & Payments; Homework & Assignments; Leave Application; Messages & Communication; My Child; Notices; Online Tests; Parent-Teacher Meetings; Phone Notifications; Pickup Authorisation; School Calendar; School Events; Study Materials; Timetable.

Module sections (21 `portal-*`): profile, attendance (1 table), homework, timetable, results (1 table), assessments, fees (1 table), materials, e-library, bus, leave (1 form), messages (1 form), consents, reminders, push, online tests (1 form), pickup (1 form), meetings, notices, calendar, events.

The child switch (`#portal-child`) is hidden for this account because it has one child. Switching between children (OR-134) cannot be tested with this account. A test parent with two children is needed.

Not seen as tiles for this parent: receipts and progress reports (OR-127, OR-133). They may sit inside Fees & Payments or Exams & Results. To be confirmed when those modules are opened.

Requirements: OR-121 to OR-135.

## Other portals

Principal (no account yet) and School Teacher: not yet walked.
