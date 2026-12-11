# Phase 09 audit: Advanced analytics and reporting (085-092)

Before: Reports and dashboard showed totals for fees and attendance only. No status, growth, retention, session-wise, older-dues, promotion or expected-vs-received analytics.

| ID | Requirement | Status now |
|----|-------------|-----------|
| 085 | Active, paused, discontinued analytics | Complete: status on the last day of the period, by class, with chart |
| 086 | Admission and growth | Complete: admissions by joining date, leavers by exit date, net change per month, growth % |
| 087 | Retention and dropout | Complete: denominator stated (students active the day before the period); graduates are not dropouts; by class |
| 088 | Session-wise financial | Complete: current charges, historical (opening) receivables, discounts, waivers, collected, outstanding and advance credits kept separate |
| 089 | Previous dues recovery | Complete: owed from before the current session, recovered in the period (from payment allocations), recovery %, aging buckets, top 10 |
| 090 | Promotion progress | Complete: enrolled in the previous session vs decided for the current one, by decision |
| 091 | Expected vs actual | Complete: fees falling due vs paid; money received split into this period's fees, older dues, later fees, advance; by method; by month chart |
| 092 | PDF, CSV and chart reports | Complete: CSV per section and for everything, charts drawn as SVG, print or save as PDF |

Filters: daily, last 7 days, monthly (any month), quarterly, half-yearly (calendar halves), yearly (calendar year), academic session, custom dates up to 800 days; plus class.
Limits: reads up to 3,000 students, 20,000 charges and 15,000 payments; exit dates need the discontinued/graduated date recorded by Phase 2 (older records without a date are counted as left only in the current status). Weekly and monthly filters are rolling/calendar, not fiscal. Owner only; teachers do not see analytics. Nothing is stored or changed.
Counts: 8 requirements, 0 complete before, 8 now. Blocked: 0. New function: tuitionAnalytics; gateway redeployed.
