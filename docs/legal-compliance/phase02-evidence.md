# Legal & Compliance — Mark 01 · Phase 02 · Contact and support (evidence)

## What was built
- **LC-004 Contact page** (`public/site/contact.html`, draft until the seven pages are approved):
  - real form with: full name, email, optional mobile, institution, role, 12 topics, subject, message, optional attachment, an unticked privacy box and a hidden spam trap;
  - a "which topic" guide, 6 support FAQs, call/email card, billing and grievance card;
  - no support hours or reply times are promised (they wait for the owner's approval);
  - `?topic=demo` (or any topic key) preselects the topic.
- **LC-005 Intake** (`functions/support-enquiry.js`, `publicEnquiry` HTTP POST):
  - only accepts calls from azizschoolmanagementsystem.com;
  - checks every field on the server and gives a reference `AZ-YYMMDD-XXXXX`;
  - a retried submit with the same form key returns the same reference;
  - limits: 5 an hour and 15 a day from one place, 5 a day per email (the IP address itself is not stored, only a daily hash);
  - attachment: PDF/PNG/JPG, at most 2 MB, type checked by content, PDFs with scripts or embedded files refused, stored privately in Storage;
  - a receipt email to the customer and a notice to the support mailbox;
  - the reference is shown only after the server saved the message.
- **LC-006 Ticket work** (`adminEnquiries`, Super Admin › Legal & Compliance › Enquiries):
  - statuses: open, assigned, waiting, resolved, closed (only allowed moves);
  - assignment to the Super Admin or active support staff;
  - internal notes (never emailed) and replies to the customer (emailed and shown as "customer sees this"); a reply that asks for an OTP, CVV, UPI PIN or password is refused;
  - internal response targets (default and per topic) with Overdue marks;
  - redacted CSV export: initials and masked email only, no message text, and spreadsheet formulas neutralised;
  - privacy requests are visible only to the Super Admin and staff with the privacy permission.
- **Mail retry:** every email goes through `supportMailOutbox`; failures are retried by `enquiryMailRetry` every 30 minutes, up to 5 tries, and each result is written in the enquiry timeline.
- **The old live contact form keeps working** (it opens the email app) until the new page is published.

## Tests
- `tests/support-enquiry.test.mjs`: 7/7, including the emulator run. It covers:
  - intake, same-key dedupe, honeypot and too-fast refusal, the throttle (the 6th message in an hour is refused);
  - attachment stored privately, first email failing and then retried successfully;
  - staff without support rights refused; privacy requests hidden from support-only staff;
  - assignment to a non-support person refused, a reply asking for an OTP refused, status-move rules, reply after close refused;
  - targets set only by the Super Admin, Overdue shown, redacted export;
  - browsers get 403 on all four collections.
- Browser simulation (`ui-lc2`): 16/16, covering:
  - the empty form shows errors next to the fields, a correct form shows the reference;
  - the admin side: list, open, assign, note, reply, resolve, CSV, targets, and no reason box.
- The old live contact form still opens the email app.
- Full suite: the same 158 old failures, no new failure.

## Gaps
- The attachment check is not an antivirus scan. Files stay private and only the platform team downloads them.
- The live check is still to do: after the deploy, and after the new contact page is published.
