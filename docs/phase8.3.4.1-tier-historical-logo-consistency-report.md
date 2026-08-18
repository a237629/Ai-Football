# Phase 8.3.4.1 Report

## Status

PASS

## Business Date

- date: `2026-08-17`
- visibleMatches: 31
- officialEntries: 36
- canonicalMatches: 18
- scannedMatches: 17（产品日报）；18 个 canonical match 均有最新权威 DecisionTier
- businessDateUnified: PASS（Today Matches、AI Analysis、Featured、Combo、Challenge、Historical Form 均使用同一竞彩业务日）

说明：附件中的 59 场、142 个球队槽属于此前业务日。本文的 before/after 均固定比较当前业务日 `2026-08-17`，不混用不同日期的分母。

## Tier Consistency Before

- formalPicks: 0
- observationPicks: 0
- dailyCandidates: 3
- formalCombos: 7
- observationCombos: 0
- researchCombos: 0
- challengeLevel: FORMAL
- result: `TIER_CONSISTENCY_VIOLATION`

## Tier Consistency After

- product formalPicks: 0
- product observationPicks: 3
- product dailyCandidates: 3
- authoritative decisions: FORMAL 0 / OBSERVATION 9 / DAILY_CANDIDATE 9 / NONE 0
- formalCombos: 0
- observationCombos: 0
- researchCombos: 7
- challengeLevel: RESEARCH
- tierViolations: 0

## Formal Threshold

- before: `FULL && score>=75 && confidence>=70 && completeness>=75 && risk!=HIGH`
- after: `FULL && score>=75 && confidence>=70 && completeness>=75 && risk!=HIGH`
- unchanged: true

阈值只存在于 `DecisionTierService`。AI picks 读取该权威结果，Combo 只从 leg tiers 派生，Challenge 只读取 selected combo tier。

## Combo Validation

| comboId | legs（matchId:tier） | original | authoritative |
| --- | --- | --- | --- |
| 15 | 6018:OBSERVATION, 6063:DAILY_CANDIDATE | FORMAL | RESEARCH |
| 16 | 6018:OBSERVATION, 6080:DAILY_CANDIDATE | FORMAL | RESEARCH |
| 17 | 6063:DAILY_CANDIDATE, 6080:DAILY_CANDIDATE | FORMAL | RESEARCH |
| 18 | 6062:DAILY_CANDIDATE, 6080:DAILY_CANDIDATE | FORMAL | RESEARCH |
| 19 | 6018:OBSERVATION, 6080:DAILY_CANDIDATE | FORMAL | RESEARCH |
| 20 | 6062:DAILY_CANDIDATE, 6080:DAILY_CANDIDATE | FORMAL | RESEARCH |
| 21 | 6018:OBSERVATION, 6063:DAILY_CANDIDATE | FORMAL | RESEARCH |

- formalCombos: 0
- allFormalLegs: true（真空成立；没有伪造 FORMAL）
- observationCombos: 0
- researchCombos: 7
- tierViolations: 0
- originalQualification、tierAuditJson 和每腿 decisionTierAtCreation 已持久化
- 未删除组合，未改写已结算商业快照

## Challenge Validation

- planExists: true
- dailyPlanId: 6
- comboId: 17
- comboTier: RESEARCH
- challengeTier: RESEARCH
- comboTierAtLock: RESEARCH
- sameTier: true
- virtualOnly: true
- virtualStake: 25
- selectionsChanged: false
- originalLevel: FORMAL
- correctionReason: `CHALLENGE_TIER_MUST_EQUAL_AUTHORITATIVE_COMBO_TIER`
- 挑战具体方案仍为 2 腿，锁定组合赔率 3.7446

锁定计划仅修正等级元数据和审计快照，没有静默更换选择。

## Historical Identity Before

- canonicalTeams: 36
- canonicalTeamsWithProviderId: 36
- historicalRawFixtures: 68
- historicalTeams: 69
- intersection: 1
- resolved: 1
- unresolved: 35
- conflicts: 0

根因：`HistoricalFixtureRaw.homeTeamId/awayTeamId` 保存 canonical `Team.id`，不是 provider team id。旧诊断直接跨 namespace 比较会误导；真实缺口是当前球队的历史采集覆盖不足。

## Historical Identity After

- canonicalTeams: 36
- historicalRawFixtures: 265
- historicalTeams: 237
- intersection: 26
- resolved: 26
- unresolved: 10
- conflicts: 0
- providerRequests: 20（达到当日预算上限，未越界）
- persisted/updated raw fixtures: 200

复用已有 `TeamDataSource(providerName, externalId)` 作为唯一 verified provider identity 模型，没有重复新增身份表。`HistoricalTeamIdentityResolver` 只接受 verified API-Football ID + 属于同一 canonical team 的 raw fixture；未使用 substring、contains、编辑距离、拼音或 Logo 外观匹配。

剩余 10 队已有 verified provider ID，但本日 20 次采集预算内尚无 raw fixture，状态为 `UNRESOLVED / NO_HISTORICAL_FIXTURES_FOR_VERIFIED_PROVIDER`，不会伪造历史状态。

## Historical Form

- beforeBasic: 31
- beforePartial: 0
- beforeFull: 0
- afterBasic: 21
- afterPartial: 10
- afterFull: 0
- matchesBothTeamsResolved: 11
- matchesOneTeamResolved: 4
- matchesUnresolved: 3

只重算当前业务日受影响球队和比赛。真实历史数据使 PARTIAL 合理增加 10；没有为了通过测试制造 FULL。

## Historical Sample Validation

