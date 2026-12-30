'use strict';
// Legal & Compliance Mark 02 Phase 05 (LC-014 and LC-016): the built-in first drafts of the Terms and Conditions and the
// Institution data-processing schedule. They are DRAFTS. Nothing here is shown on the website: the owner edits them in
// Super Admin > Legal & Compliance > Policies and publishes a version only after approving it (LC-017).
// Every commercial figure comes from owner-decisions.md (24 Dec 2026). Anything the owner has not decided is written as
// [OPEN: ...]; the server refuses to publish a version that still has an [OPEN: ...] item, so no term is chosen silently.
// {{displayName}}, {{proprietor}}, {{addressText}}, {{supportEmail}}, {{phoneDisplay}} and {{website}} are filled in from the
// published business identity when the page is shown, so a change of address or phone reaches every policy at once.
// Who a section is for: all, institution (every owner), school-owner, coaching-owner, tuition-teacher, staff, parent, student.

const s = (id, title, audiences, body) => ({ id, title, audiences, body: body.trim() });

const TERMS = [
  s('intro', 'Introduction and acceptance', ['all'], `
These terms are an agreement between {{displayName}}, a proprietorship of {{proprietor}}, {{addressText}} ("AZIZ", "we"), and the school, coaching centre, tuition teacher or person who uses the AZIZ service ("you").

- A school, coaching centre or tuition teacher accepts these terms through an authorised adult when registering or when a new version needs accepting. That acceptance binds the institution.
- Staff accept the parts written for staff when they first use their AZIZ account.
- Parents and guardians use AZIZ because their child's institution uses it; they read the parts for parents and the Privacy Policy.
- A student is never asked to accept billing or institution terms. The institution and the parent or guardian are responsible for a student's account.

The Privacy Policy, the Refund and Cancellation Policy and the Digital Service Delivery Policy form part of these terms. Each section below says whom it is for.`),
  s('definitions', 'Definitions', ['all'], `
- "Service": the AZIZ School Management System website, web app, school websites built with it and the AZIZ One Android app.
- "Institution": a school, coaching centre or tuition teacher that registers with AZIZ.
- "Owner": the adult who registers the institution and controls its AZIZ workspace.
- "Workspace": an institution's own area in AZIZ, with its own records and settings.
- "Staff": principals, teachers, accountants, office staff and other people the institution adds.
- "Parent" includes a legal guardian.
- "Plan": the paid subscription or free arrangement shown on the pricing page or in a quotation.
- "Setup fee": the one-time onboarding fee for a paid plan.`),
  s('identity', 'Who we are', ['all'], `
AZIZ is run by {{proprietor}} as a sole proprietorship from {{addressText}}. Contact: {{supportEmail}} · {{phoneDisplay}} · {{website}}. These details are kept up to date in one place, so every AZIZ page shows the same identity.`),
  s('eligibility', 'Eligibility: who may use the service', ['all'], `
- An institution must be lawfully run and act through an adult (18 years or older) who has authority to bind it.
- Staff must be added by their institution.
- Parents get access when their child's institution links them.
- A child uses AZIZ only through an account the institution creates, with the knowledge of a parent or guardian.`),
  s('representatives', 'Authorised representatives of an institution', ['institution'], `
The owner confirms they may accept these terms for the institution. The owner may give other adults roles such as principal or accountant, but only the owner can accept terms, change the plan, pay AZIZ, change payment keys, take backups or close the workspace. If ownership has to move to another person, AZIZ support checks the request before changing it.`),
  s('owner-duties', 'School owner responsibilities', ['school-owner'], `
- Keep the school's details, staff list and roles correct, and remove access when someone leaves.
- Collect, use and keep student, parent and staff information lawfully, with any notices and consents the school needs. For that information the school decides why and how it is used; AZIZ processes it for the school (see the Institution data-processing schedule).
- Tell parents how the school uses AZIZ and answer their requests about school records.
- Make sure fees, receipts, marks and certificates the school issues through AZIZ are correct.`),
  s('staff-duties', 'Principal and staff responsibilities', ['staff'], `
- Use AZIZ only for your work at the institution that added you, and only within the role it gave you.
- Keep student and parent information confidential. Do not copy it out of AZIZ except as your institution allows.
- Enter attendance, marks, fees and other records truthfully.
- Your access ends when the institution removes you. Records you created belong to the institution and stay with it.`),
  s('family', 'Student and parent accounts', ['parent', 'student'], `
- A parent sees only their own child's records, as the institution allows.
- A student sees their own timetable, homework, marks and notices as the institution allows. Students do not see fee or payroll details.
- Questions about a child's records, fees or marks go to the institution first. Privacy requests can also be sent from the Account Centre.
- Students do not accept billing terms and are not charged by AZIZ.`),
  s('tuition', 'Tuition teacher accounts', ['tuition-teacher'], `
A tuition teacher registers as their own institution and is its owner. The owner sections of these terms apply.

- The tuition plan is free. Every feature a tuition account shows is free of charge; no card is needed and the plan has no end date.
- It works within the limits shown in the account, such as the number of active students, batches, teachers and storage.
- Features that are not part of the free plan (for example the student and parent portal, online fee payments, payroll, a custom website or domain) are not shown and are not charged.`),
  s('coaching', 'Coaching centre accounts', ['coaching-owner'], `
A coaching centre registers as its own institution through its owner. The owner sections of these terms apply, including the duties listed for a school owner, for the centre's students, parents and staff.

- The coaching plan is free. Every feature a coaching account shows is free of charge; no card is needed and the plan has no end date.
- It works within the limits shown in the account, such as the number of active students, batches, teachers and storage.
- Features that are not part of the free plan (for example the student and parent portal, online fee payments, payroll, a custom website or domain) are not shown and are not charged.`),
  s('registration', 'Account registration', ['all'], `
Give true and complete details when registering, and keep them current. AZIZ may ask for proof that a person is authorised to act for an institution before switching on payments, domains or ownership changes.`),
  s('security', 'Account security, passwords and sign-in', ['all'], `
- Keep your password, app PIN and sign-in codes secret. AZIZ never asks for them by phone, email or chat.
- Use the sign-in methods AZIZ offers (password, email codes, passkeys, the two-step app). Fingerprint or face unlock on a phone stays on that phone; nothing biometric reaches AZIZ.
- Tell AZIZ at once if you think your account is being misused. You can sign out other devices from the Account Centre.`),
  s('roles', 'Roles, permissions and workspace access', ['all'], `
Each person sees only what their role in a workspace allows. The owner sets staff roles; some areas (backups, plan and billing, people and roles, role permissions and payment keys) are for the owner only. AZIZ support staff can open a workspace only for support work, and that access is recorded.`),
  s('plans', 'Subscription plans, free trial and free plans', ['institution'], `
- Plans, features and prices are those shown on the pricing page or in the quotation at the time you pay.
- New institutions get a 30-day free trial with no card needed. At the end of the trial, choose a paid plan to continue; otherwise the account becomes read-only and its data is kept as the Privacy Policy explains.
- Any free plan works only within the limits shown for it.
- Custom prices agreed with an institution in writing apply only to that institution.
- Promotional discounts apply only as stated in the offer and the quotation.`),
  s('billing', 'Setup fee, billing periods and taxes', ['institution'], `
- Paid plans have a one-time setup fee and a subscription billed monthly, quarterly, half-yearly or yearly, paid in advance for each period.
- Prices are in Indian rupees. AZIZ is not registered for GST at present, so GST is not charged. If AZIZ becomes liable to charge GST, it will be added as the law requires and shown on the invoice.
- Each payment gets an invoice and a receipt in the app.`),
  s('renewals', 'Renewals, upgrades, downgrades and expiry', ['institution'], `
- A plan runs to the end of its paid period. Renewal is paid in advance.
- Automatic renewal happens only if the owner switches it on; Razorpay then charges the plan price at each renewal until the owner switches it off.
- Price increases are notified at least 30 days ahead and apply from the next renewal.
- An upgrade is charged as shown at checkout. A downgrade applies from the next renewal.
- When a plan expires and is not renewed, the account becomes read-only. Your data is not deleted because a plan expired, within the retention periods in the Privacy Policy.`),
  s('failed-payments', 'Failed payments and grace period', ['institution'], `
If a renewal payment fails or is not made, AZIZ tells the owner. A grace period of 7 days follows (or a longer period if AZIZ has agreed it in writing for your institution), during which the service continues. After that the account becomes read-only until payment, and may be suspended as described below.`),
  s('suspension', 'Suspension and termination', ['all'], `
- AZIZ may suspend an account for a serious breach of these terms (for example misuse, attacks on the service or unlawful content), or for non-payment after the grace period, after notice where reasonable. Suspension keeps the data.
- AZIZ may end the agreement for a serious breach that is not put right after notice.
- If AZIZ stops the service without any fault on your side, AZIZ refunds the unused part of any prepaid plan.`),
  s('cancellation', 'Cancellation and refunds', ['institution'], `
- The owner can cancel at any time from the app or by writing to AZIZ. The plan stays active until the end of the paid period and does not renew.
- Plan fees already paid are not refunded, except where AZIZ stops the service without your fault (unused part refunded) or where the law requires a refund.
- The setup fee is refunded in full if asked within 7 days of payment and the setup has not been used (no data imported, configured or entered, and no training held).
- Approved refunds are decided within 2 working days and started within 5 to 7 working days, to the original payment method; the bank may take 5 to 10 more working days.
- Full details are in the Refund and Cancellation Policy. Nothing here removes rights you have under consumer law.`),
  s('delivery', 'Digital service delivery and activation', ['institution'], `
AZIZ is delivered online; nothing physical is shipped. A paid plan is switched on right after payment, or within 24 hours at the latest. Onboarding starts within 2 working days and usually takes 3 to 10 working days. See the Digital Service Delivery Policy.`),
  s('websites', 'School websites, domains and storage', ['institution'], `
- A school website made with AZIZ shows the content the institution enters; the institution is responsible for it.
- A custom domain stays registered to whoever bought it. AZIZ connects it but does not own it.
- Storage, messages and other usage are limited as shown for the plan. AZIZ warns before a limit is reached.`),
  s('ip', 'Intellectual property and your content', ['all'], `
The AZIZ software, design and name belong to AZIZ. Institutions get a right to use the service during their plan. Content you upload (records, photos, documents, website text) stays yours or your institution's; you give AZIZ only the permission needed to store, show and back it up for you. Do not upload content you have no right to use.`),
  s('acceptable-use', 'Acceptable use and prohibited activities', ['all'], `
Do not use AZIZ to:
- break the law, harass anyone or store data you have no right to hold;
- send spam or unwanted bulk messages;
- upload harmful code, probe, attack or overload the service;
- get into another person's or institution's data, or get around access controls;
- copy, resell or rebuild the service.
AZIZ may remove content or suspend access that breaks this section, after notice where reasonable.`),
  s('privacy', 'Data protection responsibilities', ['all'], `
How AZIZ handles personal data is in the Privacy Policy. For the records of an institution's students, parents and staff, the institution decides why and how they are used and AZIZ processes them for it, under the Institution data-processing schedule. For AZIZ's own accounts, billing, support and website enquiries, AZIZ decides. Requests about your data can be made from the Account Centre.`),
  s('payments', 'Razorpay, third-party services and institution fees', ['all'], `
- Payments to AZIZ go through Razorpay. Card and bank details are handled by Razorpay, not stored by AZIZ. A payment counts only when Razorpay confirms it.
- An institution may connect its own Razorpay account to collect fees from parents. Those payments go straight to the institution: the institution is the merchant, sets its fees and handles its own refunds, receipts and taxes. AZIZ does not hold or move that money; it records the payment and makes the receipt. Questions about a fee paid to an institution go to that institution.
- Other services AZIZ connects to (for example email delivery and cloud hosting) follow their own terms; AZIZ chooses them with care.`),
  s('availability', 'Maintenance, availability, updates and beta features', ['all'], `
- AZIZ works to keep the service available, but it may stop for maintenance, internet or provider outages or reasons outside our control. Planned maintenance is announced where possible.
- Support is given by email and phone, Monday to Saturday, 10:00 AM to 6:00 PM India time, except public holidays.
- Features may be improved or changed. A feature marked beta or planned may change or stop and is offered as it is.`),
  s('app', 'AZIZ One mobile app', ['all'], `
The AZIZ One Android app uses the same account, roles and rules as the website. Download it only from the link on the AZIZ website. App PIN and fingerprint or face unlock stay on your phone.`),
  s('exit', 'Data export and account closure', ['institution'], `
- The owner can download the institution's records while the account is active and for 30 days after a paid plan ends.
- A closed institution's data is deleted 365 days after it is archived, except records the law needs kept. Billing records are kept for 8 years.
- A person can ask to delete their own account from the Account Centre; this never deletes the institution's records, fees or invoices.`),
  s('warranty', 'Warranty and limitation of liability', ['all'], `
The service is provided with reasonable care and skill. To the extent the law allows, AZIZ is not liable for indirect or consequential loss, lost profit, or loss caused by events outside our reasonable control, and our total liability for any claim is limited to the fees paid to AZIZ in the 12 months before the claim. Nothing here limits rights under the Consumer Protection Act, 2019 or any other law that cannot be limited.`),
  s('force-majeure', 'Events outside our control', ['all'], `
Neither side is responsible for a delay or failure caused by events outside its reasonable control, such as natural disasters, epidemics, war, government action, or widespread internet, power or provider failures. The affected side tells the other and works to resume as soon as it can.`),
  s('disputes', 'Complaints, disputes and applicable law', ['all'], `
- Write to us first. Complaints are acknowledged within 48 hours and resolved within 30 days. The grievance officer is {{proprietor}}, {{supportEmail}}, {{phoneDisplay}}.
- These terms are governed by the laws of India. Courts at Malda, West Bengal have jurisdiction.
- You keep your right to approach a consumer commission under the Consumer Protection Act, 2019, and any other rights the law gives you.`),
  s('changes', 'Changes to these terms', ['all'], `
AZIZ may update these terms. Every version is kept with its date. For an important change, AZIZ gives at least 30 days' notice in the app or by email and asks the people who need to accept it to accept again; small corrections that do not change anyone's rights are published without new acceptance.`),
  s('contact', 'Official contact', ['all'], `
{{displayName}} · {{addressText}} · {{supportEmail}} · {{phoneDisplay}}`),
];

