# Mark 02 Phases 05 and 06 — terms, commercial decisions and policy acceptance (Batch 111, 30 Dec 2026)

Nothing in this batch is published. The website keeps its current fixed pages until the owner publishes a version in
Super Admin › Legal & Compliance › Policies & versions, after a lawyer's review.

## LC-014 Role-specific terms (draft)
- `functions/policy-drafts.js` → `DRAFTS.terms`: 33 sections covering the 63 topics of PDF Part 05, each tagged for whom it is:
  everyone, every owner, school owner, coaching owner, tuition teacher, staff, parent, student.
- Students never get billing, renewal, failed-payment, cancellation or plan sections (test `lc0506-policies.test.mjs`).
- Statutory rights kept: consumer commission, "nothing here limits rights ... that cannot be limited".
- Business identity is filled in from the published identity record ({{proprietor}}, {{addressText}} ...), so one change reaches every policy.

## LC-015 Owner approval matrix
- `APPROVALS` in `policy-drafts.js`, shown in Policies & versions › "Owner decisions the terms use".
- 11 approved (24 Dec 2026), 2 open: **grace period days** and **which tuition / coaching plans are free and their limits**.
- Open items stay in the draft as `[OPEN: ...]`; the server refuses to publish a draft with any open item (no silent no-refund or grace choice).

## LC-016 Institution data-processing schedule (draft)
- `DRAFTS.dps`: 11 sections. Institution = Data Fiduciary for student, parent and staff records; AZIZ = Data Processor for them and
  Data Fiduciary for its own accounts, billing, support and enquiries. Children, purposes, security, sub-processors
  (Google Cloud/Firebase in asia-south1 — confirmed from the live database settings —, Resend, Razorpay, Hostinger), breach help,
  requests, retention and exit.
- Carries `[OPEN: a lawyer reviews this schedule before it is published]`, so it cannot be published before that.

## LC-017 Versions, fingerprint, rollback
- `functions/policies.js`, callable `adminPolicy` (list, get, saveDraft, diff, publish, rollback, versions, acceptance, migrate).
- Published version: `policyVersions/{type}__en__v{n}`, created once (`tx.create`), never updated or deleted; SHA-256 of the exact wording;
  locale, effective date, publisher, change kind, acceptance key, `rollbackOf`.
- Publishing needs the owner approval tick (never pre-ticked), a choice of "small correction" or "important change", and a date;
  an important change to the Terms, Refund policy or DPS needs ≥ 30 days' notice; at most 120 days ahead.
- Rollback publishes the old wording as a new version (`rollbackOf`), after checking the old fingerprint.
- Draft saves carry a revision number; a second tab with an older revision is refused. Two publishers at once: the second is refused.
- Public pages (`site.js`, `publicPolicy`) show the version in force, its number, date and fingerprint, a contents list, "For ..." notes
  per role, and "Version N takes effect on ... Read it now" for a waiting version. With nothing published they stay unchanged.

## LC-018 Acceptance ledger
- `policyAcceptances/{id}`: user, email, workspace, policy, acceptance key, action, kind (contract / notice / optional / guardian),
  capacity (institution / personal / guardian), method, source (web / android), server timestamp. Created once, never changed.
- Written by: the owner agreement (`acceptSchoolConsent`), own-account acceptance (`acceptPolicies`), optional choices (`consentSave`:
  consent and withdraw, both recorded), the DPS and guardian authorisation (`accountData` action `policyAccept`).
- Super Admin › Legal & Compliance › Acceptance records: counts by policy, version, action, capacity and method; latest 30 (emails masked).

## LC-019 Role handling
- Owner (school, coaching, tuition): accepts the Terms for the institution and, once published, the DPS.
- Staff: accept the Terms for their own account only; never asked for the institution contract.
- Parent: authorises the child's account per school (parent link checked; student links refused), separate from marketing.
- Student-only account: asked for nothing; the server refuses student acceptance with a clear message.

## LC-020 Migration and renewed acceptance
- Older acceptances stay where they are. "Count older records" (dry run) and "Copy them into the ledger" copy them as `migrated`; a second run copies nothing.
- Acceptance keys: a small correction keeps the key in force (nobody asked again); only an important change gets a new key (`terms-vN`),
  and only from its effective date. `syncLegal()` keeps `LEGAL_VERSIONS` on the key in force for registration, the owner agreement,
  activation checks, the consent list and the Account Centre.
- Stale tabs: the acceptance key or draft revision is checked on the server; a mismatch asks to reload. Retries (double click, second tab,
  app retry) reuse the same ledger id.
- **Offline Android: blocked.** There is no Android project in the repository (ACC158). The server side is ready (`source: 'android'`,
  idempotent ids, online-only acceptance); the app check waits for the Android project.

## Tests
- `tests/lc0506-policies.test.mjs` (6 tests, no emulator) and `tests/lc0506-policies.emulator.test.mjs` (4 tests, emulator): pass.
- Full non-emulator run: no new failures. Full emulator run: one other failure (`school-finance-b2-emulator`), which also fails on the code before this batch.
- Browser check (synthetic data): every Policies tab, owner tick never pre-ticked, refusal shown, publish call carries draft revision,
  fingerprint and expected latest version, rollback form, migration buttons; public Terms page renders the version, contents list,
  waiting-version notice and the DPS section with no leftover {{...}}.

## Live checks after deploy (to mark verified)
1. Policies & versions shows 5 policies, Terms with 3 open items, DPS with 1.
2. Edit draft › Save draft → "Saved as revision 1".
3. Publish without the tick → refused; with open items → refused.
4. Acceptance records › Count older records → numbers shown, nothing changed.
5. Account Centre as an ABCD parent → "For your places" › Authorise → recorded.

## Live checks done on 30 Dec 2026 (10:36–10:45 IST, by Claude in the Super Admin panel)
1. Policies & versions: 5 policies; Terms 33 sections, 3 open items; DPS 11 sections, 1 open item. **Pass.**
2. Edit draft › Save draft: "Saved as revision 1. Fingerprint 9b107ae93999. Nothing is published." **Pass.**
3. Publish without the owner tick: refused, nothing published (owner box left unticked; not ticked for the owner). **Pass**, but the
   message read "NaN" when no date was chosen → fixed in Batch 112 (plain-words message, no empty date sent).
4. Preview by role: student, parent and staff see 20 of 33 sections and no billing, renewal, failed-payment or cancellation section;
   owners see 29. **Pass.**
5. Acceptance records: dry run found 16 older records; copy made 16 ledger records; a second dry run: 16 already copied, 0 to copy;
   originals unchanged. **Pass.**
6. Public /terms: still the fixed page (16 headings); `publicPolicy?type=terms` returns current null, upcoming null (no draft leaks). **Pass.**
7. Account Centre (Super Admin account): own-account acceptance on the old key 2026-11-1; no "For your places" card while the DPS is unpublished. **Pass.**
Still open: a parent's guardian authorisation on the live site (needs a parent sign-in; covered by the emulator test).

## 30 Dec 2026, 10:50 IST: owner decisions written in
- Grace period 7 days; tuition and coaching plans free (everything the account shows, within its limits).
- Live Terms draft saved as revision 2 (fingerprint 9a48ae622987) through the editor: Publish screen shows "No open items". Not published.
- The data-processing schedule still has one open item: the lawyer's review.
