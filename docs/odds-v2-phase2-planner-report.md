# Odds V2 Phase 2：Sporttery 调度与 PRE_MATCH Planner / BudgetGuard Dry Run 报告

验收日期：2026-08-09（Asia/Shanghai）  
历史模拟业务日：2026-08-08  
结果：`PASS`  
范围：Sporttery 自动同步、API-Football PRE_MATCH 纯计划、BudgetGuard、完整业务日模拟。未实现 PRE_MATCH Writer，未调用真实 `/odds`，未写 BOOKMAKER Snapshot，未修改前端。

## 1. Sporttery Scheduler 策略

`SportteryOddsSchedulerService` 每 5 分钟检查一次是否到期，但真正访问官方源采用自适应间隔：最近比赛大于 6 小时为 60 分钟、2 至 6 小时为 30 分钟、30 分钟至 2 小时为 15 分钟、小于等于 30 分钟为 5 分钟。当前业务日没有已确认竞彩足球时不请求；比赛全部开赛、Match 已非 SCHEDULED 或已过停售时间后停止高频同步。

每轮只有一次全量 Sporttery football feed 请求，链路为：

```text
Scheduler
  -> SportteryJingcaiProvider（全量 feed 一次）
  -> OfficialMarketSnapshot（源访问审计）
  -> OfficialMarketEntry 增量更新
  -> SportteryOddsWriterService
  -> Odds V2 payloadHash 去重 / Latest 更新
```

Provider 不再用 15 分钟进程缓存绕过调度频率；仍使用 ETag/Last-Modified 条件请求。304 会复用上次 payload，但作为本轮成功源观察继续进入审计和 V2 去重。

## 2. 实际 Scheduler 触发测试

在当前真实业务日 `2026-08-09` 连续触发，真实官方 feed 为 24 场，HAD 可用 22 场、HHAD 可用 24 场：

| 轮次 | createdSnapshots | unchangedSnapshots | updatedLatest | sourceStatus | 外部请求 |
|---|---:|---:|---:|---|---:|
| 当前日首次接入 | 46 | 0 | 46 | SOURCE_OK | 1 |
| 验收第一轮（存在真实变化） | 2 | 44 | 46 | SOURCE_OK | 1 |
| 验收紧接第二轮（无变化） | 0 | 46 | 46 | SOURCE_OK | 1 |

最后两轮分别耗时约 46.9 秒和 41.5 秒，慢点主要在官方赛事 Matcher/数据库更新，不是逐场访问 Sporttery。`OddsLatest.lastSeenAt` 从 `2026-08-09T06:01:03.604Z` 推进到 `2026-08-09T06:01:50.200Z`。

## 3. Sporttery 失败保护

Provider 请求失败、超时、HTTP 错误或解析失败时，Scheduler 写 `SyncLog(type=SPORTTERY_ODDS_V2, status=FAILED)`，日志语义为 `sourceStatus=SOURCE_ERROR`。失败路径不会调用 Writer，因此不会删除 Snapshot、清空 Latest、写 0 赔率或覆盖最后成功数据。查询 DTO 继续依据最后成功 Snapshot 的 freshness 阈值返回 STALE，不伪装为即时数据。

## 4. Sporttery 去重验证

OfficialMarketSnapshot 是源访问审计，完全相同 payload 允许留下不同抓取观察；其唯一 hash 现在是“payload + 抓取观察 nonce”的审计标识。Odds V2 的去重职责没有改变：同一 identity 的 payloadHash 未变时 `createdSnapshots=0`，只推进 `OddsLatest.lastSeenAt` 和 Cursor；payload 真实变化时只为变化的 identity 新建 Snapshot。第二轮 `0 created / 46 unchanged` 证明没有整批重复写历史。

## 5. Planner 架构

`OddsPreMatchRequestPlanner` 只从指定业务日 OfficialMarketEntry 并集构造候选。竞彩与北单优先按 `matchedFixtureId` 去重，同一 fixture 只出现一次。候选随后依次验证 MATCHED、matchId、matchedFixtureId、实际 Match 存在、状态/模拟状态、开赛时间与 24 小时窗口。