const DPS = [
  s('purpose', 'What this schedule is', ['institution'], `
This schedule is part of the agreement between AZIZ and an institution (a school, coaching centre or tuition teacher). It says who decides what happens to personal data in AZIZ and what AZIZ must do when it handles that data for the institution. It follows the Digital Personal Data Protection Act, 2023 and its Rules. [OPEN: a lawyer reviews this schedule before it is published]`),
  s('roles', 'Who decides and who processes', ['institution'], `
- Student, parent, guardian and staff records an institution keeps in AZIZ: the institution decides why and how they are used (it is the Data Fiduciary). AZIZ processes them only for the institution (AZIZ is its Data Processor).
- AZIZ's own records (owner and user accounts, sign-in security, AZIZ billing and invoices, support tickets, website enquiries): AZIZ decides (AZIZ is the Data Fiduciary).
- Payments parents make to an institution through the institution's own Razorpay account: the institution and Razorpay handle those; AZIZ records the payment and the receipt for the institution.`),
  s('data', 'Data processed for the institution', ['institution'], `
- People: students, parents and guardians, staff, visitors.
- Kinds of data: names, contact details, class and admission details, attendance, marks and reports, homework, timetable, fees and receipts, payroll, certificates, documents and photos the institution uploads, staff check-in selfies and location (if the institution switches them on), visitor logs, messages and notices.
- Children's data is included. The institution is responsible for getting any consent from a parent or guardian that the law needs before a child's data is processed.`),
  s('instructions', 'AZIZ acts on the institution\'s instructions', ['institution'], `
AZIZ uses the institution's data only to run the service the institution chose, to keep it secure, to back it up, to fix problems and to give support the institution asks for. AZIZ does not sell it, does not use it for advertising and does not use it to train any model.`),
  s('security', 'Security and confidentiality', ['institution'], `
- Data is kept on Google Cloud (Firebase) in India (Mumbai, asia-south1), encrypted in transit and at rest by the provider.
- Each person sees only what their role allows; owner-only areas stay with the owner.
- AZIZ staff can open an institution's records only for support or a legal duty, and every such access is logged.
- People at AZIZ who can see institution data are bound to keep it confidential.`),
  s('subprocessors', 'Other companies AZIZ uses', ['institution'], `
- Google Cloud / Firebase: hosting, database, files, sign-in, push notifications (India region for the database and server functions).
- Resend: sending email such as codes, receipts and notices.
- Razorpay: payments to AZIZ; and, only if the institution connects its own Razorpay account, fee payments to the institution.
- Hostinger: hosting the public AZIZ website pages (no institution records are stored there).
AZIZ tells institutions before adding a new company that would process their data.`),
  s('breach', 'If there is a personal data breach', ['institution'], `
AZIZ tells the institution without delay after it becomes aware of a breach affecting the institution's data, with what is known, what was affected and what AZIZ is doing, and helps the institution with the notices the law requires to the Data Protection Board and to the people affected.`),
  s('requests', 'Requests from parents, students and staff', ['institution'], `
Requests about an institution's records (a copy, a correction, deletion, a complaint) are the institution's to decide. When such a request reaches AZIZ, AZIZ tells the institution in its AZIZ inbox and helps it answer. AZIZ answers requests about its own records itself.`),
  s('retention', 'Keeping, returning and deleting data', ['institution'], `
- While the plan is active the owner can export the institution's records.
- After a paid plan ends the owner can export for 30 days. A closed institution's data is deleted 365 days after it is archived; backups roll off after their retention period.
- Records the law needs kept (such as invoices and payment records) are kept for as long as the law needs, and only for that.
- Older staff selfies, visitor logs and messages are removed on the schedule in the retention matrix once the owner has approved it.`),
  s('audits', 'Records and checks', ['institution'], `
AZIZ keeps a log of administrative access and changes. On reasonable written request, AZIZ gives the institution the information it needs to show it meets its own duties for the data in AZIZ.`),
  s('end', 'When the agreement ends', ['institution'], `
When the agreement ends, AZIZ stops processing the institution's data except to keep it for the export window and the retention periods above, and then deletes it, unless the law requires it to be kept.`),
];

