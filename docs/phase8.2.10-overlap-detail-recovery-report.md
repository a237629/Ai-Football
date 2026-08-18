# Phase 8.2.10 Overlap Detail Recovery Report

## Status

READY

## Root Cause

- Overlap aggregation trusted stale fixture/match references and used a prohibited fuzzy raw-name fallback.
- Detail routing conflated source `officialEntryId` with aggregate identity.
- Bound matches could receive reduced `OFFICIAL_ONLY` detail structures, causing frontend nested-field exceptions.

## Aggregation Fix

- Added `OfficialMarketOverlapResolver`.
- Resolution order: compatible provider fixture; compatible existing Match; canonical home/away + business date + 10-minute kickoff tolerance; verified canonical aliases.
- Provider references contradicted by canonical teams are rejected.
- No code-only, raw Chinese name-only, or global fuzzy merge remains.
- League identity retains canonical league and competition stage metadata.

## Stable Identity

- Added persistent `OfficialMatchAggregate` and `OfficialMarketEntry.aggregateId` 1:N relation.
- Stable `detailMatchId` is derived from aggregate identity and does not change when provider data is enriched.
- `aggregatedMatchId` remains the real positive Match ID for AI/Decision/Favorite/Follow when available.

## List / Filter / Detail

- All mode: dual entries display `竞彩xxx | 北单xxxx`.
- JC filter: one JC code only, numerically sorted.
- BD filter: one BD code only, numerically sorted.
- Frontend list consumes backend `lotteryCodes`, `marketTypes`, `displayCode`, `detailMatchId`.
- All 31 visible details return HTTP 200.

## Odds

- JC + BD aggregate: `oddsSource = JC`.
- Pure BD: no odds module; official odds unavailable state retained.
- No fake frontend odds were introduced.

## Verification

- JC: 10
- BD: 28
- Overlap: 7
- Union: 31
- Count invariant: PASS
- Stable identity on repeated reads: PASS
- Visible detail 200: 31/31
- Logo missing: 0/62 team slots
- Frontend production build: PASS
- Backend build: PASS
- Automated overlap tests: PASS (alias-different overlap, exact canonical overlap, same raw name/different canonical team rejection)
- Authenticated browser smoke: PASS
- Sidebar/toggle implementation untouched; Phase 8.2.9 state behavior preserved.
- AI/Decision/Favorite/Follow use real `aggregatedMatchId`; OFFICIAL_ONLY does not send route IDs into these bindings.
- Challenge, membership, payment and model logic unchanged.

## AUTO_EXECUTION

OFF

## Decision

READY
