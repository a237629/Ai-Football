# Phase 7F.1 Daily Pipeline Report

## Status

PASS

## Scheduler

status: SUCCESS

- Cron: `0 0 10 * * *`
- Time zone: Asia/Shanghai
- Production businessDate source: MatchTimeService; no manual date input
- Test date: 2026-08-13 through the scheduler test hook
- Pipeline run ID: 1
- Independent steps: 9/9 SUCCESS

## Budget

reset: SUCCESS

- previous businessDate inspected
- current businessDate: 2026-08-13
- limit: 20
- used: 0
- remaining: 20
- negative remaining guard: verified

## Fixture

saved: 0 new / 68 existing Raw fixtures reused

The 2026-08-13 fixture requirement was already satisfied by `HistoricalFixtureRaw`, so the collector correctly avoided an unnecessary provider call. Every calculation consumed persisted Raw rows rather than direct provider output.

## Replay

providerRequests: 0

- mode: LOCAL_REPLAY
- source: DATABASE
- fixturesLoaded: 68
- teamsResolved: 69
- formSnapshots: 138
- success: true

## Historical Form

snapshots: 138

- last5: 69
- last10: 69
- historical version: historical-form-v1
- formula unchanged

## Combo

- 70: HISTORICAL-70, source REAL_HISTORICAL_FORM
- 60: HISTORICAL-60, source REAL_HISTORICAL_FORM
- Combo Evaluation logic unchanged; automation calls the isolated Phase 7E.2 evidence path

## Observation

created: 2

- both status: OBSERVING
- modelVersion: existing-core-unchanged
- historicalVersion: historical-form-v1

## Auto Execution

0

## Failure Recovery

PASS

- An intentional 2026-08-14 negative-budget run persisted `HistoricalPipelineRun.status=FAILED` and `errorMessage=NEGATIVE_BUDGET_REMAINING:-1`.
- BUDGET_RESET was FAILED; all eight downstream steps were BLOCKED.
- The next business date, 2026-08-15, completed successfully without skipping any step.

## Dashboard API

`GET /api/historical/pipeline/status`

Returns businessDate, overall status, and each step's name, status, duration, and errorMessage.

## Decision

READY_FOR_PHASE_7F.2

Phase 7F.2 was not started.