// The commercial and legal points the owner has to decide (LC-015). Each one is written into the terms only after the owner decides it.
const APPROVALS = [
  { id: 'refund-eligibility', what: 'Refund eligibility (plan fees and setup fee)', status: 'approved', decided: '24 Dec 2026', value: 'Plan fees not refunded, except where AZIZ stops the service without your fault (unused part) or the law requires it; setup fee refunded in full within 7 days if unused.' },
  { id: 'refund-timing', what: 'Refund timing', status: 'approved', decided: '24 Dec 2026', value: 'Decision within 2 working days; refund started within 5-7 working days to the original method; bank may take 5-10 more.' },
  { id: 'renewal-notice', what: 'Renewal and price change notice', status: 'approved', decided: '24 Dec 2026', value: 'At least 30 days before a price increase, from the next renewal.' },
  { id: 'grace-period', what: 'Grace period after an unpaid renewal', status: 'approved', decided: '30 Dec 2026', value: '7 days (the system default for school plans), or longer if AZIZ agrees it in writing for one institution.' },
  { id: 'onboarding', what: 'Activation and onboarding commitments', status: 'approved', decided: '24 Dec 2026', value: 'Activation right after payment or within 24 hours; onboarding starts within 2 working days and takes 3-10 working days.' },
  { id: 'tax', what: 'Tax treatment', status: 'approved', decided: '24 Dec 2026', value: 'Not GST-registered, so no GST charged; added by law if that changes.' },
  { id: 'disputes', what: 'Disputes, law and courts', status: 'approved', decided: '24 Dec 2026', value: 'Laws of India; courts at Malda, West Bengal; consumer commission rights kept.' },
  { id: 'liability', what: 'Limit of liability', status: 'approved', decided: '24 Dec 2026', value: 'Fees paid in the last 12 months; statutory rights not removed.' },
  { id: 'data-exit', what: 'Data export and deletion after the plan ends', status: 'approved', decided: '24 Dec 2026', value: 'Export within 30 days; deletion 365 days after archive; billing records 8 years.' },
  { id: 'upgrade-downgrade', what: 'Upgrades and downgrades', status: 'approved', decided: '24 Dec 2026', value: 'Upgrade charged as shown at checkout; downgrade from the next renewal.' },
  { id: 'complaints', what: 'Complaint times and grievance officer', status: 'approved', decided: '24 Dec 2026', value: 'Acknowledged within 48 hours, resolved within 30 days; grievance officer Munna Aziz.' },
  { id: 'support-hours', what: 'Support hours', status: 'approved', decided: '24 Dec 2026', value: 'Monday to Saturday, 10:00 AM to 6:00 PM IST, except public holidays.' },
  { id: 'free-plans', what: 'Free tuition and coaching plans and their limits', status: 'approved', decided: '30 Dec 2026', value: 'Everything a tuition or coaching account shows is free, no card, no end date; within the limits shown in the account (set in Super Admin).' },
];

