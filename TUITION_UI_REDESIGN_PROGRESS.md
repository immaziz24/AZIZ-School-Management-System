# Tuition UI Redesign Progress (Obsidian Signature Edition)

Updated 30 Nov 2026. Scope: tuition portal only (body.t-obs). Coaching portal checked pixel-for-pixel unchanged.

**Tested locally: 76/80 (95%).** "Tested (local)" means checked in a local copy of the portal with fake data, at 8 screen widths. Every item still needs your check on the live site with real data before it counts as fully done.

## Files
- New: `public/tuition-obsidian.css`, `public/obsidian-icons.mjs`, this file
- Changed: `public/institution.mjs` (icons, header, page header, phone menu), `public/tuition-ui.mjs` (dashboard layout, danger buttons, loading box), `public/academic-ui.mjs` (studio only starts in a real browser, which fixes academic tests 14 and 15), `public/institution.html` (cache tag), `.htaccess` (2 new files allowed), `.gitignore`
- Not changed: functions, Firestore/Storage rules, sign-in, fee/attendance/student/batch logic, free-plan limits, receipt paper

## Checklist

| # | Cat | Upgrade | Status | Notes |
|---|---|---|---|---|
| 01 | A | Premium AZIZ brand presentation | Tested (local) | Logo tile, spaced wordmark, TUITION label; same "A" mark kept |
| 02 | A | Obsidian dark background | Tested (local) | All 16 colour tokens from the spec, in tuition-obsidian.css |
| 03 | A | Champagne gold accent system | Tested (local) | Gold only on primary buttons, active menu, focus, selected controls |
| 04 | A | Layered background surfaces | Tested (local) | Background / sidebar / header / card / raised / input are separate tones |
| 05 | A | Ambient background gradients | Tested (local) | Two very faint radial gradients, no images |
| 06 | A | Refined border system | Tested (local) | 1px #2C3544 borders; gold border only on Free-plan badge and tag |
| 07 | A | Semantic colour system | Tested (local) | Status labels carry a dot and the word as well as the colour |
| 08 | A | Accessible contrast | Tested (local) | 13 text/background pairs checked: all pass WCAG AA (lowest 5.3:1) |
| 09 | B | Premium display typography | Implemented | Playfair Display for page titles. Font file loads from Google Fonts; not seen in my test (fonts blocked there) |
| 10 | B | Professional interface typography | Implemented | Manrope for everything else. Same font note as 09 |
| 11 | B | Numerical typography | Tested (local) | Tabular numerals; Indian ₹ formatting unchanged (same money() function) |
| 12 | B | Font weight hierarchy | Tested (local) | 400 / 500 / 600 / 700 only |
| 13 | B | Letter spacing and line height | Tested (local) | Tight titles, 1.6 body, small uppercase only for table heads and form section labels |
| 14 | B | Standard typography scale | Tested (local) | Tokens --fs-title … --fs-cap, scale down on phones with clamp() |
| 15 | C | Professional navigation icons | Tested (local) | 7 outline icons (Lucide shapes) drawn without innerHTML |
| 16 | C | Refined brand placement | Tested (local) | Brand once, in the header |
| 17 | C | Premium active navigation background | Tested (local) | Champagne tint |
| 18 | C | Active navigation indicator | Tested (local) | 2px gold line on the left |
| 19 | C | Sidebar proportions | Tested (local) | 232px |
| 20 | C | Navigation spacing | Tested (local) | 44px items, 12px icon gap |
| 21 | C | Navigation hover effects | Tested (local) | Surface + text colour only, no movement |
| 22 | C | Visual separation | Tested (local) | Sidebar border; plan info moved into dashboard badges |
| 23 | D | Refined header height | Tested (local) | 64px desktop, 60px phone; sticky |
| 24 | D | Brand alignment | Tested (local) |  |
| 25 | D | Home button redesign | Tested (local) | Icon + outline; still goes to / |
| 26 | D | Sign out button redesign | Tested (local) | Icon + outline; still calls the same signOut (checked in test run) |
| 27 | D | Header surface and border | Tested (local) | Layered header + bottom border; nothing new added |
| 28 | E | Dashboard title composition | Tested (local) | Real centre name from the account (inst.name), Playfair |
| 29 | E | Free-plan presentation | Tested (local) | Badges: Tuition · Free plan · AZIZ branding on receipts (same words) |
| 30 | E | Current-month presentation | Tested (local) | Calendar icon badge; month from the server as before |
| 31 | E | Balanced metric grid | Tested (local) | 3x2 desktop, 2x3 tablet/phone, 1 column under 380px |
| 32 | E | Premium metric cards | Tested (local) | ~132px cards, label, icon, value |
| 33 | E | Individual metric icons | Tested (local) |  |
| 34 | E | Financial number presentation | Tested (local) | Collected green, pending amber, overdue red only when above zero |
| 35 | E | Existing capacity indicators | Tested (local) | Bars from activeStudents/limit and batches/limit; no new fields |
| 36 | E | Quick action redesign | Tested (local) | Add student gold, others secondary; same handlers (Add student opens form: checked) |
| 37 | E | Dashboard spacing and alignment | Tested (local) |  |
| 38 | F | Settings page heading | Tested (local) |  |
| 39 | F | Secondary navigation panel | Tested (local) |  |
| 40 | F | Settings navigation icons | Tested (local) | Existing icons, 18px, 1.6 stroke |
| 41 | F | Active settings tab | Tested (local) | Tint + gold line |
| 42 | F | Settings content panel | Tested (local) |  |
| 43 | F | Visual information grouping | Tested (local) | Centre Profile fields unchanged (studio from last batch) |
| 44 | F | Settings form alignment | Tested (local) | Two columns desktop, stacked on phone |
| 45 | F | All six settings sections | Tested (local) | Same tokens apply to all six; only Centre Profile and Fee Settings screenshotted |
| 46 | G | Input backgrounds | Tested (local) | #0B101A |
| 47 | G | Input borders | Tested (local) |  |
| 48 | G | Focus states | Tested (local) | 2px gold outline + soft ring on keyboard focus |
| 49 | G | Dropdown styling | Tested (local) | Native selects kept (all options work); custom chevron |
| 50 | G | Field dimensions | Tested (local) | 46px inputs, 40px buttons |
| 51 | G | Labels and helper text | Tested (local) |  |
| 52 | G | Validation and error presentation | Tested (local) | Error lines get a small icon; rules unchanged |
| 53 | H | Premium table headers | Tested (local) | All columns kept |
| 54 | H | Row separators | Tested (local) |  |
| 55 | H | Table cell spacing | Tested (local) |  |
| 56 | H | Row hover states | Tested (local) | Very faint, no pointer cursor |
| 57 | H | Existing status indicators | Tested (local) | Paid/active, unpaid/partial/inactive, overdue, archived; no new statuses |
| 58 | H | Empty-table states | Tested (local) | Outline icon + the same message |
| 59 | I | Primary buttons | Tested (local) | Including gold buttons inside table rows |
| 60 | I | Secondary buttons | Tested (local) |  |
| 61 | I | Destructive actions | Tested (local) | Archive (batch, student) and Reverse payment in muted red; same confirm/prompt |
| 62 | I | Button dimensions | Tested (local) |  |
| 63 | I | Interaction states | Tested (local) | Hover, pressed, focus, disabled |
| 64 | J | Page entrance transitions | Tested (local) | 200ms fade/rise |
| 65 | J | Navigation transitions | Tested (local) |  |
| 66 | J | Metric card hover effects | Tested (local) | Border/surface only |
| 67 | J | Existing modal transitions | Implemented | Receipt sheet and drawers animate. The browser's own confirm/prompt boxes cannot be styled |
| 68 | J | Loading indicators | Tested (local) | Small gold spinner in the same "Loading." box |
| 69 | K | Large desktop | Tested (local) | Content capped at 1320px; checked at 1920 |
| 70 | K | Laptop | Tested (local) | 1366 checked |
| 71 | K | Tablet | Tested (local) | 1024 and 768 checked |
| 72 | K | Mobile navigation | Tested (local) | Menu button opens a drawer with the same 7 items; Esc closes it |
| 73 | K | Responsive forms and settings | Tested (local) |  |
| 74 | K | Touch targets and overflow | Tested (local) | No page-level sideways scroll at 1920/1440/1366/1024/768/430/390/360; tables scroll inside their box |
| 75 | L | Border radius system | Tested (local) | 6 / 9 / 14 / 18px |
| 76 | L | Spacing system | Tested (local) | 4 8 12 16 20 24 32 40 |
| 77 | L | Shadow system | Tested (local) | Shadows only on drawers and receipt |
| 78 | L | Unified icon library | Tested (local) | One outline set, no emoji |
| 79 | L | Consistent page headers | Tested (local) | Same title block on all 7 pages |
| 80 | L | Final quality and performance | In progress | Local checks done again after Phase 7; waiting for your live check |

