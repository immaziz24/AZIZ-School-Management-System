# Pricing page redesign v2 - report (first batch)

## Phase 01 audit findings
- Page: public/site/pricing.html + pricing.js, styles in site.css (shared) + page styles. Data: callable publicPlans (published version only), plans, cycles, setup fees, limits, support, 158 features with category letter A-T.
- Super Admin sync: unchanged. Cards, calculator, quick table, feature list, onboarding window and FAQ all read the same publicPlans answer. No price is typed into the page.
- Registration: Start links keep plan, cycle and the price the visitor saw (`/app?plan=..&cycle=..&price=..#signup`); sign-up re-checks the price. Unchanged.
- Feature registry: 158 ids kept, 20 categories A-T (kept as in the registry; the 20 categories in the brief were only a suggestion).

## Needs the owner's decision (nothing changed silently)
1. Feature 064 "AZIZ Super Admin Dashboard" is listed as a Starter feature (kind: platform). A platform-only dashboard must not be sold as a school feature. Proposal: mark it internal and hide it from the public list (count becomes 157).
2. 22 other "platform" features (for example 099, 100, 102, 108) are internal items shown to customers. Proposal: keep, but show with plain names (done for 12 of them).
3. Customer-friendly names: 28 of 158 rewritten so far (FRIENDLY list in pricing.js). The other 130 still show the registry name. Needs your approval of wording before the rest are rewritten.
4. FAQ answers that are NOT confirmed policy (neutral text used): student limit exceeded, SMS and WhatsApp charges, Android app. Please give the real policy.
5. Onboarding window wording (website configuration, branding, data migration, academic configuration, staff training, implementation) follows the brief; please confirm each is really included.
6. "Advanced reporting" and "my own domain" in the calculator are matched to features 047/083 and 067 by name.

## Task tracker (60 tasks)
Done and checked in a browser here (desktop 1440 and phone 390, no horizontal overflow): 1-8, 9-14, 15-20, 21-26, 27 (prices per cycle), 28 (first payment table), 29 (plan kept in link), 31-33, 35-42, 43-50 (contact and demo routes use /contact).
Partly done: 34 (28 of 158 names), 47 (FAQ: 3 policy answers unconfirmed), 51-52 (same data source; not yet tested against the live Super Admin), 58 (keyboard: native controls, not yet tested with a screen reader).
Not started: 53-54 live registration test, 55-57 real-device tests, 59 Lighthouse (not measured), 60 final screenshots.