// LC-024: the Refund and Cancellation Policy. Two separate payment systems: what an institution pays AZIZ (Section A) and what
// parents pay an institution (Section B, the institution's own money and its own decision). Figures are the owner's (24 and 30 Dec 2026).
const REFUND = [
  s('scope', 'What this policy covers', ['all'], `
There are two separate kinds of payment in AZIZ, and this policy treats them separately.

- Section A: what a school pays {{displayName}} for its plan and setup. That money is AZIZ's.
- Section B: fees that parents pay a school, coaching centre or tuition teacher through AZIZ. That money goes straight to the institution's own Razorpay account; AZIZ never receives or holds it.

This policy is part of the Terms and Conditions. Nothing in it removes rights you have under consumer law.`),
  s('free', 'A1. Free trial and free plans', ['institution'], `
- Nothing is charged during the 30-day free trial of a school plan.
- Tuition and coaching plans are free, so there is nothing to refund.`),
  s('setup', 'A2. Setup fee', ['institution'], `
The one-time setup (onboarding) fee is refunded in full if you ask within 7 days of paying and the setup has not been used: no data has been imported, configured or entered for you and no training has taken place. After that it is not refundable, because the setup work has been done.`),
  s('plan-fees', 'A3. Plan fees', ['institution'], `
- A plan period that has started is not refunded. You can cancel at any time: the plan stays active until the end of the paid period and does not renew.
- A double payment, or money taken while the plan was not activated, is refunded in full.
- If AZIZ stops the service without fault on your side, the unused part of the prepaid plan is refunded.
- An upgrade starts when you pay the amount shown at checkout. A downgrade starts from your next renewal; the current period is not refunded.`),
  s('cancel', 'A4. How to cancel, and when it takes effect', ['institution'], `
- In the app: Plan and billing on the owner's account, or write to {{supportEmail}} or call {{phoneDisplay}} from the owner's registered email or phone.
- Cancelling takes effect at the end of the paid period. Automatic renewal stops at once, so no further charge is made.
- If you pay by automatic renewal (a Razorpay subscription or UPI mandate), you can also cancel the mandate in your bank or UPI app.`),
  s('how', 'A5. How to ask for a refund and how long it takes', ['institution'], `
- Write to {{supportEmail}} with the school name, the invoice number and the Razorpay payment ID shown on your receipt.
- AZIZ tells you within 2 working days whether the refund is approved.
- An approved refund is started within 5 to 7 working days, back to the same card, UPI or bank account that paid. Your bank may take another 5 to 10 working days to show it.
- Each refund gets a credit note in the app. The original invoice is never changed.`),
  s('disputes', 'A6. Chargebacks and disputes', ['institution'], `
If something is wrong with a payment, please contact us first; most issues are settled in a few days. If you raise a dispute with your bank, AZIZ shares the invoice and payment records with Razorpay and your bank. AZIZ never asks for an OTP, CVV, UPI PIN or card number, by phone, email, chat or any other way.`),
  s('institution-fees', 'B. Fees paid to a school, coaching centre or tuition teacher', ['all'], `
- Fees that parents pay to an institution through AZIZ go to that institution's own Razorpay account. The institution is the merchant: it sets its fees and decides and makes its own refunds.
- To ask for a refund of a fee, contact the institution. AZIZ gives the institution the payment records and receipts it needs.
- AZIZ does not receive, hold or move that money, so it cannot refund it.`),
  s('contact', 'Complaints', ['all'], `
Complaints are acknowledged within 48 hours and resolved within 30 days. Grievance officer: {{proprietor}}, {{supportEmail}}, {{phoneDisplay}}, {{addressText}}.`),
];

