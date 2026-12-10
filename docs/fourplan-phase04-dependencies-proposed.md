# Phase 04: proposed feature dependencies (for the owner to approve)

A dependency means: a school on a plan that has the first feature must also have the second, or the first will not work. These are PROPOSED by Claude from the feature names. They are NOT active. Reply with the numbers you approve; I will then put them in `DEP` in `functions/featuremgr.js`. Warnings only: nothing is switched on or off automatically.

| # | Feature | Needs | Today's plan -> Rev 2 plan | Approve? |
|---|---|---|---|---|
| 1 | 042 Teacher marks entry restricted to assigned subjects/cla (light) | 040 Exam creation by academic year, class and exam type (light) | OK | |
| 2 | 043 Marks validation and draft, save and submit states (light) | 042 Teacher marks entry restricted to assigned subjects/cla (light) | OK | |
| 3 | 044 Automatic total, percentage and grade calculation using (light) | 042 Teacher marks entry restricted to assigned subjects/cla (light) | OK | |
| 4 | 046 Result publication control; families see published resu (starter) | 044 Automatic total, percentage and grade calculation using (light) | OK | |
| 5 | 048 Branded marksheets and report cards (light) | 046 Result publication control; families see published resu (starter) | prerequisite is in a HIGHER plan | |
| 6 | 049 Admit-card template and eligibility checks (elite) | 040 Exam creation by academic year, class and exam type (light) | OK | |
| 7 | 054 Numbered receipts and payment history (light) | 053 Full/partial payments, concessions and outstanding bala (light) | OK | |
| 8 | 055 Financial summaries and controlled exports (light) | 053 Full/partial payments, concessions and outstanding bala (light) | OK | |
| 9 | 039 Student and parent attendance views with privacy restri (starter) | 033 Class-wise daily student attendance (light) | OK | |
| 10 | 129 QR Code Staff & Student Attendance (elite) | 033 Class-wise daily student attendance (light) | OK | |
| 11 | 128 Selfie Attendance with GPS Check-in/Check-out (elite) | 033 Class-wise daily student attendance (light) | OK | |
| 12 | 130 Attendance Geofencing & Location Accuracy Controls (elite) | 129 QR Code Staff & Student Attendance (elite) | OK | |
| 13 | 131 Selfie Verification, Liveness & Anti-Spoofing (growth) | 128 Selfie Attendance with GPS Check-in/Check-out (elite) | OK | |
| 14 | 133 Attendance Disputes, Missed Punches & Approval (elite) | 033 Class-wise daily student attendance (light) | OK | |
| 15 | 134 Attendance-to-Payroll Reconciliation (growth) | 119 Staff HR & Payroll Management (elite) | OK | |
| 16 | 134 Attendance-to-Payroll Reconciliation (growth) | 033 Class-wise daily student attendance (light) | OK | |
| 17 | 081 Digital homework submission (elite) | 059 Homework and study-material access where school policy  (starter) | OK | |
| 18 | 139 Question Bank & Online Examination Engine (elite) | 040 Exam creation by academic year, class and exam type (light) | OK | |
| 19 | 140 Assignment Plagiarism and Similarity Review (growth) | 081 Digital homework submission (elite) | OK | |
| 20 | 148 Automated Fee Reminders & Collection Campaigns (elite) | 053 Full/partial payments, concessions and outstanding bala (light) | OK | |
| 21 | 149 Accounting Ledger, Expense Approval & Bank Reconciliati (growth) | 053 Full/partial payments, concessions and outstanding bala (light) | OK | |
| 22 | 157 Advanced Tenant Storage Billing, Reconciliation & Lifec (elite) | 084 Per-school storage quotas (light) | OK | |
| 23 | 153 Predictive Attendance & Dropout Risk Indicators (growth) | 033 Class-wise daily student attendance (light) | OK | |
| 24 | 154 AI Academic Intervention Suggestions with Teacher Revie (growth) | 153 Predictive Attendance & Dropout Risk Indicators (growth) | OK | |
| 25 | 078 Approved WhatsApp notification integration (elite) | 060 Messages and communication workflow with permissions an (elite) | OK | |
| 26 | 150 Parent Mobile Push Notifications & Acknowledgements (elite) | 060 Messages and communication workflow with permissions an (elite) | OK | |
| 27 | 137 Book Reservation, Renewal & Waiting List (elite) | 111 Library Management System (elite) | OK | |
| 28 | 136 Digital Library, E-Books & Access Licensing (growth) | 111 Library Management System (elite) | OK | |
