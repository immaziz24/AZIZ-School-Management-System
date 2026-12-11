# Super Admin guide: plans, prices, access and billing

For the owner. Open https://azizschoolmanagementsystem.com/admin and sign in. Every screen below is in the left menu. All actions are written to the audit trail with the before and after values. As Super Admin you are never asked for a "reason" for your own actions.

## 1. Daily screens, ranked by how often you will use them

1. **Plan overview**: the four plans, what each includes, how many schools are on each.
2. **Price tools**: edit and publish plan prices, see the version list, put an old version back into the draft, discard a draft, set or clear a special price for one school.
3. **Refunds and cancellations**: record, approve and complete refunds; cancel, withdraw or reactivate a school.
4. **GST and tax settings**: GST is OFF until you enter your details and switch it on.
5. **Trial, custom plans, approvals**: free-trial lengths, extra custom plans, and the feature-readiness approvals.
6. **Access control**: the guard that makes the server enforce each school's plan.

## 2. Change a price (the four plans)
1. Price tools (or Plan overview) > edit the draft.
2. Read the list of changes shown.
3. Choose **Publish now**, or pick a start date to schedule it.
4. Existing schools keep the price they agreed. Only new schools and new renewals use the new price.
5. Check https://azizschoolmanagementsystem.com/pricing. It updates without a website deployment.

To go back to an earlier price list: Price tools > version list > **Put in draft** on the version you want > publish. This creates a NEW version. History is never deleted.

## 3. Special price for one school
Price tools > Special price > type the school and the monthly price > Save. **Clear** puts the school back on the list price. The plan, cycle and price are checked together, so a plan change cancels a stale special price.

## 4. Free-trial length
Trial, custom plans, approvals > Free trial lengths > type for example `15, 30, 60` > Publish. The first number is the default. Schools already on a trial keep their length. The registration form shows the new list after a reload.

## 5. Create a custom plan
Trial, custom plans, approvals > Custom plans > fill the name, prices, setup fee, limits (students, staff, storage MB), choose which of the four plans it takes its features from > Create. A custom plan never appears on the public pricing page and moves no school by itself. To use it, open the school and use Change plan.

## 6. Feature approvals (your decision)
Same screen > Approvals. Read `docs/fourplan-phase04-dependencies-proposed.md`, tick the approval box, tick **Ready** only for features you have checked, then Save. The screen records who approved and when.

## 7. Refunds
Refunds and cancellations > New refund > pick the invoice and amount. Refunds start as manual: you pay the money back yourself, then click **Complete** and type the bank reference. The Razorpay API refund and the two-person approval are OFF by default; switch them on in the refund settings only when you want them. Test them on a dummy school first.

## 8. Cancel or reactivate a school
Cancel now, at the end of the period, or on a date. Nothing is deleted and no refund starts. Autopay must be cancelled separately. Reactivate returns the school to active with autopay off and tells you to create an invoice.

## 9. Access control (Watch only, then Enforce)
- **Watch only** (current): the server records what it would refuse but refuses nothing.
- **Enforce**: refusals become real. Switch on only after 2 to 3 days of clean counts and an empty alerts list.
- **Off**: guard disabled.
Use "Run quota check now" to compare each school's real counts with its limits. Platform admins are never blocked.

## 10. What to do when something looks wrong
1. Access control > Alerts: read it and close it when handled.
2. Switch Access control to **Watch only** (instant, no deployment).
3. Follow `docs/fourplan-rollback.md`.
