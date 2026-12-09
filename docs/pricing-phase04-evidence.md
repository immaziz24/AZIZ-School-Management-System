# Pricing roadmap, Phase 04: public pricing page

Branch feat/aziz-one-mark1. Not published: needs a Functions deploy and a merge to main.

| ID | Requirement | Status | How |
|---|---|---|---|
| PRC031 | Read published plan configuration | Done | `publicPlans` returns the live version only; drafts stay private |
| PRC032 | Four responsive plan cards | Done | Checked at 1280 px and 375 px with default plans |
| PRC033 | Four billing cycles | Done | Selector on /pricing |
| PRC034 | Cycle charge and monthly equivalent | Done | On each card |
| PRC035 | Setup fee separate | Done | Own line, with a note under the cards |
| PRC036 | Savings and first-year cost | Done | On each card |
| PRC037 | Feature comparison from registry | Built, hidden | Owner turns it on and lists features that are not ready |
| PRC038 | Onboarding, support, capacity | Done | Editable per plan, published with the plan |
| PRC039 | Selection and registration handoff | Done | `/app?plan=&cycle=#signup`, then `schoolPlanChoose` prices on the server |
| PRC040 | Accessibility, mobile, no unverified claims | Done | Keyboard radio selector, labelled tables, sample prices and contacts removed |

Gate: automated tests pass. Matching the live server configuration can be checked only after deploy and publishing the plans.

Open: GST (PRC028), real contact details on other site pages, feature split approval, Light portal blocking (Phase 05).
