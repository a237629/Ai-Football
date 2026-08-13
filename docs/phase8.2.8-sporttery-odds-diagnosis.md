# Phase 8.2.8 Sporttery Odds Diagnosis

## Scope

- Business date: `2026-08-13`
- Source: China Sport Lottery official football endpoint
- Diagnostic mode: read-only; no synthetic, copied, or manually entered odds

## Root Cause

The official response and its odds are healthy. At `2026-08-13T03:14:15.201Z`, the application persisted a valid JSON response (38,908 bytes) containing 27 feed matches, 10 business-date matches, 10 published HAD markets, and 10 published HHAD markets.

The ingestion scheduler never passed its precondition. Daily Bootstrap ended as `BOOTSTRAP_FAILED` because 29 official entries could not be mapped to provider fixtures, so `businessDayReady=false`. `SportteryOddsSchedulerService` requires the whole business day to be READY before it writes odds and therefore returned `WAITING_FOR_DAILY_BOOTSTRAP` on every five-minute tick. The daily pipeline only called reconciliation and did not call ingestion. As a result, the valid raw payload never reached `SportteryOddsWriterService`, leaving zero V2 snapshots and zero reconciliation coverage.

## Layer Trace

| Layer | Input | Output | Success | Failure | Failure reason |
|---|---:|---:|---:|---:|---|
| Official source | 1 request | 1 response | 1 | 0 | — |
| HTTP response | 1 | 38,908 bytes | 1 | 0 | HTTP payload persisted |
| Raw payload | 27 feed matches | 10 business-date matches | 10 | 0 | — |
| Parser availability | 20 HAD/HHAD rows | 20 valid rows | 20 | 0 | — |
| Normalized DTO | 20 publishable markets | 0 executed | 0 | 20 | Writer was never invoked |
| Snapshot persistence | 20 publishable markets | 0 snapshots | 0 | 20 | Scheduler readiness gate |
| Reconciliation | 10 JC entries | 0 resolved | 0 | 10 | No snapshots existed |
| Aggregated match | 38 official entries | 8 matched matches | 8 | 29 unmatched entries | Provider fixture/team identity coverage |
| Match detail | 35 visible matches | 35 details | 35 | 0 | — |
| Core analysis | 8 matched matches | 0 current core snapshots | 0 | 8 | Feature/analysis generation chain incomplete |

## Official Request Evidence

- Endpoint: `getMatchListV1.qry` (`clientCode=3001`)
- Method: `GET`
- Business-date filtering: `2026-08-13` after response retrieval
- Accept: `application/json`
- Referer: official Sporttery football page
- Status: successful (payload `success=true`, `errorCode=0`)
- Content format: JSON
- Secrets: none logged; conditional headers and credentials are not persisted

## Raw Payload Evidence

- Existing raw snapshot id: `165`
- Fetched at: `2026-08-13T03:14:15.201Z`
- Feed matches: `27`
- Business-date matches: `10`
- HAD published: `10`
- HHAD published: `10`
- Raw odds fields: `h`, `d`, `a`, `goalLine`, `poolCode`, `updateDate`, `updateTime`

## Scheduler Evidence

- `SPORTTERY_ODDS_CRON_ENABLED=true`
- Scheduler interval: five minutes
- Latest status during diagnosis: `WAITING_FOR_DAILY_BOOTSTRAP`
- External requests made by odds scheduler: `0`
- Business-day state: `SOURCE_ERROR` / `BOOTSTRAP_FAILED`
- Official JC entries present: `10`
- Active JC entries: `10`

## Corrective Direction

1. Persist an odds-specific raw audit record before parsing, including HTTP metadata, payload hash, and parse status.
2. Allow Sporttery odds ingestion once official JC entries exist; unrelated fixture matching failures must not block it.
3. Invoke ingestion before reconciliation in the daily product pipeline.
4. Add startup compensation and ten-minute retry behavior until published odds resolve or the event starts.
5. Support zero-network local raw replay.
6. Separate BASIC/PARTIAL/FULL analysis coverage from formal recommendation eligibility.