Planner 读取 `OddsSyncCursorV2` 的 `lastRequestedAt`、`lastSuccessfulAt`、`nextDueAt`、`lastSourceUpdatedAt`、`lastResult`。冻结模型没有独立 requestedNode 字段，因此节点状态兼容编码在 `lastResult`；Cron 已计划节点另记录在 SyncLog 的 `plannedNodeKeys`。本阶段没有改 Prisma。

Planner Cron 每 5 分钟只生成计划和 SyncLog，不调用 worker，不调用 `/odds`，不写 OddsSnapshotV2。进程内互斥锁防止同一任务并发重叠；Sporttery Scheduler 有独立互斥锁。

## 6. Planner 节点

节点为 `FIRST_CAPTURED`、`MID_12H`、`MID_9H`、`MID_6H_OR_3H`、`NEAR_90M`、`FINAL_15M`。时间桶分别为 `(12h,24h]`、`(9h,12h]`、`(6h,9h]`、`(90m,6h]`、`(15m,90m]`、`(0,15m]`。

Planner 不补抓已经错过的旧节点，也不会机械凑满六次。优先级为 FINAL、NEAR、2 至 6 小时、6 至 12 小时、FIRST。当前节点已在 Cursor/Planner Log 中出现时返回 `ALREADY_CAPTURED_NODE`。

## 7. BudgetGuard

`OddsBudgetGuard` 优先接受真实 response headers/status，并支持 daily/minute limit 与 remaining 的多种常见 header 名称；无本进程 header 时读取最新 API-Football SyncLog 的 `apiRemaining`；仅在两者都没有时回退配置。Dry Run 显式使用 `7500 daily / 300 minute` 模拟额度。

降级规则已实现：剩余大于 40% 正常；20% 至 40% 跳过大于 6 小时；10% 至 20% 只保留小于 2 小时；低于 10% 只允许 FINAL；LIMIT_REACHED 全停。PREMATCH 桶耗尽后即使全站仍有额度也停止计划。

真实日志验收时读取到 `74 / 7500`，属于低于 10% 区间。手动执行 Planner Cron 生成 0 个请求计划，只新增 1 条 Planner SyncLog；BOOKMAKER 数据仍为 0。

## 8. Budget buckets

| Bucket | 上限 |
|---|---:|
| MATCH_SYNC | 300 |
| LIVE_STATUS | 2,250 |
| ODDS_PREMATCH | 1,200 |
| ODDS_LIVE | 600 |
| DETAIL_DATA | 1,200 |
| RESERVE | 1,950 |
| 合计 | 7,500 |

这些是隔离上限，不是必须花完的目标。

## 9. Dry Run API

接口：`POST /admin/odds-v2/prematch/plan`。

```json
{
  "businessDate": "2026-08-08",
  "simulateAt": "2026-08-08T02:00:00.000Z"
}
```

HTTP 实测为 200：`officialUniqueMatches=130`、`matchedMatches=126`、`scheduledCandidates=114`、`plannedRequests=114`、`expectedRequestCost=114`、`externalRequests=0`、`writeDatabase=false`。返回每个计划的 matchId、fixtureId、官方编号、联赛、主客队、kickoff、minutesToKickoff、dueNode、priority 和 expectedCost。

## 10. simulateAt

不传时使用真实当前 Instant，并严格要求当前 `Match.status=SCHEDULED`。传入时不修改 Match、数据库时间或系统时钟，只把 ISO Instant 作为纯计算输入。

数据库没有 Match 状态历史。对 2026-08-08 历史模拟，若模拟时刻早于 kickoff，则把今天看到的 FINISHED/LIVE 还原为“当时尚未开赛”的 SCHEDULED 语义；kickoff 已过仍是 TERMINAL_STATUS。这个假设仅用于历史 Dry Run，实时 Planner 不使用该还原。

## 11. 2026-08-08 完整业务日模拟

