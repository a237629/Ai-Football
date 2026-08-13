# Phase 7C — Combo Data Readiness

Audit date: 2026-08-11 (Asia/Shanghai)  
Business date: `2026-08-11`  
Final classification: `PHASE7C_DATA_READINESS_INCOMPLETE`

The frozen gates remain `dataCompleteness >= 70` and `confidence >= 60`. No mock data, inferred lineup, synthetic form, threshold reduction, direct API-Football loop, paid LLM, payment, wager, or live-odds work was used. CRS/TTG/HAFU remain `SOURCE_NOT_AVAILABLE`; Phase 7C only consumes Sporttery HAD/HHAD.

## 1–10. Readiness matrix and feature coverage

Legend: `Y` = usable; `N` = absent; bookmaker column covers MATCH_WINNER/AH/OU for Bet365, Pinnacle, SBO and Betfair; standings and availability are home/away; form is home/away sample count; history is stored snapshots / temporal identities.

| Code | Match / fixture | Kickoff (UTC) | HAD/HHAD | Bookmaker | Standing | Form | H2H | Availability | History | Lineup | Completeness | Confidence |
|---|---|---|---|---|---|---|---:|---|---|---|---:|---:|
| 周二001 | 3015 / 1567328 | 10:30 | Y/Y | N/N/N | N/N | 0/0 | 0 | 0/0 | 4/2 | N | 25 | 36 |
| 周二002 | 3028 / 1607170 | 15:00 | Y/Y | N/N/N | N/N | 0/1 | 0 | 0/0 | 4/2 | N | 25 | 36 |
| 周二003 | 3042 / 1598827 | 16:00 | Y/Y | N/N/N | N/N | 1/1 | 0 | 0/0 | 4/2 | N | 30 | 39 |
| 周二004 | null / null | 16:00 | N/N | N/N/N | N/N | 0/0 | 0 | 0/0 | 0/0 | N | 0 | 0 |
| 周二005 | 3081 / 1598829 | 17:30 | Y/Y | N/N/N | N/N | 1/0 | 0 | 0/0 | 4/2 | N | 25 | 36 |
| 周二006 | null / null | 18:15 | N/N | N/N/N | N/N | 0/0 | 0 | 0/0 | 0/0 | N | 0 | 0 |
| 周二007 | 3120 / 1607173 | 18:15 | Y/Y | N/N/N | N/N | 0/1 | 0 | 0/0 | 4/2 | N | 25 | 36 |
| 周二008 | 3122 / 1607174 | 18:30 | Y/Y | N/N/N | N/N | 1/0 | 0 | 0/0 | 4/2 | N | 25 | 36 |
| 周二009 | 3191 / 1598828 | 19:00 | Y/Y | N/N/N | N/N | 0/1 | 0 | 0/0 | 4/2 | N | 25 | 36 |
| 周二010 | 3197 / 1547760 | 22:00 | Y/Y | N/N/N | N/N | 1/1 | 0 | 0/0 | 4/2 | N | 30 | 39 |

Readiness is `PARTIAL`: identity 80%; Sporttery 100% of the eight safely matched entries; bookmaker 0%; standings 0%; qualifying form 0%; availability 0%; temporal odds history 100% of matched entries; average completeness 26.25 across the eight analysable matches. Bet365, Pinnacle, SBO and Betfair each have 0/8 coverage for each of MATCH_WINNER, ASIAN_HANDICAP and OVER_UNDER.

Completeness components are audited independently: Sporttery 0/20, bookmaker 0/20, standings 0/15, recent form 0/15 (partial samples currently contribute 0 or 5 under the existing builder), H2H 0/5, availability 0/10, lineup 0/10, odds history 0/5. The eight matched rows currently receive Sporttery 20, history 5, and on 周二003/010 partial form 5. With lineup unimplemented, the honest theoretical maximum remains 90, so the threshold must not be lowered.

Missing-data classification:

- `DATA_NOT_COLLECTED`: bookmaker PRE_MATCH, exact league/team standings, player availability.
- `DATA_NOT_AVAILABLE`: fewer than three recent-form matches, H2H natural absence, lineup, and the identities for 周二004/006.
- `DATA_EXISTS_NOT_WIRED`: no unresolved case remains after this change. Stored Sporttery Latest data and `lastSeenAt` are now consumed correctly; history counts only repeated temporal observations, not multiple market identities from one capture.
- `MATCH_IDENTITY_INCOMPLETE`: 周二004 and 周二006. They are deliberately not hard-bound to a guessed Match.

`TEAM_STANDINGS_CRON_ENABLED=false` and `TEAM_AVAILABILITY_CRON_ENABLED=false` were observed and left unchanged. Existing scheduler contracts were not modified or silently enabled. PRE_MATCH remains governed only by its planner → due node → worker path; Phase 7C made zero direct API-Football requests.

## 11–21. Sporttery controlled scheduler

