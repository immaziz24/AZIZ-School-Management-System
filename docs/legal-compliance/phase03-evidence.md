# Legal & Compliance — Mark 01 · Phase 03 · About and trust (evidence)

## What was built
- **LC-007 About page** (`public/site/about.html`, draft until the seven pages are approved). It covers all 24 required topics:
  - introduction, founder and proprietor, mission, vision, technology philosophy, problems solved;
  - schools, tuition teachers and coaching centres;
  - seven role cards: owner, principal, teacher, parent, student, visitor, AZIZ team;
  - admissions and academics, attendance and reporting, finance, school websites;
  - security and privacy, AZIZ One, the connected web and phone, support, product development;
  - demo and contact calls to action.
  - It has a table of contents with anchors and no invented numbers, dates, awards or testimonials.
- **LC-008 AZIZ One status:** every "AZIZ One" badge reads `appStatus` from the published business record (Coming soon / Beta testing / Available on Google Play). The store link appears only when the status is "available" and the link is a play.google.com address; the server refuses any other store link.
- **LC-009 Trust:**
  - security page: "designed to stop" in place of "never"; backups "on a schedule" in place of "recovery drills are part of our routine"; deletion wording points to the privacy policy;
  - an automated scan of all 11 public pages refuses customer counts, testimonials, awards, certifications, uptime promises and absolute security claims;
  - canonical address, public route, no sign-in code and every internal link and anchor are checked.
- **Admin fixes:**
  - the page title now says "Legal & Compliance" (it said Dashboard);
  - a confirmed mailbox shows its date instead of the code box;
  - the export date boxes sit in one row.

## Tests
- `tests/legal-about.test.mjs`: 5/5.
- AZIZ One status simulation: 5/5, including a refused javascript: link.
- Details refresh: 3/3.
- Admin screens: 15/15 and 16/16.
- Emulator tests: 13/13.
- Full suite: the same 158 old failures, no new failure.
