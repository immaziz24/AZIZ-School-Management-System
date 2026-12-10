# AZIZ One, Mark 5: privacy policy and support contact, final text (ECO289, ECO291)

Supersedes the draft and "owner supplies" notes in `aziz-one-phase20-release-papers.md` and `aziz-one-phase19-20-closeout.md`.

## Support contact
Support email: support@azizschoolmanagementsystem.com (the mailbox created on Hostinger). It is in the privacy page text and footer and is the contact for Google Play. A support phone number is optional for Google Play and is not published; none is invented.

## Privacy policy
Live text: `public/site/privacy.html`, served at /privacy. It lists what is collected, why, who can see it, retention (365, 365, 730, 365 days), security, user choices and children. Tested by `tests/mark5-privacy.test.mjs`. Data location checked: the Firestore database is in asia-south1 (Mumbai).

## Google Play data-safety answers
- Data collected: name, email, phone number, approximate and precise location at attendance check-in only, photos (attendance selfie, only when a school uses it), user content (school records), device or other ID (notification token).
- Data shared with third parties: none sold; processors only (Google Firebase, the email sender Resend).
- Encrypted in transit: yes. Users can request deletion: yes, by email to support@azizschoolmanagementsystem.com.

## What is still honest to say is not done
- Automatic deletion of records older than the retention periods is not built. The policy says these are limits we have set, and that anyone can ask for earlier removal; it does not promise automatic deletion. Build the job before the policy is changed to promise it.
- A lawyer has not read the policy. The page is real text, not legal advice.
- The footer of the other public pages (home, pricing, about, features, security, contact, terms) still shows a sample address, a sample email and a sample phone number. Change them before public launch.
