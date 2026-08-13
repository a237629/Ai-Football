# Phase 7F.3 Report

## Status

PASS — the match-detail AI layer now loads by `aggregatedMatchId` and never uses provider fixture or lottery identifiers as its analysis key.

## Analysis API

- Added `GET /api/matches/{aggregatedMatchId}/analysis`.
- Added the isolated `MatchAnalysisDetailSnapshot` projection cache.
- Cache identity is unique on `aggregatedMatchId + businessDate + analysisVersion`.
- `analysisVersion` is `analysis-v1`; repeated reads return the same snapshot.
- Existing core `MatchAnalysisSnapshot` remains the read-only source of model scores. No score is fabricated when a core snapshot is absent.

## Match Detail

- AI section now renders comprehensive score, Historical Form, odds interpretation, opportunity/risk factors, risk level, and optional Observation status.
- Missing score data displays `正在等待数据完善`, not `AI分析未生成` and not a blank module.
- Opportunity text avoids guaranteed-win or guaranteed-profit wording.

## Historical Form

- Existing `HistoricalFormSnapshot` rows are consumed without modifying Historical Form v1.
- Both 5-match and 10-match windows display W/D/L, goals for, goals against, and stored-data trend.
- Paris verified data: 5 matches `2-1-2`, 10 matches `5-3-2`.

## Odds

- JC detail consumes aggregated genuine sporttery snapshots and displays HAD/HHAD selections.
- Initial/current values and direction are explicitly exposed; a single stored point is marked `UNCHANGED` rather than inventing movement.
- Pure BD returns `source=BD`, no markets, and the UI displays `北单赛事暂无官方赔率`.
- Pure BD does not request JC odds.

## Risk

- Risk is read from the existing persisted risk result only.
- If no existing risk result is present, the API returns `UNKNOWN` and the UI shows `正在等待数据完善`.
- No risk calculation or score formula was introduced or changed.

## Observation

- Existing `ObservationCombo.selection` is read to detect whether either aggregated match team belongs to a 70/60 observation plan.
- Matching rows show tier and `OBSERVING`; otherwise the section is omitted.
- No Combo Evaluation behavior was changed.

## AUTO_EXECUTION

- Remains disabled.
- Verification found `AUTO_EXECUTION=0`.
- The detail API explicitly reports `autoExecution=false` and performs no execution mutation.

## Verification

- `npm run test:phase7f3`: PASS.
- Backend build: PASS.
- Frontend TypeScript: PASS.
- Paris: correct aggregated ID, Historical Form and JC HAD/HHAD odds; score/risk safely wait for a core snapshot.
- Pure BD: normal analysis response, no JC market request/data.
- Cache: one row for `3458:2026-08-12:analysis-v1` after repeated requests.

## Decision

PASS

