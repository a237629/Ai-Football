# Phase 8.2.8 Report

## Status

PASS

Business date: `2026-08-13`

## Root Cause

竞彩赔率 0% 的真正根因不是官方未发布，也不是旧 Parser 字段失效。官方 Raw 在 `2026-08-13T03:14:15.201Z` 已包含当天 10 场、10 个 HAD 和 10 个 HHAD。

生产链路被错误的调度前置条件阻断：Daily Bootstrap 因 29 条官方记录未能关联 Provider fixture 而成为 `BOOTSTRAP_FAILED`，赔率 Scheduler 又要求整个 Business Day 必须 READY，导致每次 Tick 都以 `WAITING_FOR_DAILY_BOOTSTRAP` 退出。Daily Pipeline 只执行 Reconciliation，没有先执行 Ingestion，因此有效 Raw 永远没有进入赔率 Writer。

修复后，赔率采集只依赖当前业务日存在官方 JC entries；Daily Pipeline 顺序调整为 Ingestion → Reconciliation；启动时自动补偿，未完成项每 10 分钟重试。

## Official Odds Request

- requests: 2（启动补偿 1 + 13:10 自动 Retry 1）
- success: 2
- failed: 0
- method: GET
- endpoint: `getMatchListV1.qry`
- response: JSON / HTTP 200
- businessDate filter: `2026-08-13`
- feed matches: 27
- business-date matches: 10
- secret headers: redacted / not persisted

## Raw Persistence

- rawResponses: 3（诊断期旧 Raw 回收 1，启动补偿 1，自动 Retry 1）
- persisted: 3
- persistent table: `sporttery_odds_raw_snapshot`
- persistence point: HTTP body read completed, before `JSON.parse`
- fields: endpoint, method, redacted headers, status, content type, length, payload, hash, fetchedAt, parseStatus, parseError
- payload-hash idempotency: PASS
- latest parseStatus: `PARSED`
- local replay external requests: 0

## Retry Canary

- startup recovery: `2026-08-13T04:51:17.794Z`, SUCCESS
- scheduler retry: `2026-08-13T05:10:07.815Z`, SUCCESS
- scheduler requestCount: 1
- retry feed matches: 10
- retry HAD available: 10
- retry HHAD available: 10
- inserted changed snapshots: 2
- deduplicated unchanged snapshots: 18
- latest pointers updated: 20
- status updated: `CURRENT_DAY_SPORTTERY_ODDS_SUCCESS`
- retry interval: 10 minutes

## Parser

- input: 10 real official matches / 20 HAD+HHAD market rows
- parsed: 10 matches / 20 markets / 60 selections
- failed: 0
- format: JSON
- normalized market keys: `SPORTTERY_HAD`, `SPORTTERY_HHAD`
- direction: `h → HOME`, `d → DRAW`, `a → AWAY`
- unavailable fields: remain null; no guessed values

## HAD

- published: 10
- resolved: 10
- coverage: 100%

## HHAD

- published: 10
- resolved: 10
- coverage: 100%

## Reconciliation

- resolved: 10
- pending: 0
- failed: 0
- exact association: 20 market snapshots by `officialMarketEntryId`
- fallback used: 0

## Analysis Funnel

- official: 35 aggregated official matches
- basic: 34
- partial: 1
- full: 0
- basic + partial coverage: 100%
- analysis-v2: 35 / 35 (100%)
- decision snapshots: 8 matched matches
- decision coverage for eligible data: 100%

`FULL=0` reflects that no current match has the complete Historical Form + Odds + Risk + Core set. No complete-data match failed FULL generation, so the complete-data success gate has no failed eligible row. BASIC/PARTIAL results never synthesize missing odds and are not permitted to become an A-grade formal pick.

## Analysis Blocking Reasons

- MISSING_TEAM_IDENTITY: 27
- MISSING_HISTORICAL_FORM: 7
- MISSING_ODDS: 0 primary blockers
- MISSING_CORE_ANALYSIS: 1
- MISSING_RISK: 0 primary blockers
- OTHER: 0

Historical Form Daily Pipeline for the business date is `SUCCESS`; replay, identity, form calculation, observation creation, and report steps all completed. The remaining team/form gaps belong to official-only events without a safe Provider identity and are intentionally not guessed.

## AI Picks

- formal: 0
- observation: 5 (ALL access pool)
- re-evaluation: SUCCESS
- interpretation: formal zero is the unchanged model/quality decision, not a broken odds pipeline

## Combo

- formal: 0
- observation: 0
- re-evaluation: SUCCESS / `NO_VALID_COMBO`
- rejected reason: no candidate reached existing completeness/confidence/market constraints
- thresholds changed: no

## Challenge

- currentDay: 3
- formalPlan: none
- observation: none promoted into assets or results
- state: `DRAFT_NO_ACTION`
- reason: no combination reached the formal challenge standard

## Regression

- detail: PASS, 35 / 35
- logo: PASS, resolved canonical teams 16 / 16
- avatar: PASS (Phase 8.2.7 regression)
- challenge: PASS, Day 3
- AI picks: PASS
- Historical Form: PASS / daily run idempotent
- observation: PASS
- backend build: PASS
- frontend build: PASS

## AUTO_EXECUTION

OFF

## Decision

READY_FOR_PHASE_8_3

All required production gates are satisfied:

- official odds root cause identified
- durable pre-parser Raw persistence available
- real Raw local replay works with zero external requests
- published HAD/HHAD resolved rate = 100%
- match detail availability = 100%
- BASIC + PARTIAL analysis coverage = 100%
- complete-data FULL generation has no failed eligible match
- eligible Decision coverage = 100%
- AI Picks and Combo re-evaluated without threshold changes
- Challenge synchronized
- AUTO_EXECUTION remains OFF

Remaining non-gating data work: 27 official-only matches still need safe Provider/team identity resolution before they can progress beyond BASIC. Recommended continuation is identity evidence expansion and normal budget-controlled Historical Form collection; do not infer identities or lower formal thresholds.
