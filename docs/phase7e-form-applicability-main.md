# Phase 7E Main — Historical Form Backfill + Feature Applicability V2 + Real Combo Re-Evaluation

Execution date: 2026-08-11 (Asia/Shanghai)  
Business date: `2026-08-11`  
Final classification: `PHASE7E_HISTORICAL_DATA_NOT_APPROVED`

The independent Availability UI acceptance record remains frozen in `docs/phase7e-form-applicability.md` with classification `PHASE7E_AVAILABILITY_DISPLAY_RULE_PASS`. This report does not replace it.

Quality gates remain `normalizedCompleteness >= 70` and `confidence >= 60`. No threshold, mock Combo, synthetic match, name-search binding, lineup, news, injury Provider, paid LLM, payment, wager or LIVE odds feature was introduced.

## 1–5. Team Audit, TeamDataSource verification, existing coverage and dry plan

Scope was limited to the eight safely matched `JINGCAI` matches for the current business date. They involve 16 canonical teams. Fourteen have a verified `TeamDataSource(providerName=API_FOOTBALL)` and were eligible. Gangwon FC and Gamba Osaka have no verified mapping and were excluded without name search.

| Team ID | Canonical team | Provider team ID | Verified | FINISHED before | FINISHED after |
|---:|---|---:|---:|---:|---:|
| 7651 | Levski Sofia | 646 | yes | 1 | 3 |
| 7825 | Independ. Rivadavia | 473 | yes | 1 | 1 |
| 8358 | Bodo/Glimt | 327 | yes | 1 | 2 |
| 8777 | Kairat Almaty | 664 | yes | 0 | 1 |
| 9189 | NEC Nijmegen | 413 | yes | 1 | 3 |
| 9421 | Mjallby AIF | 2240 | yes | 1 | 3 |
| 13688 | Sturm Graz | 637 | yes | 1 | 2 |
| 13768 | Sparta Praha | 628 | yes | 1 | 2 |
| 13832 | Slovan Bratislava | 656 | yes | 0 | 1 |
| 13914 | Union St. Gilloise | 1393 | yes | 1 | 2 |
| 14126 | Fluminense | 124 | yes | 1 | 1 |
| 21298 | Olympiakos Piraeus | 553 | yes | 0 | 1 |
| 21380 | Fenerbahçe | 611 | yes | 0 | 1 |
| 21517 | Lyon | 80 | yes | 0 | 1 |
| 21165 | Gangwon FC | — | no | 0 | 0 |
| 361 | Gamba Osaka | — | no | 0 | 0 |

Initial dry plan:

- eligible teams: 14;
- already sufficient: 0;
- need backfill: 14;
- estimated requests: 14;
- observed quota: CURRENT, 7403 remaining;
- hard Historical Form budget: 20.

## 6–8. Quota, advisory lock and request cost

The implementation reuses `OddsBudgetGuard`, API-Football quota freshness, the shared API request rate gate and the existing `ApiFootballProvider`. Stale or unknown quota fails closed. No second client was created.

Historical Form uses independent PostgreSQL advisory transaction lock key `17462008`. A lock loser returns `SKIPPED_LOCKED` at request cost 0.

The controlled canary used 14 API-Football requests and no quota-refresh request. During the Phase 7E execution window:

| Request category | Phase 7E added requests |
|---|---:|
| Historical Form | 14 |
| PREMATCH Scheduler | 0 |
| Standings Scheduler | 0 |
| Availability Scheduler | 0 |
| Sporttery Scheduler | 0 |
| LLM | 0 |

The implementation now accounts for cumulative same-business-date Historical Form cost. The canary consumed 14 of 20, leaving six; an estimated retry larger than the remainder is blocked before any request.

## 9–13. Fixtures, FINISHED filter, deduplication, persistence and idempotency

Canary result:

| Metric | Value |
|---|---:|
| Raw fixtures | 70 |
| Strict FINISHED fixtures | 70 |
| Unique API-Football fixture IDs | 64 |
| Created Match rows | 9 |
| Updated Match rows | 0 |
| Created DataSource rows | 9 |
| Existing fixtures | 0 |
| Safely rejected opponent mappings | 55 |

All accepted rows passed `status === FINISHED` and `kickoff < generatedAt`. LIVE, SCHEDULED and POSTPONED rows cannot enter Form.

The same fixture returned through both teams is deduplicated by the API-Football external fixture ID. Persistence uses canonical `Match` plus `DataSource`; it creates no `OfficialMarketEntry`, so Today Matches remains official-market driven.

