# LC-011 — Legal review for privacy and data protection (Mark 02 · Phase 04)

Review date: **30 December 2026**. Reviewer: Claude (engineering), for the proprietor's decision. **This is not legal advice.**
A lawyer should confirm it before the Privacy Policy is published. Every point says which source it came from and whether that
source is official (Government) or secondary (a law firm or commentator). Secondary points must be checked against the Gazette
text of the DPDP Rules, 2025 before publication.

## 1. What law applies, and from when

| Law | Status on 30 Dec 2026 | Source | Kind |
|---|---|---|---|
| Digital Personal Data Protection Act, 2023 | Enacted 11 Aug 2023. | PIB backgrounder, 17 Nov 2025 (pib.gov.in, PRID 2190655) | Official |
| Digital Personal Data Protection Rules, 2025 | Notified 13/14 Nov 2025 (G.S.R. in the Gazette); an 18-month phased compliance period. | PIB backgrounder, 17 Nov 2025 | Official |
| — Rules 1, 2, 17–21 (Data Protection Board) | In force on publication (Nov 2025). | SCC Online summary of the Rules; scrut.io guide (Dec 2026) | Secondary |
| — Rule 4 (Consent Managers) | One year after publication (mid-Nov 2026). | scrut.io; xdqlabs (Nov 2026) | Secondary |
| — Rules 3, 5–16, 22, 23 (notice, consent, security, breach, retention, children, rights) | **18 months after publication: about 13 May 2027.** | SCC Online; consently.in; ekfrazo (23 Nov 2026) | Secondary |
| Proposal to shorten 18 to 12 months | Discussed with industry in Jan 2026; **no notification found** up to Nov–Dec 2026, so May 2027 still stands. | Chambers (Jan 2026); scrut.io (Dec 2026); foctta (Sep 2026) | Secondary |
| Removal of Difficulties Order, 2026 (S.O. 5458(E), 5 Oct 2026) | Wording fixes in sections 9(1) and 10(2)(c)(ii); dates unchanged. | consentplix tracker | Secondary — check the Gazette |
| IT Act 2000 + SPDI Rules 2011 | Still apply until the DPDP provisions that replace them start. | Legal500 summary (Nov 2025) | Secondary |
| Consumer Protection Act 2019 + Consumer Protection (E-Commerce) Rules 2020, rule 4(5) | In force. Grievance officer acknowledges a complaint **within 48 hours** and redresses it **within one month**. | Ministry of Consumer Affairs answer (fcainfoweb.nic.in, 2021 LS 1317); Lok Sabha answer (eparlib.nic.in) | Official |

**Obligations already in force today:** the Consumer Protection E-Commerce rule (48 hours / one month), the IT Act and SPDI Rules,
and the Board provisions. **Obligations that start about 13 May 2027:** the DPDP notice, consent, security, breach, retention,
children's data and rights duties. AZIZ builds for the stricter of the two now, so nothing has to change in May 2027.

## 2. Points that change how AZIZ is built

