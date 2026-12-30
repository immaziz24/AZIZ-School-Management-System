# LC-013 — Retention matrix (Mark 02 · Phase 04) — DRAFT for owner approval

Built from owner decision 7 (24 Dec 2026: export within 30 days after a plan ends, deletion 365 days after archive, billing records
kept 8 years), the retention settings already in the Super Admin (selfies, visitor logs, messages, archived schools) and the legal
review (`phase04-legal-review.md`: logs kept at least one year, erasure told 48 hours before). **The automatic deletion job stays
OFF until the owner approves this matrix in Super Admin › Privacy › Retention and switches it on.** Dry runs work now.

| Record | Kept for | Who decides | What happens at the end | Automatic? |
|---|---|---|---|---|
| Staff attendance selfies (`staffSelfies`) | Setting, default 365 days (minimum 365) | AZIZ retention setting | Announced to the school 48 h before, moved to the restore bin for 30 days, then removed | Yes, when switched on |
| Visitor logs (`visitors`) | Setting, default 365 days (minimum 365) | AZIZ retention setting | Same as above | Yes, when switched on |
| Messages (`messages`) | Setting, default 730 days | AZIZ retention setting | Same as above | Yes, when switched on |
| Archived school (whole school) | Setting, default 365 days after archive | Owner decision 7 | Listed as "ready for review" only; a person decides; never deleted by the job | No |
| Fees, receipts, invoices, refunds, payroll | 8 years | Owner decision 7 (law on accounts) | Never deleted by the job | No |
| Audit trails, sign-in history, access logs | At least 1 year; kept with the account | Legal review point 6 | Never deleted by the job | No |
| Student, staff, attendance, marks | While the school uses AZIZ; then 30 days to export, deleted 365 days after archive | The school (Data Fiduciary) + owner decision 7 | Handled with the school's archive | No |
| A person's own AZIZ account | Until they ask to delete it | The person | Deletion request in the Account Centre (school records stay with the school) | No (request) |
| Support enquiries | 3 years (proposed) | Owner — **to approve** | — | No |
| Backups | Rolling nightly copies (Backup tools) | Existing backup policy | Removed by the backup rotation | Existing |

**Legal holds:** a school with an active legal hold is skipped by every dry run and deletion run.
**Restore:** anything the job removes sits in `schools/{id}/retentionBin` for 30 days and can be put back by a Super Admin.
**Evidence:** every run (dry or real) is saved in `platformRetentionRuns` with counts per school and record type.
