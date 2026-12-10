# AZIZ One, Mark 5, ECO254: cross-reference of the 20 original controls

| Control | Where it is (Super Admin) | Server call | Test |
|---|---|---|---|
| CTRL-01 Registered teacher directory | Teacher IDs tab | adminIdentityDirectory | mark5.test.mjs ECO241 |
| CTRL-02 Registered coaching centre directory | Coaching IDs tab | adminIdentityDirectory (kind coaching) | mark5.test.mjs ECO241 |
| CTRL-03 Universal registration ID registry | Teacher IDs, Coaching IDs; one ID opens detail | adminIdentityDetail | mark5.test.mjs ECO243 |
| CTRL-04 Teacher verification management | Teacher IDs rows show verification | adminIdentityDirectory | mark5.test.mjs ECO241; existing teacher verify call |
| CTRL-05 Coaching centre verification | Coaching IDs rows | adminIdentityDirectory | mark5.test.mjs ECO241 |
| CTRL-06 Active institutional affiliations | ID detail, affiliations | adminIdentityDetail | mark5.test.mjs ECO243 |
| CTRL-07 Pending institutional invitations | ID detail, invitations | adminIdentityDetail | mark5.test.mjs ECO243 |
| CTRL-08 Rejected and expired invitations | ID detail, invitation states | adminIdentityDetail | mark5.test.mjs ECO243 |
| CTRL-09 Max school memberships | Limits and exceptions tab | adminMembershipLimitsGet/Set | membership.test.mjs ECO097 |
| CTRL-10 Max coaching memberships | Limits and exceptions tab | adminMembershipLimitsGet/Set | membership.test.mjs ECO095, ECO097 |
| CTRL-11 Authorized membership exceptions | Limits and exceptions tab | adminLimitExceptionSet/Revoke | membership.test.mjs ECO098 |
| CTRL-12 Duplicate account resolution | Disputes and duplicates tab | adminDuplicateScan, adminDisputeResolve | migration.test.mjs ECO052 to 054 |
| CTRL-13 Account suspension and reactivation | ID detail buttons | adminIdentitySetStatus, adminMembershipSetState | mark5.test.mjs ECO245 |
| CTRL-14 Employment disputes and complaints | Disputes and duplicates tab | adminDisputeList/Resolve | existing dispute tests |
| CTRL-15 Free workspace usage limits | Free usage tab | adminFairUse (limits read from the Free plan screen) | mark5.test.mjs ECO247 |
| CTRL-16 Firebase usage by institution type | Free usage tab | adminResourceReport | mark5.test.mjs ECO248 |
| CTRL-17 Teacher registration growth | Free usage tab | adminRegistrationGrowth | mark5.test.mjs ECO249 |
| CTRL-18 Coaching registration growth | Free usage tab | adminRegistrationGrowth | mark5.test.mjs ECO249 |
| CTRL-19 Invitation and membership audit logs | Audit and privacy tab | adminIdentityAudit | mark5.test.mjs ECO245, ECO250 |
| CTRL-20 Privacy and security management | Audit and privacy tab | adminPrivacySummary | mark5.test.mjs ECO252 |

## The 25 commercial controls
Not cross-referenced yet: the list of the 25 commercial controls is not in any file available to this project. When the owner supplies it (the pricing roadmap's control list), each one is added to this table the same way. Until then ECO254 is open (RB-006 in `docs/release-blockers.json`).