| # | Point | Where it comes from | What AZIZ does (this batch) |
|---|---|---|---|
| 1 | People can ask to access, correct, update and erase their data, and can nominate someone. | PIB backgrounder (official) | Account Centre requests (access, correction, deletion, complaint) already exist; this batch adds a **parent/guardian request for their child**. |
| 2 | Rights requests and grievances must be answered within a published period of **not more than 90 days** (Rule 14(3)). | Bar & Bench (Rana & Co.), EY, dpdpa.com | Each request keeps the **90-day legal limit** next to AZIZ's own target. |
| 3 | Complaints acknowledged within **48 hours**, redressed within **one month** (E-Commerce Rules 4(5), in force). | Ministry of Consumer Affairs (official) | AZIZ's own target stays **30 days** (owner decision 11); a request not acknowledged within 48 hours is flagged as **late to acknowledge**. |
| 4 | A child's data needs **verifiable consent of a parent or guardian** (s.9, Rule 10). Tracking and behavioural monitoring of children is barred, except under the Fourth Schedule. | PIB (official); Chambers; ELP | AZIZ does no advertising or tracking of children. The school, not AZIZ, deals with the family. A parent's request is checked against the school's active **parent link** before it is accepted. |
| 5 | **Fourth Schedule:** educational institutions are exempt from 9(1) and 9(3) only for tracking or behavioural monitoring for their **educational activities** or the **safety of enrolled children** (for example attendance). | Chambers; dpdpa.com; ELP | Recorded in the data list: student attendance is "for the school's educational activities"; no other use. |
| 6 | Data logs kept for **at least one year** (Rule 6/8). | SCC Online | The deletion job never touches audit or sign-in logs. Visitor logs and staff selfies cannot be set below 1 year in the matrix. |
| 7 | Data erased when its purpose ends unless the law says keep it; where erasure is due to a time limit, tell the person **48 hours before** (Rule 8). | SCC Online | The deletion job announces each deletion to the school **48 hours** first, then moves records to a **30-day restore bin**, then removes them. |
| 8 | Breach: tell affected people without delay; detailed report to the Board within **72 hours** (Rule 7). | PIB (official, "without delay"); EY, Grant Thornton (72 hours) | Out of scope for Phase 04; listed for Phase 13 (LC-046). |
| 9 | School as **Data Fiduciary**, AZIZ as **Data Processor** for school-held records (students, attendance, marks, fees). | dpdpa.com education guide | Requests about school records are marked **"handled with the school"** and the school is told in its AZIZ inbox. AZIZ's own account, sign-in and billing data are AZIZ's. |

## 3. Things AZIZ must NOT claim (from this review)

- No "fully DPDP compliant" or "certified" claims: the main DPDP duties are not enforceable until about May 2027, and no audit has been done.
- No promise that a deletion happens instantly: kept records (fees, invoices for 8 years, audit trail) stay by law and owner decision 7.
- Do not say biometric data is stored by AZIZ: device unlock (fingerprint / face) stays on the phone; AZIZ keeps only a passkey public key.

## 4. Open questions for a lawyer (before publication)

1. Confirm the commencement dates against the Gazette text (G.S.R. of 13 Nov 2025) and that no amendment was notified after Nov 2026.
2. Confirm AZIZ is a Data Processor (not a joint fiduciary) for school-held records, and draft the institution data-processing schedule (LC-016).
3. Confirm whether AZIZ, as a SaaS provider, is an "e-commerce entity" under the E-Commerce Rules (AZIZ follows the 48 hours / one month rule anyway).
4. Confirm the retention periods in the matrix (`phase04-retention-matrix.md`), especially 8 years for billing records.

## Sources (as found on 30 Dec 2026)

- PIB, "DPDP Rules, 2025 Notified" backgrounder, 17 Nov 2025 — https://pib.gov.in/PressReleasePage.aspx?PRID=2190655 (official)
- Ministry of Consumer Affairs, Lok Sabha answer 1317 (2021) — https://fcainfoweb.nic.in/PMS/writereaddata/2021_LS_B_1317.pdf (official)
- Lok Sabha answer AU2383 — https://eparlib.nic.in/bitstream/123456789/1468044/1/AU2383.pdf (official)
- SCC Online, "Digital Personal Data Protection Rules 2025" — https://www.scconline.com/blog/?p=371058
- Bar & Bench (S.S. Rana & Co.), final DPDP Rules — https://www.barandbench.com/amp/story/law-firms/view-point/meity-notifies-final-digital-personal-data-protection-rules-2025
- EY India, DPDP Act and Rules POV — https://www.ey.com/content/dam/ey-unified-site/ey-com/en-in/pdf/2025/11/ey-india-dpdp-act-2023-and-rules-2025-pov.pdf
- Chambers, schools and coaching centres and children's data — https://chambers.com/articles/schools-coaching-centres-platforms-processing-children-s-data-are-you-compliant
- Chambers, MeitY plan to shorten the timeline — https://chambers.com/articles/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs
- scrut.io, DPDP Rules 2026 guide — https://www.scrut.io/post/dpdp-rules
- ekfrazo, enforcement dates — https://ekfrazo.com/resources/blogs/is-dpdp-act-in-force-enforcement-date/
- consentplix, MeitY orders tracker — https://www.consentplix.com/dpdp-act/meity-rules-and-amendments
- dpdpa.com, education sector guide — https://www.dpdpa.com/blogs/dpdpa_education_sector_schools_colleges_universities_guide.html