窗口为 `2026-08-08T02:00:00Z` 至 `2026-08-09T02:00:00Z`，即北京时间 10:00 至次日 10:00，每 5 分钟推进一次，共 289 个时间点。Dataset 只加载一次，所有节点状态保存在模拟内存集合，不写数据库、不发网络请求。

结果：理论最大 756，实际计划 586，未超过此前 780 保守上限；重复节点 0；外部请求 0；BOOKMAKER Snapshot 新增 0。

## 12. 官方唯一赛事数量

OfficialMarketEntry 共 154 条，经竞彩/北单重叠去重后为 130 场唯一赛事。去重基于真实 matchedFixtureId，未从 API-Football 全量 Match 反推赛事。

## 13. matched fixture 数量

130 场中 126 场具有 MATCHED + matchId + matchedFixtureId。当前数据库中有 12 个 matchId 指向的 Match 已不存在，因此严格按 Planner 输入条件，可进入实际计划的 Match 为 114 场；这 12 场记为 `NO_FIXTURE`，本阶段没有修改 Match 或 Matcher 来掩盖问题。另有 4 场为 `UNMATCHED`。

## 14. 实际 PREMATCH 计划请求

全天实际计划 586 次，每个 fixture 节点成本按 1 计算，总 expectedRequestCost 为 586。历史 20 场真实 `/odds?fixture=` 审计的 `paging.total` 分布为 `{1: 20}`，所以当前 expectedCost=1 有实测依据；未来 Worker 若真实响应 `paging.total>1` 必须计入 actualRequestCost。

## 15. 每场平均请求

按 126 个 matched fixture 计算为 `586 / 126 = 4.651` 次；按 114 个数据库中实际可解析 Match 计算为 `586 / 114 = 5.140` 次。两者都低于每场最多 6 个有效节点。

## 16. 最大单小时请求

最大为 117 次，出现在模拟起点所在小时。原因是业务日 10:00 开始时，已有多场比赛进入其当前有效节点，Planner 进行首次捕获；不是高频轮询或重复节点。

## 17. P95 单小时请求

按有计划请求的 UTC 小时桶统计，P95 为 59 次/小时，远低于 Pro 的分钟级上限。

## 18. PREMATCH 1200 预算使用率

使用 586 / 1200，即 48.83%；剩余 614。模拟中 `BUDGET_GUARD=0`、`LIMIT_REACHED=0`，说明真实节点分布未碰到 PREMATCH 桶上限。

## 19. Pro 7500 全站重新估算

| 模块 | 日估算 |
|---|---:|
| Match Sync（现有低频） | 12 |
| Live Status（现有批量状态同步保守值） | 1,500 |
| PREMATCH Planner 真实 Dry Run | 586 |
| 未来 LIVE Odds 预算 | 380 |
| Detail Data 预留 | 600 |
| 合计 | 3,078 |

相较此前采用 PREMATCH 780 上限的 3,272，真实 Dry Run 下调 194 次。

## 20. 是否仍为 PRO_SUFFICIENT

是。`3078 / 7500 = 41.04%`，低于要求的 60%，剩余 4,422。结论为 `PRO_SUFFICIENT`，但当前真实 quota log 只剩 74，因此本业务日实时 Guard 已正确降级；套餐容量结论不能覆盖某一天已经消耗的事实。

## 21. Planner skip 原因分布

业务日起点的一次接口计划：UNMATCHED 4、NO_FIXTURE 12，其余 0。全天 289 次评估累计：ALREADY_CAPTURED_NODE 16,772、UNMATCHED 1,156、NO_FIXTURE 3,468、TERMINAL_STATUS 15,588、NOT_DUE 0、TOO_EARLY 0、BUDGET_GUARD 0、LIMIT_REACHED 0。累计值包含同一结构性跳过在不同模拟时点重复被审计，不能当作唯一比赛数量。

