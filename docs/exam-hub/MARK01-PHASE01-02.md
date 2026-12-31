# Exam Hub Volume 01 · Mark 01 · Phases 01–02 (W001–W008) — Batch 119

| Task | What was built | Checked by |
|---|---|---|
| W001 | One header on all 15 public pages: Features, Pricing, Tuition Teacher, Coaching Centre, Exam Hub, More (Security, About, Contact), Sign in, Registration, Book a demo. Registration keeps its place and style. | tests/exam-hub01.test.mjs, lc14 site check |
| W002 | Phones: Registration stays in the top bar; the menu lists every product link; Escape closes the menu and the More dropdown; Exam Hub appears once per menu. | exam-hub01 test, Playwright keyboard check at 360 px and 1300 px |
| W003 | /tuition-teacher explains the individual tools and opens the tuition form directly (tuition name and owner details). | exam-hub01 test |
| W004 | /coaching-centre explains the team tools and opens the owner form (centre, owner, contact); a notice tells invited staff not to register there. | exam-hub01 test |
| W005 | /exams: syllabus, pattern, live published counts (examHub catalogue), sample access, plans (free basic, no prices). /exams/wb-anm-gnm opens the catalogue. | exam-hub01 tests (unit + emulator) |
| W006 | /register = "Exam Hub registration", links to both business pages, makes an exam profile only (examProfiles + public aspirant ID). | exam-hub01 emulator test |
| W007 | ?type=tuition/coaching, old campaign links and a half-finished business signup go to the business forms; the server refuses any school, tuition or coaching login. | exam-hub01 tests |
| W008 | No published paper: "Practice sets coming soon" with an optional alert; start, buy and rank controls stay hidden. | exam-hub01 test |

Still to do on the live site after deploy: the acceptance walk at 360 px and desktop (three registration paths, the demo route, Back, focus, reload).
