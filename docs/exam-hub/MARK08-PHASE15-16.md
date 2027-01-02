# Exam Hub — Mark 08 (Phases 15–16): recovery and submission

Volume 01, W058–W065. Built 2 Jan 2027 (Batch 144).

## Phase 15 — local continuity

- W058 Offline notice: "Offline • N answers waiting to sync. Your timer is running." with Try now. Every question of the paper is already on the device, so the test continues. Palette numbers with an answer that has not reached AZIZ carry an orange dot. Figures are drawn on the device, so none can go missing.
- W059 Local queue: IndexedDB `aziz-exam`, store `ops`, key `uid|attemptId|questionId`. Each entry holds the chosen options, the review mark, the version, the order (seq) and an operation ID. If the device cannot store, an urgent red warning appears.
- W060 Timer: the time left is the server deadline minus (server time + a monotonic interval). It is checked again when the page becomes visible or the connection returns. The page and its code are kept on the device (service worker `sw.js` v9 and the `aziz-exam-shell` cache), and the paper is kept in store `papers`. After a restart without a connection the test reopens with the time marked "(provisional)".
- W061 Resume: current question (address and device), order, answers and palette come back. One writing device: the device holding the lease keeps it with every save and a 30-second heartbeat. Another device sees "This test is open on another device" and can choose "Continue on this device". The old device then gets "This test moved to another device" and its saves are refused. A device silent for 90 seconds loses the lease.

## Phase 16 — synchronisation and finality

- W062 Reconnect: the queue is sent in order. Each question change has a version, so a repeated or stale operation is accepted once and never undoes a newer one. Pending counts show until the server confirms. Entries are kept per login, and sign-out clears them.
- W063 Submit: the final request carries every answer still waiting. Offline it shows "Submission pending" and retries every 5 seconds and on reconnect. Success appears only with the server's receipt (AZ-xxxxxx-xxxx).
- W064 Expiry: at zero editing stops. A scheduled function `examFinaliseExpired` (every 5 minutes) finishes tests whose time ran out even when every browser is closed. Paused tests are left alone. Late writes are refused. The result screen shows how many answers arrived too late, with a support link.
- W065 Recovery: after a lost reply the attempt is looked up by its ID before retrying. A retried submit returns the same receipt. Sign-out warns first if answers on the device have not reached AZIZ, then clears this login's test data from the device.

## Acceptance (tests/exam-recovery08.emulator.test.mjs)

- Offline at Q65: two answers and one clear, sent late, out of order and with a stale replay, all reach AZIZ once with the newest kept.
- After the cutoff: late writes are refused, and the ranked result uses only the on-time save.
- Browser check: offline answers, offline reload (provisional time, same question, answers kept), offline submit pending, then reconnect, receipt, device cleared.

## Fix after the live check (Batch 145, 2 Jan 2027)

- Live check by the owner: after an offline reload, Q1 (saved to AZIZ before going offline) showed as unanswered, because the device copy of the paper was taken when the test opened. Confirmed answers now stay on the device, marked "acked", until the test is submitted or the next online open. An offline reopen shows every answer, and the next change gets the right version number, so AZIZ accepts it.
- The "Reload site? Changes may not be saved" browser warning now appears only when this device cannot store answers.
