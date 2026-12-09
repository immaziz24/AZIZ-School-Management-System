# AZIZ One, Mark 5, Phase 19: performance and closed beta (website side)

Built here: ECO271 to ECO276 and ECO280 to ECO285. Checked by `tests/mark5.test.mjs` and `tests/mark5-perf.test.mjs`.

## What exists
- **Resource report** (Super Admin, "Teachers, IDs and release", Free usage tab): workspaces, students, batches, teachers and storage by type, Free against paid, plus project reads and writes from the daily usage record. Workspaces at or above the warning percentage are listed.
- **What is not measured, said on the screen:** download traffic (egress) per workspace and the number of live listeners. Firebase does not give these per workspace; they stay unmeasured rather than guessed.
- **Fair use:** the warning percentage (50 to 100) is the only setting kept here. The limits come from the Free plan screen, so there is one place to change them. Every review is recorded with who, when and why, last 20 kept. No subscription is required for Free.
- **Registration growth:** teachers and coaching centres by month for 12 months.
- **Closed beta record:** pilot workspaces, reproducible feedback (steps are required), defects that must be fixed and then retested, baseline numbers (crash-free percentage, p95 load time, cost per workspace in rupees), acceptance, and a go / conditional / no-go recommendation with reasons.

## Query rules (ECO271 to ECO275)
Every query in the Mark 4 and Mark 5 code is limited or filtered to one person or workspace. Lists are paged with a cursor and a hard cap of 50. A test fails if an unbounded read is added.

## Numbers to watch during the closed beta
- crash-free percentage (target set by the owner before the beta starts),
- p95 load time of the passport, earnings and attendance screens,
- cost per workspace, taken from the existing cost attribution,
- Free plan workspaces near their limits.

## Not done here
Phone-side speed and crash numbers come from the Android project's own release records.