// LC-032: the Digital Service Delivery Policy. Only the delivery times the owner approved (24 Dec 2026). Activation and onboarding are separate.
const DELIVERY = [
  s('what', 'What AZIZ delivers', ['all'], `
{{displayName}} sells online software services only. Nothing physical is shipped and there are no shipping charges. The service works anywhere in India with an internet connection, in a web browser, and in the AZIZ One Android app once it is released.`),
  s('activation', 'Activation of a paid plan', ['institution'], `
- A paid plan is switched on right after Razorpay confirms the payment, and at the latest within 24 hours.
- The invoice and the receipt are in the app and, where an email address is on file, sent by email.
- If a paid plan is not active within 24 hours of a successful payment, write to {{supportEmail}} or call {{phoneDisplay}} with the payment ID; AZIZ activates it or refunds you as the Refund and Cancellation Policy says.`),
  s('onboarding', 'Onboarding, tracked separately', ['institution'], `
Onboarding is separate from activation: your plan works from activation, while setup continues. It starts within 2 working days of payment and usually takes 3 to 10 working days, depending on the plan and how soon your data is ready. AZIZ tracks each part on its own:

- Workspace set up (school details, classes, roles).
- Website and domain (if your plan includes them).
- Data import (students, staff, fees), once you send the data.
- Training for your staff, by video call or phone.`),
  s('free-accounts', 'Free trial, tuition and coaching accounts', ['institution'], `
A free trial, a tuition account or a coaching account opens online right after registration.`),
  s('renewals', 'Renewals and receipts for parents', ['all'], `
- A renewed plan continues without a break on its renewal date, once paid.
- When an institution collects fees online, the parent gets a numbered receipt with a QR code to check it as soon as the payment is confirmed.`),
  s('access', 'Secure access, never passwords', ['all'], `
AZIZ sends sign-in links and one-time codes, never a password. Nobody at AZIZ will ask for your password, PIN or sign-in code.`),
  s('delays', 'Delays', ['all'], `
If onboarding is delayed because of AZIZ, you are told the new date. Delays caused by internet, payment or hosting outages beyond our control are fixed as soon as the service is back. Complaints: {{supportEmail}}, acknowledged within 48 hours and resolved within 30 days.`),
];

