# Phase 06 audit: Student 360 profile and history (057-068)

| ID | Requirement | Before | Now |
|----|-------------|--------|-----|
| 057 | Permanent unique student identity | Complete (ST-id never changes; promotion/transfer keep it) | Complete. Profile shows the ID and warns about a same-name, same-guardian-phone double entry |
| 058 | Complete activity timeline | Partial (separate lifecycle, promotion, payment records) | Complete. One timeline with date, recorded date, actor, details |
| 059 | Academic enrollment history | Complete (Phase 3) | Shown on Academics tab |
| 060 | Class, batch, subject history | Complete (Phase 4 records) | Shown with names and "joined as" |
| 061 | Attendance history | Partial (batch view only) | Complete: percentage, by month, latest days (excused not counted against) |
| 062 | Exam and performance history | Partial (coaching marks only) | Complete for coaching; tuition has no exams module so shows none |
| 063 | Fee and payment history | Complete (Phase 5 statement) | Fees tab; owner only |
| 064 | Pause, resume, withdrawal history | Complete (Phase 2) | History tab |
| 065 | Teacher observations, private notes | Not started | Complete: observation (owner + batch teachers), private (owner only), hide keeps record |
| 066 | Guardian communication history | Partial (reminder count only) | Complete: contact log + reminder count (owner only) |
| 067 | Documents and certificates | Not started | Complete: register of documents received (no ID numbers; no file upload), numbered certificates kept as issued |
| 068 | Downloadable history PDF | Not started | Complete: Reports tab, print / save as PDF; teacher version leaves out money, contacts, documents, private notes |

Counts: 12 requirements. Before: 4 complete, 5 partial, 3 not started. Now: 12 complete. Blocked: 0.

New server-only collections: studentNotes, studentComms, studentDocs, certificates (no browser rules, rules budget unchanged).
New functions: tuitionStudent360Get, tuitionStudentFind, tuitionStudentNoteAdd, tuitionStudentNoteHide, tuitionStudentCommAdd, tuitionStudentDocSave, tuitionCertificateIssue; gateway redeployed.
Not touched: school (/app) mode, money, production migration.
