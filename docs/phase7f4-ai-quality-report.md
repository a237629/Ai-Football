# Phase 7F.4 Report

## Status

PASS — the AI detail quality layer is active on `analysis-v2` and explains existing data without changing prediction, risk, Historical Form, or Combo logic.

## Explanation Layer

- Added `AIAnalysisExplanationService`.
- Input identity is `aggregatedMatchId` only.
- Reads existing Historical Form snapshots, real odds history, persisted risk result, canonical team IDs, H2H matches, and Observation membership.
- Generated text avoids guaranteed-win, guaranteed-profit, or certainty language.

## Advantages

- Produces 1–5 concise evidence-backed advantages.
- Paris example: 40% recent home win rate, away goals-against exceeding goals-for, and a genuinely observed home-win odds decrease.

## Risks

- Produces 2–5 concise factors.
- Paris example: limited away sample, recent home defensive balance, and missing persisted risk result.
- No risk is recalculated; missing persisted risk remains `UNKNOWN`.

## Odds Trend

- Queries genuine SPORTTERY snapshot history through match ID, official-entry IDs, and provider fixture ID.
- Compares earliest and latest stored selections.
- Paris HAD has four real time points; HHAD has three.
- One-point or unchanged markets explicitly return `盘口暂无明显变化`.
- Pure BD returns `北单赛事暂无官方赔率` and an empty market list.

## Team Comparison

- Compares the existing five-match snapshot: matches, W/D/L, win rate, goals for, and goals against.
- Paris: 5 matches, 40% win rate, 5 scored/6 conceded.
- Aston Villa: one available match, 0% win rate, 1 scored/2 conceded; the limited sample is disclosed.

## H2H

- Reads up to five real finished meetings.
- Paris vs Aston Villa currently has no stored H2H rows, so the API/UI displays `历史交锋数据不足`.
- No simulated H2H data is generated.

## Confidence

- AI analysis confidence is separate from prediction probability.
- Weighting: data completeness 40%, historical sample 30%, odds information 20%, other persisted information 10%.
- Paris verified confidence: `77/100` (`40 + 17 + 20 + 0`).

## Cache

- Uses existing `MatchAnalysisDetailSnapshot`.
- New version: `analysis-v2`.
- Cache key: `aggregatedMatchId + businessDate + analysisVersion`.
- Existing `analysis-v1` remains stored; repeated v2 requests hit one v2 row.

## AUTO_EXECUTION

- Remains disabled.
- Verification: `AUTO_EXECUTION=0`, response `autoExecution=false`.

## Verification

- Backend build: PASS.
- Frontend TypeScript: PASS.
- `npm run test:phase7f4`: PASS.
- Paris: advantages, risks, real odds trend, comparison, honest H2H state, and confidence all PASS.
- Pure BD: no odds trend fabrication and no JC odds access path.

## Decision

PASS

