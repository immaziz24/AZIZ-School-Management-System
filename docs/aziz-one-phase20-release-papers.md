# AZIZ One, Mark 5, Phase 20: release papers (website side)

Drafts for the owner to read and decide. Nothing here is published. Not legal advice; have a lawyer read the privacy policy before Google Play.

## ECO289: Privacy policy points and Google Play data-safety answers (draft)
What AZIZ One collects, from what the system actually stores:
1. Name, phone number and email of the account holder, to sign in and to be found by exact AZIZ ID only.
2. Teacher profile: name, AZIZ ID, verification status, workplaces (shown only with the teacher's consent).
3. Attendance check-ins: time, and location only at the moment of check-in when the school uses QR with location.
4. Earnings statements (private to the teacher and the workplace that pays).
5. Push notification token, to send notices.
Shared publicly: only name, AZIZ ID, verification status through a link or QR the teacher creates; it expires and can be cancelled.
Not sold, not used for advertising. A teacher can withdraw consent, cancel links and ask for the account to be closed.
Data-safety form answers: data is encrypted in transit; users can request deletion; location is collected only on check-in and is not shared; no data sold.
Open for the owner: the retention period for each kind of record (the platform retention setting exists) and a support email address.

## ECO291: Account recovery and support information (checks)
- Forgot password: the sign-in page has a "Forgot password?" button that sends a reset email. Check it on the live site.
- Support contact: the owner decides the support email and phone number; they must appear on the privacy policy page and the Play listing.
- Support asking for identity: support staff see a workspace only through a time-limited access grant the owner gives (adminSupportView). They never ask for a password.

## ECO294: Production configuration check (no secrets)
Super Admin, "Teachers, IDs and release", Release checks tab. It lists which settings exist and which secrets are set or missing, never their values, and shows whether the production migration switch is on. Run it before every release and fix anything marked missing.