Fifty-five unique fixtures contained an opponent for which no verified Provider identity could be attached to an existing canonical Team under the no-name-binding rule. They were rejected instead of guessed. The service has subsequently been hardened so a future new opponent can receive a provider-ID-backed distinct canonical identity without binding an existing Team by name; the current-day canary was not repeated because doing so would exceed the approved cumulative budget.

The immediate second execution produced:

- API requests: 0;
- created Match: 0;
- created DataSource: 0.

## 14–16. Recent Form before/after and Look-Ahead audit

| Code | HOME before → after | AWAY before → after | Both >= 3 |
|---|---:|---:|---:|
| 周二001 | 0 → 0 | 0 → 0 | no |
| 周二002 | 0 → 1 | 1 → 3 | no |
| 周二003 | 1 → 2 | 1 → 2 | no |
| 周二005 | 1 → 3 | 0 → 1 | no |
| 周二007 | 0 → 1 | 1 → 3 | no |
| 周二008 | 1 → 2 | 0 → 1 | no |
| 周二009 | 0 → 1 | 1 → 2 | no |
| 周二010 | 1 → 1 | 1 → 1 | no |

No match reached the frozen requirement that both teams have at least three samples. Therefore the Form model remained outside the Ensemble and earned zero Form points.

Five stored-history look-ahead samples:

| Match / fixture | Kickoff UTC | Feature generatedAt UTC | Result |
|---|---|---|---|
| 3224 / 1598826 | 2026-08-04 18:00 | 2026-08-11 10:12:40 | PASS |
| 3223 / 1607165 | 2026-08-05 18:00 | 2026-08-11 10:12:40 | PASS |
| 3222 / 1494221 | 2026-07-25 15:30 | 2026-08-11 10:12:40 | PASS |
| 3221 / 1607168 | 2026-08-04 16:00 | 2026-08-11 10:12:40 | PASS |
| 3220 / 1560680 | 2026-07-18 12:00 | 2026-08-11 10:12:40 | PASS |

All eight new Feature snapshots also satisfy `generatedAt < currentMatch.kickoff`.

## 17–22. Applicability contract and component semantics

Feature Applicability V2 defines exactly four states:

- `AVAILABLE`;
- `MISSING`;
- `UNKNOWN`;
- `NOT_APPLICABLE`.

Only strict structural non-applicability removes a component weight. Provider errors, timeouts, quota blocks, missing season and missing Team mapping remain `MISSING`. Regression tests explicitly confirm that `HTTP_ERROR` and `TEAM_MAPPING_REQUIRED` cannot become `NOT_APPLICABLE`.

Standings audit uses completed scheduler log 988 and detailed Provider log 987:

| Code | Competition / leagueId | Provider result | Decision | Evidence |
|---|---|---|---|---|
| 周二001 | AFC Champions League Elite / 17 | NO_DATA, raw 0 | NOT_APPLICABLE | Provider confirmed no table for season 2026 |
| 周二002 | UEFA Champions League / 2 | NO_DATA, raw 0 | NOT_APPLICABLE | Provider confirmed no table for season 2026 |
| 周二003 | UEFA Champions League / 2 | NO_DATA, raw 0 | NOT_APPLICABLE | same Provider observation |
| 周二005 | UEFA Champions League / 2 | NO_DATA, raw 0 | NOT_APPLICABLE | same Provider observation |
| 周二007 | UEFA Champions League / 2 | NO_DATA, raw 0 | NOT_APPLICABLE | same Provider observation |
| 周二008 | UEFA Champions League / 2 | NO_DATA, raw 0 | NOT_APPLICABLE | same Provider observation |
| 周二009 | UEFA Champions League / 2 | NO_DATA, raw 0 | NOT_APPLICABLE | same Provider observation |
| 周二010 | CONMEBOL Libertadores / 13 | SUCCESS; both local standings present | AVAILABLE, earned 15 | real HOME+AWAY rows |

Availability remains `UNKNOWN`, earns 0 and stays in the denominator when zero reliable rows exist. It is never `NOT_APPLICABLE`. The frozen UI rule still hides the empty public module.

Lineup remains `MISSING / NOT_COLLECTED`, earns 0 and stays in the denominator. Natural H2H absence remains `MISSING`, earns 0/5 and remains applicable.

## 23–28. MATCH_FEATURE_V2, completeness and confidence