11. The theoretical no-lineup ceiling is 90; frozen minimum remains 70.  
12. New flag: `SPORTTERY_ODDS_CRON_ENABLED`.  
13. Default is `false`; only normalized exact text `true` enables it.  
14. The scheduler requires current-business-date `BUSINESS_DAY_READY`, otherwise returns `WAITING_FOR_DAILY_BOOTSTRAP`.  
15. Supervisor and real current-day feed cadence are five minutes; scope is current `businessDate` plus JINGCAI only.  
16. Dedicated PostgreSQL advisory transaction lock key `17462007`; losing instances return `SKIPPED_LOCKED` at request cost 0.  
17. Disabled real tick at 16:15 returned `SPORTTERY_ODDS_CRON_DISABLED_SAFE`, external requests 0.  
18. Enabled real tick at 16:20 fetched 10 matches with one Sporttery request, HAD 10, HHAD 10, source rows 50, and updated 20 Latest rows. This maps to `CURRENT_DAY_SPORTTERY_ODDS_SUCCESS`.  
19. Real repeated multi-instance tick at 16:30 produced one `SKIPPED_LOCKED` and one success. With unchanged source odds it created 0 snapshots, reported 20 unchanged markets, and updated 20 Latest rows.  
20. `OddsLatestV2.lastSeenAt` advanced from `2026-08-11T08:20:00.673Z` to `2026-08-11T08:30:00.299Z`; absent provider `sourceUpdatedAt` is not fabricated.  
21. Analysis and combo freshness now use `sourceUpdatedAt ?? lastSeenAt ?? capturedAt`. The 600-second CURRENT policy is unchanged.

The first post-contract tick created 20 snapshots because sell/pool suspension status changed from legacy null to explicit source-derived false. The next unchanged real tick created zero, proving post-migration idempotency without snapshot inflation.

## 22–31. Feature, analysis, candidate and combo outcome

22. New immutable FeatureSnapshots were generated only for safely matched, SCHEDULED, pre-kickoff JINGCAI matches; old snapshots were not overwritten.  
23. New `AI_ANALYSIS_V1` snapshots were generated for exactly eight safely matched JINGCAI matches. A scope bug that previously admitted BEIDAN entries was fixed.  
24. Initial Phase 7C audit completeness was 25/30 for analysable rows after honest temporal history became available; regeneration remained 25/30 because no new fundamentals/bookmaker data appeared. Relative to the pre-Sporttery Phase 7B baseline, the real stored-data path raises rows from 0/5 to 25/30.  
25. Wiring `lastSeenAt` removes the false-stale penalty: confidence changed from 26/29 during the original audit to 36/39, and a subsequent regeneration remains 36/39.  
26. Candidate legs: 0 because every row is below both 70 completeness and 60 confidence.  
27. CONSERVATIVE combos: 0.  
28. BALANCED combos: 0.  
29. AGGRESSIVE combos: 0.  
30. Real combo: none published; `NO_VALID_COMBO` is the only honest outcome. No synthetic score or mock combo was created.  
31. Same-match regression returned `REJECTED_SAME_MATCH`.

## 32–40. Locking, Challenge, memberships and dashboard

32. Existing publication contract still stores `sportterySnapshotId`, official locked odds and `lockedAt`; no qualifying plan existed to exercise a new lock.  
33. Current odds can continue moving independently while historical locked odds and historical total odds remain immutable.  
34. PUBLIC TEN_X Day 1 remains `DRAFT_NO_ACTION`, plan status `DRAFT`, reason `NO_VALID_COMBO`; no fake main plan was selected.  
35. `DRAFT → LOCKED` remains allowed only before cutoff when a legal BALANCED combo appears; terminal LOCKED/SETTLED/NO_ACTION_LOCKED history is never rewritten.  
36. No stake was assigned. The existing future rule remains 5% of virtual balance (50 when balance is 1000) only after a real main plan locks.  
37. FREE remains the public-Challenge marketing view with selections hidden as `LOCKED_FOR_PRO`.  
38. PRO remains the full today Combo and Challenge-selection view.  
39. PRO_PLUS remains personal Challenge plus Trading Lab; no payment integration was added.  
40. Dashboard now renders the best actually existing combo per mode and the Challenge marketing/status card. With zero plans it truthfully shows that no combination reached model filters; ordinary users do not see internal coverage diagnostics.

## 41–48. API, cost, protection, verification and conclusion

41. Added read-only authenticated admin endpoint `GET /admin/phase7/readiness?businessDate=`. It reads PostgreSQL only and returns `NOT_READY|PARTIAL|READY`, matrix rows, coverage and average completeness. Added scheduler status endpoint `GET /admin/odds-v2/sporttery/scheduler/status`.  
42. Phase 7C direct API-Football requests: 0. Existing independent schedulers were not bypassed.  
43. Sporttery cost is explicit per operation: disabled tick 0; lock loser 0; each successful enabled cron tick 1; the separate Phase 7B idempotency regression made 2 Sporttery calls. Scheduler logs persist requestCount, sourceRows, changedMarkets, unchangedMarkets and duration.  
44. LLM requests: 0.  
45. Phase 6 protected: `DAILY_OFFICIAL_BOOTSTRAP_ENABLED=true`; Cursor, Bootstrap and Matcher contracts were not changed.  
46. PREMATCH protected: no direct `/odds?fixture=` loop and no provider request was introduced for completeness chasing.  
47. Verification commands all PASS: `test:phase7c-readiness`; `test:phase7b-real-canary` including idempotency and same-match rejection; backend build; frontend production build; backend `tsc --noEmit`; frontend `tsc --noEmit`; `prisma validate`.  
48. Conclusion: scheduler control, real-tick behavior, locking, freshness and existing-data wiring pass, but bookmaker, standings, qualifying form and availability data are genuinely insufficient. Frozen quality gates correctly produce zero candidates.

## Final conclusion

`PHASE7C_DATA_READINESS_INCOMPLETE`

This is not `PHASE7C_FEATURE_PIPELINE_NOT_APPROVED`: the identifiable existing-but-not-wired issues were corrected and verified. It is not `PHASE7C_REAL_COMBO_PUBLICATION_PASS`: maximum honest completeness is 30 and maximum confidence is 39, so no legal real Combo or PUBLIC Challenge lock exists.
