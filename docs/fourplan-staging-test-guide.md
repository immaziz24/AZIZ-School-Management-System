# Dummy school test (staging with synthetic data) and Razorpay TEST mode

Rules: use ONLY a dummy school you create now. Use ONLY Razorpay **test** keys and the test card Razorpay publishes. Never real cards, never real money, never an existing school.

## A. Create the dummy school
1. Open https://azizschoolmanagementsystem.com/admin and sign in.
2. Left menu > **All schools** > **Register a school** (or the registration button on that screen).
3. Use name **ZZ Test School 1**, a fake owner name, and an email you control. Choose the **Starter** plan with a **15 or 30 day trial**.
4. Save. Write down the school ID shown.

## B. Check the new features on it (about 20 minutes)
1. **Special price:** Price tools > Special price for one school > type the school ID and a monthly price (for example 100) > Set special price. Then press **Clear** to put it back.
2. **Custom plan:** Trial, custom plans, approvals > Custom plans > create "ZZ Test plan" with small numbers and keep **Available now** off. Do NOT move any real school to it.
3. **Refund (manual):** this needs an invoice on the dummy school. Billing and invoices > create an invoice for ZZ Test School 1 (a small amount, such as 100). Then Refunds and cancellations > New refund > choose that invoice, a small amount, save. Approve it. Complete it with the text `TEST-REFUND-1` as the bank reference. Check a credit note appears.
4. **Cancel and reactivate:** Refunds and cancellations > Cancel or reactivate a school > cancel **ZZ Test School 1** at the end of the period, then Withdraw the cancellation, then cancel now, then Reactivate.
5. Look at Access control > Alerts after each step. Note anything strange.

## C. Razorpay test mode
1. Open the Razorpay dashboard. At the top, switch the toggle to **Test Mode**. If you are not sure it is in test mode, STOP and ask me.
2. On the dummy school's invoice, pay with Razorpay's published test card (Razorpay Docs > Test cards). Use a fake name and any future date.
3. In the dashboard (Test mode) > Transactions, confirm one payment appears.
4. Back in AZIZ: the invoice should show Paid. Then create a refund on it. If you want to test the Razorpay refund, first switch on "Razorpay API refunds" in Refund settings, run Process, then switch it OFF again.
5. Write down what happened at each step and send it to me.

## D. Clean up
Cancel ZZ Test School 1 (do not delete anything). Tell me when finished.