Eight immutable `MATCH_FEATURE_V2` snapshots and eight new `AI_ANALYSIS_V1` snapshots were created. Existing `MATCH_FEATURE_V1` and old analyses were not overwritten. Each new analysis records `featureVersion=MATCH_FEATURE_V2` through its immutable feature relation and model output.

The V2 breakdown stores, for every component, `name`, `weight`, `status`, `earned` and `reason`, plus:

```text
normalizedCompleteness = rawEarned / applicableMaximum × 100
```

| Code | Before | Raw earned | Applicable max | Normalized | Form H/A | Confidence |
|---|---:|---:|---:|---:|---:|---:|
| 周二001 | 25 | 45 | 85 | 52.94 | 0/0 | 66 |
| 周二002 | 25 | 50 | 85 | 58.82 | 1/3 | 60 |
| 周二003 | 30 | 50 | 85 | 58.82 | 2/2 | 59 |
| 周二005 | 25 | 50 | 85 | 58.82 | 3/1 | 60 |
| 周二007 | 25 | 50 | 85 | 58.82 | 1/3 | 67 |
| 周二008 | 25 | 50 | 85 | 58.82 | 2/1 | 66 |
| 周二009 | 25 | 50 | 85 | 58.82 | 1/2 | 57 |
| 周二010 | 30 | 60 | 100 | 60.00 | 1/1 | 56 |

Confidence was recomputed using the existing Completeness, model agreement, market coverage and stale-risk formula. No row was assigned 60 merely for approaching the completeness gate. Sporttery was stale at re-evaluation time, so the existing stale penalty correctly remained active.

## 29–35. Candidate legs, modes, Combo and locking

Candidate requirements remained unchanged: completeness 70, confidence 60, CURRENT Sporttery, SCHEDULED, pre-kickoff and official odds present.

- qualifying matches: 0;
- candidate legs: 0;
- HAD candidates: 0;
- HHAD candidates: 0;
- CONSERVATIVE plans: 0;
- BALANCED plans: 0;
- AGGRESSIVE plans: 0;
- real Combo: none;
- result: `NO_VALID_COMBO`.

The distinct-match guard remains in place; same-match combinations are rejected before publication. No ComboPlan or ComboLeg was created, so there are no locked odds to mutate. The existing immutable `officialOdds`, `lockedAt` and `sportterySnapshotId` contract remains unchanged.

## 36–39. 18:00 cutoff, PUBLIC TEN_X, Dashboard and Membership

The fixed public Challenge cutoff is `2026-08-11T18:00:00+08:00`. Execution occurred after that cutoff. Day 1 had no previously locked legal plan and was therefore persisted as:

- status: `NO_ACTION_LOCKED`;
- reason: `NO_VALID_COMBO`;
- balance before/after: 1000 / 1000;
- virtual stake: 0.

A future post-cutoff Today Combo may still be published for research when legal, but cannot be attached to Day 1 PUBLIC Challenge. No such Combo existed here.

Dashboard semantics remain “今日无符合模型条件的正式挑战方案”, not failure. FREE / PRO / PRO_PLUS behavior and visibility are unchanged.

## 40–42. Cost, Phase 6 protection and build

Historical Form was the only new external request source in this execution and used 14/20. No direct per-fixture bypass loop, team search, LLM or Provider duplication was used.

Phase 6 remains protected: `DAILY_OFFICIAL_BOOTSTRAP_ENABLED=true`; the 10:15 slot, Cursor and Matcher were not changed or cleared. Existing Team Availability behavior and the Availability display acceptance patch remain frozen.

Final verification:

- backend `npm run build`: PASS;
- frontend `npm run build`: PASS;
- backend `npx tsc --noEmit`: PASS;
- frontend `npx tsc --noEmit`: PASS;
- `prisma validate`: PASS;
- Applicability error/mapping regression: PASS;
- Historical Form second-run no-create regression: PASS;
- frontend runtime `GET /login`: HTTP 200.

## 43. Final conclusion

Historical Form planning, quota protection, shared Provider usage, advisory locking, FINISHED filtering, look-ahead protection, deduplication, immutable Feature V2, strict applicability, Challenge cutoff and Combo re-evaluation are implemented.

However, the first controlled canary could safely persist only 9 of 64 deduplicated historical fixtures because 55 opponent identities could not be attached without violating the no-name-binding rule. No current match achieved qualifying Form on both sides; the maximum normalized completeness was 60, zero candidates were produced, and no real Combo exists.

The remaining six-request budget is insufficient for a compliant full retry, so no additional external request was made.

Final classification: `PHASE7E_HISTORICAL_DATA_NOT_APPROVED`.
