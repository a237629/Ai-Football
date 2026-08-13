# Phase 7F.2.2 Match Detail Sync Report

Date: 2026-08-12

## Detail API

- `GET /api/matches/{matchId}` now resolves the linked business day through official market entries and obtains the canonical event from `MatchAggregationService` via `OfficialMatchListService`.
- The response includes `aggregatedMatchId`, `displayCode`, `lotteryCodes`, `oddsSource`, `oddsAvailable`, `providerFixtureId`, and aggregated `sportteryOdds`.
- Legacy `jingcai_match` / `beidan_match` relations were removed from the detail read include and are no longer used to determine detail lottery identity.

## Lottery Display

- Paris Saint-Germain vs Aston Villa returns and displays `竞彩001 | 北单0014`.
- Raw BD code `26084-0014-A97482` is not exposed by the detail header.
- Single-market events retain `竞彩{code}` or `北单{code}`.

## Odds Source

- JC + BD overlap: `oddsSource=JC`, `oddsAvailable=true`.
- The detail response carries the aggregated genuine `SPORTTERY_HAD` and `SPORTTERY_HHAD` snapshots; the page consumes these snapshots directly instead of falling back to the old match-only odds lookup.
- Pure BD detail: `oddsSource=BD`, `oddsAvailable=false`; the UI displays `北单赛事 / 官方赔率暂未接入` and does not request JC odds.
- `oddsSource=null` hides the odds section.

## AI Binding

- Detail AI analysis, engagement actions, and downstream market queries receive `aggregatedMatchId`.
- For the verified overlap event the canonical aggregated ID is `3458`, while `providerFixtureId=1583664` is metadata only and is never used as the analysis key.
- No AI scoring/model behavior was changed.

## Verification

- Focused test `npm run test:phase7f2.2`: PASS.
- Paris detail: `displayCode=竞彩001 | 北单0014`, `oddsSource=JC`, real HAD/HHAD markets present.
- Pure BD detail: `displayCode=北单0017`, no official odds available.
- Backend build: PASS.
- Frontend TypeScript check: PASS.
- Live HTTP verification against `/api/matches/3458` and `/api/matches/3473`: PASS.

## Decision

PASS

