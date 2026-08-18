# Phase 7F.2.1 Report

Date: 2026-08-12  
Scope: Match aggregation, lottery identifiers, team-logo fallback, odds mapping and match-card display only.

## Duplicate Merge

before: 9 official market entries

after: 6 unique MatchCards

removedDuplicates: 3

- Paris Saint-Germain vs Aston Villa is returned once.
- Merge priority is provider fixture ID, followed by linked match identity and canonical home/away/date/kickoff identity.
- Near-identical normalized provider team names are accepted only with the same business date and kickoff tolerance; lottery codes are never used as the unique match key.
- Runtime audit output: `logs/match-deduplicate.log`.

## Lottery Code

JC:

- Raw `周三001` is normalized to `001` and displayed as `竞彩001`.
- JC-filter result is sorted numerically: `001, 002, 003`.
- A JC-filter response contains only the JC display/official code.

BD:

- Raw `26084-0014-A97482` is normalized to `0014` and displayed as `北单0014`.
- BD-filter result is sorted numerically: `0014, 0015, 0016, 0017, 0018, 0019`.
- A BD-filter response contains only the BD display/official code.

Merged example: `竞彩001 | 北单0014`.

## Logo

success:

- Palmeiras (`帕尔梅拉斯`) resolves to its cached/provider team logo.
- The fallback chain is match/official logo, provider/team-identity logo, translation/history cache, then a visible football icon.
- Empty circular placeholders are no longer rendered.

## Odds

JC:

- All three current JC fixtures resolve two genuine sporttery markets from stored snapshots.
- Odds matching checks every aggregated match ID plus official-market-entry ID and fixture ID.
- JC+BD overlap fixtures use `oddsSource: "JC"`.
- Missing real JC odds are rendered as `赔率暂未更新`; no synthetic odds are generated.

BD:

- Pure BD fixtures return `oddsSource: null`, `oddsAvailable: false` and no sporttery odds.
- The card renders `北单赛事 官方赔率暂未接入` instead of an odds module.

## Sorting

- All matches: kickoff-time ascending.
- JC filter: normalized JC code ascending.
- BD filter: normalized BD code ascending.

## API

- Added compatible route: `GET /api/matches/today`.
- Existing `/matches/today`, `/matches/jingcai` and `/matches/beidan` routes remain available.
- Response items include `providerFixtureId`, `lotteryCodes`, `displayCode`, `oddsSource`, `oddsAvailable` and `logoStatus`.

## Verification

- Backend build: PASS
- Frontend production compilation: PASS
- Frontend TypeScript (`tsc --noEmit`): PASS
- Focused verification (`npm run test:phase7f2.1`): PASS
- Live HTTP verification against the restarted backend: PASS
- Live counts: `originalCount=9`, `afterMergeCount=6`, `removedDuplicates=3`

## Decision

PASS