const PRIVACY = [
  s('intro', 'About this policy', ['all'], `
This policy explains how {{displayName}} ("AZIZ", "we", "us"), a proprietorship of {{proprietor}}, {{addressText}}, collects, uses, stores and protects personal data when you use our website, the AZIZ school app, the parent portal and AZIZ One (the teacher ID and profile). It is written in line with the Digital Personal Data Protection Act, 2023 (DPDP Act), the Information Technology Act, 2000 and the rules under them.`),
  s('role', 'Our role', ['all'], `
For the school, coaching centre or tuition teacher who signs up (the "institution"), and for its staff and their accounts, AZIZ decides how account data is used and is the data fiduciary. For the records an institution keeps about its students, parents and staff, the institution is the data fiduciary and AZIZ processes those records only on its behalf and on its instructions. Requests about those records are best sent to the institution; we will help it answer them.`),
  s('collect', 'What we collect', ['all'], `
- Account details: name, mobile number and email address, used to sign you in and recover your account.
- Institution records: students, staff, attendance, marks, fees, payments and messages that an institution chooses to store.
- Teacher ID and profile: name, AZIZ ID, verification status and the places where you teach. Workplaces are shown only with your consent.
- Attendance check-ins: the time, and your location only at the moment of check-in when your institution uses QR or selfie check-in with location. A selfie is kept only if your institution uses selfie check-in.
- Earnings statements: private to you and the workplace that pays you.
- Notification token: a code from your phone or browser so we can send you notices.
- Billing records: the plan, invoices and payment references of an institution's subscription. We never see or store full card numbers, UPI PINs or bank passwords.
- Device and usage data: sign-in records and basic usage counts that help us keep the service working. We use no advertising cookies or trackers; the browser stores only what is needed to keep you signed in.
- Messages to us: what you send through the contact form, email or a support ticket.`),
  s('use', 'How we use it', ['all'], `
Only to run the service: to sign you in, show records to the people allowed to see them, take attendance, issue receipts, invoices and statements, send notices and fee reminders the institution has switched on, keep the service secure, handle billing, and give support. We do not sell personal data and do not use it for advertising.`),
  s('share', 'Who can see it', ['all'], `
- Inside an institution: each person sees only what their role allows. Parents see only their own child.
- AZIZ staff: our support can open an institution's data only through time-limited access that is recorded in an audit log.
- Service providers who run parts of the service for us under contract: Google Firebase and Google Cloud (hosting and database, Mumbai, India), Razorpay (payments), Resend (sending email; it may process email addresses outside India), and, where an institution or our support uses it, an AI service (Anthropic) that receives only the text of a support ticket, or the notes an owner types to draft website text. Nothing else is sent to it.
- Public sharing: only your name, AZIZ ID and verification status, through a link or QR code you create. That link expires and you can cancel it at any time. A fee receipt's QR code shows only the school, receipt number, date, amount and a shortened name.
- The law: when an Indian authority lawfully requires it.`),
  s('payments', 'Payments', ['all'], `
Subscription payments to AZIZ are processed by Razorpay. When an institution collects fees online, the payment is processed by Razorpay into that institution's own Razorpay account; the institution is the merchant for those payments. Razorpay handles card, UPI and bank details under its own privacy policy and the rules of the Reserve Bank of India; AZIZ receives only the payment status, amount and reference.`),
  s('retention', 'How long we keep it', ['all'], `
We keep data while the account is active. Retention limits: attendance selfies 365 days, visitor logs 365 days, messages 730 days, and the data of a closed institution 365 days after it is archived, after which it is deleted. Billing and payment records are kept for 8 years where tax and accounting laws require it. You can ask us to remove a record sooner where the law allows.`),
  s('security', 'Security', ['all'], `
Data is encrypted in transit and at rest and stored with Google Firebase in Mumbai, India. Access is checked on our servers for every request, payment keys are stored encrypted, and every sensitive action by our staff and every money action is recorded in an audit log. If a personal data breach happens, we will inform the affected institutions, people and the Data Protection Board of India as the law requires.`),
  s('rights', 'Your rights', ['all'], `
Under the DPDP Act you can ask to see a summary of your personal data, correct or complete it, erase it, withdraw consent, nominate someone to act for you, and raise a grievance. You can make most of these requests yourself in My account › Data controls and Privacy and legal. Parents can switch fee reminders by email or app off in the parent portal. Or write to {{supportEmail}}; we reply within 30 days. If you are not satisfied, you can complain to the Data Protection Board of India.`),
  s('children', 'Children', ['all'], `
Student records are added by institutions, which are responsible for having the consent of a parent or guardian as the law requires. We do not use children's data for tracking, profiling or advertising. Parents can ask the institution, or us, to correct or delete their child's records.`),
  s('grievance', 'Grievance officer', ['all'], `
In line with the Consumer Protection (E-Commerce) Rules, 2020, the Information Technology Act, 2000 and the Digital Personal Data Protection Act, 2023, our grievance officer is {{proprietor}}, Proprietor, {{displayName}}, {{addressText}}. Phone: {{phoneDisplay}} · Email: {{supportEmail}}.

We acknowledge every complaint within 48 hours and aim to resolve it within 30 days of receiving it.`),
  s('changes', 'Changes to this policy', ['all'], `
Each version of this policy has a number and a date. For an important change we show a notice in My account before it takes effect. Earlier versions are kept and can be shown on request.`),
];

const DRAFTS = { terms: TERMS, privacy: PRIVACY, dps: DPS, refund: REFUND, delivery: DELIVERY };
module.exports = { DRAFTS, APPROVALS };
