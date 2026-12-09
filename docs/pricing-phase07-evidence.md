# Pricing roadmap, Phase 07: add-on services

Branch feat/aziz-one-mark1. Not published: needs Firestore rules, Functions deploy and a merge to main.

| ID | Requirement | Status | How |
|---|---|---|---|
| PRC061 | 100 students, Rs 199 a month | Done | Raises the student limit; billed monthly |
| PRC062 | 5 GB storage, Rs 149 a month | Done | Uses the existing storage add-on billing |
| PRC063 to PRC066 | Domain, redesign, migration, on-site training | Done | One-time invoice; "from" prices cannot go lower |
| PRC067 | Messaging usage charges | Done by hand | Amount entered with a note; no provider is connected |
| PRC068 | Hardware quotation | Done | Amount entered with a note |
| PRC069 | Eligibility, included scope, costs | Partial | Eligibility and included scope checked; infrastructure costs await owner |
| PRC070 | Monthly and one-time, itemised quote | Partial | Quote preview and one invoice per line; Sales CRM quotes do not list add-ons |

Also fixed: invoices with ids over 30 characters (storage add-on invoices) could not be marked paid from Super Admin.