代码支持的完整 reason 为：`NOT_DUE`、`TOO_EARLY`、`ALREADY_CAPTURED_NODE`、`UNMATCHED`、`NO_FIXTURE`、`TERMINAL_STATUS`、`BUDGET_GUARD`、`LIMIT_REACHED`。

## 22. 是否出现重复 node

没有。全天 586 个 `fixtureId:dueNode` 唯一键全部唯一，`duplicateNodeCount=0`。理论上限 756 小于等于 780，未发现 Planner 扩增 bug。

## 23. externalRequests 必须为 0

通过。Dry Run API、全天模拟和 Planner Cron 均返回/记录 `externalRequests=0`。新 Planner 文件没有 `/odds` 客户端调用。

## 24. BOOKMAKER Snapshot 新增必须为 0

通过。Planner 前后 `BookmakerV2=0`、`OddsSnapshotV2(sourceType=BOOKMAKER)=0`。Planner 隔离验证前后总 Snapshot/Selection/Latest 完全不变；Planner Cron 仅允许新增 SyncLog。

## 25. Sporttery Snapshot 增长情况

Phase 1 基线为 38 条。当前日首次接入新增 46 条，真实变化再新增 2 条，最终 SPORTTERY Snapshot 为 86 条。紧接无变化轮新增 0。增长来自 24 场新业务日 identity 和 2 个真实 payload 变化，不是 46 条整批重复。

OfficialMarketSnapshot 源审计最终为 7 条；相同 payload 允许保留多次访问证据。

## 26. OddsLatest 情况

SPORTTERY OddsLatest 最终 84 条。Snapshot 86、Latest 84 的差值正是 2 条历史变化快照；Latest 仍每个 identity 唯一并指向最新 Snapshot。无变化轮 Latest 数量不增长，但 46 条 `lastSeenAt` 全部推进。

## 27. 修改文件

Phase 2 修改/新增：

- `backend/src/modules/odds-v2/sporttery-odds-scheduler.service.ts`
- `backend/src/modules/odds-v2/odds-budget-guard.service.ts`
- `backend/src/modules/odds-v2/odds-prematch-request-planner.service.ts`
- `backend/src/modules/odds-v2/odds-prematch-planner.controller.ts`
- `backend/src/modules/odds-v2/odds-v2.module.ts`
- `backend/src/modules/official-match/official-market-sync.service.ts`
- `backend/src/modules/official-match/official-match.module.ts`
- `backend/src/modules/official-match/providers/sporttery-jingcai.provider.ts`
- `backend/scripts/verify-odds-prematch-planner.ts`
- `backend/package.json`
- `docs/odds-v2-phase2-planner-report.md`

没有修改 frontend、Matcher、Team Identity、Legacy odds service 或 API-Football provider 的赔率请求实现。

## 28. Migration 情况

Phase 2 没有新增或修改 migration，没有修改 Prisma schema。工作树中已有的 `20260809035556_odds_v2_core` 属于已验收 Phase 1，保持原样。

## 29. NestJS build

`npm run build --workspace backend`：PASS。新路由已被 Nest 映射为 `POST /admin/odds-v2/prematch/plan`。

## 30. Next.js build

`npm run build --workspace frontend`：PASS，27 个页面完成构建。本阶段未修改前端。

## 31. TypeScript

Backend `tsc --noEmit`：PASS。Frontend `tsc --noEmit`：PASS。`git diff --check`：PASS（仅有 Git 的 LF/CRLF 工作树提示，无空白错误）。

## 32. 下一阶段是否批准 PREMATCH Worker

本阶段结论：Planner、节点防重、预算上限、真实额度降级和 Dry Run 均通过，技术上已具备进入 PREMATCH Worker 评审的前置条件；但本报告不自动批准 Writer 上线。建议下一阶段先处理/确认 12 个 `NO_FIXTURE` 的 Match 生命周期问题，并明确 Worker 对 plan 成功、失败、重试和 Cursor 节点提交的事务语义，再由用户确认是否实施。

本阶段到此停止。没有实现 API-Football PRE_MATCH Writer、LIVE Odds、赔率 UI 或 AI 赔率分析。