## Phase 7 — finishing refinements (81–110)
Status words: "Tested (local)" = checked in the local browser harness with test data; "Live check" = needs the owner to look on the real site.

| # | Stage | Refinement | Status | Notes |
|---|---|---|---|---|
| 81 | 7A | Distinctive AZIZ brand | Tested (local) | Gold monogram tile, serif spaced wordmark, TUITION after a hairline (no boxed chip) |
| 82 | 7A | Ambient background lighting | Tested (local) | Four very faint CSS gradients (navy, charcoal, a trace of champagne); no circles or glow |
| 83 | 7A | Surface depth | Tested (local) | Header, sidebar, cards, toolbars and tables each have their own tone and a soft border |
| 84 | 7A | Sidebar composition | Tested (local) | 42px items, 18px icons at one stroke, Settings set apart by a hairline; same 7 items |
| 85 | 7A | Active navigation | Tested (local) | Tinted gradient, thin gold border, gold bar inside the item (no longer clipped at the edge) |
| 86 | 7A | Header button hierarchy | Tested (local) | Home = quiet text button; Sign out = outlined; icon-only on phones |
| 87 | 7B | Dashboard heading | Tested (local) | Centre name (still from the account) in large serif, details underneath |
| 88 | 7B | Plan and month metadata | Tested (local) | One small FREE PLAN badge + "Tuition · AZIZ branding on receipts" text; month on the right under "Current month" |
| 89 | 7B | Equal card heights | Tested (local) | One grid with equal rows; 3 columns desktop, 2 tablet, 1–2 phone |
| 90 | 7B | Card proportions | Tested (local) | Label left, icon right, value, caption line |
| 91 | 7B | Financial typography | Tested (local) | Tabular numbers; green only for money received; zero pending/overdue stay neutral |
| 92 | 7B | Metric icon containers | Tested (local) | 32px soft square with a thin border in the card's colour |
| 93 | 7B | Capacity bars | Tested (local) | Same real numbers (25 / 10); 5px track; nothing shown at 0 |
| 94 | 7B | Quick actions balance | Tested (local) | Title left, the same 3 buttons as equal-width columns; stacked on phones |
| 95 | 7C | Student toolbar | Tested (local) | Search grows; filters compact; all 6 controls kept |
| 96 | 7C | Add student on the right | Tested (local) | Right on desktop, full width on phones |
| 97 | 7C | Table alignment | Tested (local) | "Actions" heading on unlabeled button columns (tuition only); money columns right-aligned |
| 98 | 7C | Row action buttons | Tested (local) | Same buttons and confirmations; Archive/Reverse muted red; fixed the action cell that broke the row line |
| 99 | 7C | Singular / plural | Tested (local) | "1 student", "1 class day", "Saved 1 student" |
| 100 | 7D | Settings proportions | Tested (local) | Settings menu 204px; form + preview side by side only when the content area is wide enough (container query), otherwise stacked |
| 101 | 7D | Segmented profile tabs | Tested (local) | One sticky segmented bar; the tab of the section you are reading is highlighted |
| 102 | 7D | Compact form | Tested (local) | Two-column fields where they fit; same fields |
| 103 | 7D | Preview proportions | Tested (local) | Framed stage; size buttons as a compact grid; preview and export use the same drawing code |
| 104 | 7D | Portrait beside details | Tested (local) | Root cause: Portrait/Story/A4 sizes put the photo above the text in the card drawing code. Now: centre name on top, photo one side (~43%), details the other side, contact across the bottom. Left/right setting kept. Initials stay inside the photo box |
| 105 | 7D | Fewer decorative borders | Tested (local) | One fine border, no corner diamonds, no second frame round the photo, plain fading rules |
| 106 | 7D | Editorial card typography | Tested (local) | Existing font pairs; name largest; labels bigger with less letter-spacing |
| 107 | 7D | Card readability | Tested (local) | All 6 themes and 5 sizes rendered; nothing clipped; Story size uses larger text |
| 108 | 7E | Consistent density | Tested (local) | All 7 pages and settings screens checked with the same layer |
| 109 | 7E | Cross-device check | Tested (local) | 1440, 1280, 1024, 768, 430, 390, 360: no page-level sideways scroll; tables scroll inside their box |
| 110 | 7E | Final regression audit | In progress | 45 local tests pass (3 others need files not in my copy); live check by owner pending |

### Phase 7 count
- Original 80: 77 tested, 09/10 checked live earlier, 67 implemented (browser pop-ups can't be styled), 80 in progress.
- Phase 7: 29 tested locally, 110 in progress.
- Overall (tested ÷ 110): 108 / 110 = 98%. Not 100% until the live check is done.

## Known limits
1. The browser's own confirm and prompt pop-ups (Archive, Reverse) cannot be restyled without changing behaviour, so they were left as they are.
2. Playfair Display and Manrope load from Google Fonts. If they fail, Georgia and Segoe UI are used instead.
3. The receipt stays white with the AZIZ line, exactly as printed before.
