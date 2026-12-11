# Phase 08 audit: Notifications and communication (077-084)

Before: school mode has push reminders (untouched). Tuition/coaching had only a manual "reminder sent" counter. No worklist, no consent, no delivery log.

| ID | Requirement | Status now |
|----|-------------|-----------|
| 077 | Upcoming fee due reminders | Complete: worklist item with ready message, N days before due (default 3) |
| 078 | Overdue payment reminders | Complete: one per student with the total and oldest due date, repeated every N days (default 7) |
| 079 | Pause confirmation | Complete: for pauses/leaves that took effect in the last 4 days |
| 080 | Resume confirmation | Complete: same, on the resume date |
| 081 | Academic promotion notification | Complete: promote, repeat, graduate, transfer (not-continuing sends nothing) |
| 082 | Session renewal reminders | Complete: owner task when a session ends within N days and no next session exists |
| 083 | Long-term paused follow-up | Complete: owner task for a pause open longer than N days (default 30), repeated each period |
| 084 | Channels and preferences | Complete for in-app worklist, WhatsApp link, SMS link, copy; per-kind switches, timing, per-guardian opt-out. Email to guardians and paid WhatsApp/SMS APIs are NOT connected (no guardian email is stored and no paid service is activated) |

Rules from the PDF: consent and opt-out respected (opted-out guardians get nothing, existing items dismissed, sending is refused); deduplication by fixed IDs (refresh never doubles an item); delivery log (who, when, how); no misleading reminders (zero balance, waived, inactive/archived, currently paused, and charges inside a suspended pause are all left out; a pending reminder is cleared if the fee is paid before it is sent); paid channels not activated.
Counts: 8 requirements: 0 before, 8 now (084 partial in the sense that email and paid APIs are not connected). Blocked: 0.
New server-only collection: notifications. New functions: tuitionNotifyList/Refresh/Mark/PrefsGet/PrefsSave/Consent/OptedOut and scheduled notifyDaily08 (08:00 IST); gateway redeployed. No messages are sent by the server.