- deterministic sampleCount: 10
- wrongMappings: 0
- 每个样本验证：canonicalTeamId、verified providerTeamId、raw fixture team id、fixture count、latest fixture date、当前业务日 form snapshots
- result: PASS

样本 canonicalTeamId：232、239、318、326、7330、7416、7441、7635、7826、7849。

## Team Logo Before

- teamSlots: 72
- real: 51
- fallback: 21
- coverage: 70.83%

## Team Logo After

- teamSlots: 72
- real: 69
- fallback: 3
- coverage: 95.83%
- newlyRecovered: 18

新增恢复只使用维护的 exact Chinese alias → 数据库 canonical English name，以及 canonical cached API-Sports logo 中的精确 provider team id。所有 URL 均要求 HTTP 成功、`image/*`、非 HTML、非空；确定失败写 `STALE`，临时网络失败写 `PENDING_RETRY`。

## Remaining Logo Blockers

- NO_CANONICAL_IDENTITY: 3
- NO_PROVIDER_ID: 0
- IDENTITY_CONFLICT: 0
- NO_VERIFIED_ALIAS: 0
- PROVIDER_ASSET_NOT_FOUND: 0
- URL_INVALID: 0
- OTHER_VERIFIED_BLOCKER: 0

| displayName | officialEntryId | league | canonicalTeamId | providerTeamId | reason |
| --- | ---: | --- | --- | --- | --- |
| RFC列日 | 5412 | 比乙 | null | null | NO_CANONICAL_IDENTITY |
| 布瑞恩斯 | 5412 | 比乙 | null | null | NO_CANONICAL_IDENTITY |
| 帕丘卡 | 5427 | 墨超 | null | null | NO_CANONICAL_IDENTITY |

这 3 个槽保留明确 placeholder，不使用相似中文名、猜测 provider id 或虚假队徽。

## Logo Validation

- deterministic sampleCount: 20
- wrongLogo: 0
- database canary: PASS
- real Chrome images on Today Matches: 57（页面实际渲染数，包含重复球队槽）
- result: PASS

## Pipeline

- businessDateUnified: PASS
- perMatchEligibility: PASS
- singleMatchFailureIsolation: PASS
- current-day targeted recompute: PASS
- AUTO_EXECUTION rows: 0

## UI

- AIAnalysis: PASS；FORMAL=0 时明确显示“今日暂无正式级信号”，并显示观察精选/今日候选
- Featured: PASS；不显示假 FORMAL
- Combo: PASS；显示正式级/观察级/研究级，当前 7 个均为研究级
- Challenge: PASS；显示“研究计划”，与 selected combo 一致
- Challenge details: PASS；2 腿方向和赔率正常
- Logo: PASS；可恢复球队显示真实 logo，3 个未恢复球队保持 placeholder
- NaN: PASS；真实浏览器发现并修复 Challenge leg `officialOdds` DTO 缺失，复跑无 NaN
- screenshots: `screenshots/phase8.3.4.1/`

Chrome smoke 覆盖 `/ai-analysis`、`/ai-analysis/featured`、`/trading-lab/combos`、`/trading-lab/challenges`、`/matches/today`，全部 HTTP 200/正常渲染。无 blocking console error；另记录 26 条既有非阻断浏览器警告（favicon 404 与 ECharts SVG circle 警告），不影响本阶段数据一致性或页面功能。

## Payment Regression

- PAYMENT_MODE / ALIPAY_MANUAL: PASS
- PRO_QR: ACTIVE
- PRO_PLUS_QR: ACTIVE
- productionQrProtected: true
- Admin authentication: PASS；普通用户 403，ADMIN 可访问，JWT 后按数据库 role 复核
- WAITING reuse / expiry: PASS
- Manual Confirm / idempotency / no early entitlement: PASS
- BetaGate: PASS
- PAID_BETA_ENABLED: false（保持未开放）

## AUTO_EXECUTION

OFF

## Build and Test Evidence

- Prisma migration deploy: PASS（`20260817090000_phase8_3_4_1_tier_authority`）
- Prisma client generation: PASS
- Backend production build: PASS
- Frontend production build: PASS（45 routes）
- Backend TypeScript: PASS
- Frontend TypeScript: PASS
- Changed-file ESLint: PASS（0 errors, 0 warnings）
- Phase 8.3.2B admin regression: PASS
- Phase 8.3.3 payment regression: PASS
- Phase 8.3.4 regression: PASS
- Tier/Historical/Logo canary: PASS
- Real Chrome smoke: PASS

## Decision

- [x] Pick / Combo / Challenge 等级完全一致
- [x] FORMAL picks=0 时 FORMAL combo=0
- [x] FORMAL combo 的所有腿全部 FORMAL
- [x] Challenge tier 与 Combo tier 100%一致
- [x] FORMAL 阈值完全没有改变
- [x] Historical Team Identity namespace 已理清
- [x] 可通过强证据恢复的 Historical Identity 已持久化
- [x] 不使用 fuzzy identity matching
- [x] Historical Form 真正绑定今日比赛
- [x] Historical 抽检无错队
- [x] PARTIAL/FULL 根据真实数据合理恢复
- [x] Logo 通过真实身份进一步恢复
- [x] 可解析且有真实 Logo 的球队不再使用 placeholder
- [x] Logo 抽检无错队徽
- [x] 未解析球队保持真实 blocker，不伪造
- [x] 单个身份失败不影响整天 Pipeline
- [x] AI Challenge 仍有每日具体虚拟方案
- [x] Challenge Asset 无 NaN
- [x] 支付无回归
- [x] AUTO_EXECUTION OFF

`READY_FOR_PAID_BETA_DATA_CONSISTENCY`
