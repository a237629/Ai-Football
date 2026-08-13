# Phase 3.6C Quota Freshness + PREMATCH Canary 验收报告

业务日期：`2026-08-10`  
最终结论：`PREMATCH_WORKER_CANARY_PASS`  
安全边界：`PREMATCH Cron`、`LIVE Odds`、`AI Odds` 均未启用。

## 1. 原 BudgetGuard 问题

原 `OddsBudgetGuard.current()` 会把数据库中“最新一条含 apiRemaining 的 SyncLog”直接当成当前额度；日志没有 quota window 身份，也没有 freshness 判断。配置 fallback 还会把 capacity `7500` 误作 remaining。结果是旧值 `94 / 7500` 在额度恢复后仍令 16 个候选全部命中 `budgetGuard`。

## 2. 旧 quota 日志时间

被拒绝的旧观测为 `2026-08-10T03:37:00.037Z`、`94 / 7500`。它是旧格式通用 SyncLog，不含 `quotaWindowKey`，无法证明属于当前 provider reset window，因此按 fail-closed 原则标记为 `STALE_QUOTA`，不能继续驱动 Planner。

## 3. 当前 quota window

项目没有可验证的 provider reset timestamp，因此采用集中、保守的最小策略：quota observation 不得跨 UTC 日期。当前窗口为 `[2026-08-10T00:00:00.000Z, 2026-08-11T00:00:00.000Z)`，key 为 `2026-08-10`。边界统一位于 `api-football-quota-window.ts`，没有散落硬编码。

## 4. STALE_QUOTA 规则

持久化 observation 必须同时具有有效 `observedAt` 和当前 `quotaWindowKey`；旧格式、跨窗口或不可解析观测返回 `STALE_QUOTA`。没有观测返回 `UNKNOWN_QUOTA`。自动 Planner/Worker 对二者均 fail closed，Worker 返回 `QUOTA_REFRESH_REQUIRED` 且 `actualRequestCost=0`。内存 response-header observation 也会在每次读取时重新校验窗口，跨日后自动降级。

## 5. quota 来源优先级

读取顺序为：当前进程真实 response header → 当前 window 的 STATUS/SyncLog observation → 旧 observation（STALE）→ config capacity。config 只提供 `dailyLimit`，绝不伪造 `dailyRemaining=7500`。来源值包括 `RESPONSE_HEADER`、`STATUS_ENDPOINT`、`SYNC_LOG`、`CONFIG`。

## 6. quota refresh 接口

新增 `POST /admin/odds-v2/quota/refresh`。每次调用只执行一次 API-Football `GET /status`，解析 daily/minute headers 与 status body fallback，并用现有 `SyncLog(type=API_FOOTBALL_QUOTA)` 保存 observation；未新增 Prisma 模型。

## 7. quota refresh 结果

唯一一次 refresh 返回：`dailyLimit=7500`、`dailyRemaining=7487`、`remainingRatio=99.8267%`、`minuteLimit=300`、`minuteRemaining=299`、`observedAt=2026-08-10T13:02:47.435Z`、`source=STATUS_ENDPOINT`、`freshness=CURRENT`、`requestCost=1`。旧观测为 `94 / 7500, STALE_QUOTA`。

## 8. Planner 刷新前

基线：`matchedMatches=16`、`scheduledCandidates=16`、`plannedRequests=0`、`budgetGuard=16`；读取的是旧的 `94 / 7500`。

## 9. Planner 刷新后

真实当前时间首次重跑：`officialUniqueMatches=18`、`matchedMatches=16`、`scheduledCandidates=16`、`plannedRequests=16`、`expectedRequestCost=16`，仅 `unmatched=2`。结论为 `CANARY_READY`。五场提交后再次规划为 `plannedRequests=11`、`alreadyCaptured=5`，证明 Cursor 节点生效。

## 10. plannedRequests 与前 10 个 Plan Item

首次为 16。前 10 个 fixture：`1565210`、`1494239`、`1494240`、`1495905`、`1497652`、`1548989`、`1576441`、`1576444`、`1551745`、`1551746`；均来自真实 Planner，没有绕过 Planner 直接请求。

## 11. 单场 Canary

首场：officialCode=`26083-0273-B105148`，matchId=`2914`，fixtureId=`1565210`，dueNode=`MID_6H_OR_3H`。API HTTP 成功，`paging.total=1`、`actualRequestCost=1`。结果 `COMMITTED`：创建 4 个真实 Bookmaker、18 个 Snapshot、40 个 Selection、更新 18 个 Latest；Cursor=`NODE_COMMITTED`。覆盖 Bet365、Pinnacle、SBO、Betfair 和全部三个市场。

## 12. 五场 Canary

单场 PASS 且 response-header quota 为 `7486 / 7500 = 99.8133%`（≥20%）后，追加 4 场，总计严格为 5 场：`1565210`、`1494239`、`1494240`、`1495905`、`1497652`。5/5 均 `COMMITTED`，每场 1 页、每场 1 request，总 `/odds` 成本 5。

## 13. Bookmaker 覆盖

5 场均返回并持久化 Bet365（external id 8）、Pinnacle（4）、SBO（5）、Betfair（3）。全库增量：Bookmaker `0 → 4`；名称与 external id 在 raw、Adapter、DB、HTTP DTO、UI 间一致。

## 14. 三市场覆盖

5 场均覆盖 `MATCH_WINNER`、`ASIAN_HANDICAP`、`OVER_UNDER`。累计 Adapter/DB 新增 80 个 Snapshot、180 个 Selection，80 个 Latest identity，未写 mock、0 赔率或 Legacy fallback。

## 15. 亚洲盘验证

fixture `1565210` 的代表样本：raw `Home +1.25 @ 1.11`、`Away -1.25 @ 1.27`；归一到主队视角后 `lineRaw=1.25`、`lineValue=1.25`、`lineKey=1.25`，HOME=1.11、AWAY=1.27。数据库与 HTTP DTO逐值一致，未发生主客方向或正负号反转。另核验 lineKey `0.25/0.5/0.75/1/1.25/1.5` 均通过。

## 16. 大小球验证

OVER/UNDER 按独立 line identity 保存。真实样本同时包含 `2.5`、`2.75`、`3.0`，累计观测到 18 个 bookmaker+lineKey 组合，例如 Pinnacle `2.25/2.5/2.75/3/3.25/3.5`；Latest 没有跨 line 覆盖。

## 17. raw 5 组逐值核对

以下 5 组均完成 raw API → Adapter DTO → Snapshot/Selection → Latest → HTTP DTO → UI，字段 `bookmaker id/name`、market、lineKey、selection、sourceUpdatedAt 全部 PASS：

| fixture | bookmaker | market / line | raw HOME | raw DRAW | raw AWAY | 结果 |
|---|---|---|---:|---:|---:|---|
| 1565210 | Bet365 / 8 | MATCH_WINNER / NO_LINE | 2.05 | 3.20 | 3.20 | PASS |
| 1494239 | Bet365 / 8 | MATCH_WINNER / NO_LINE | 1.36 | 4.75 | 8.00 | PASS |
| 1494240 | Bet365 / 8 | MATCH_WINNER / NO_LINE | 4.75 | 3.90 | 1.70 | PASS |
| 1495905 | Bet365 / 8 | MATCH_WINNER / NO_LINE | 3.00 | 3.80 | 2.05 | PASS |
| 1497652 | Bet365 / 8 | MATCH_WINNER / NO_LINE | 2.20 | 3.25 | 2.80 | PASS |

## 18. Snapshot

Canary 前后全库 `OddsSnapshotV2: 104 → 184`，增量 80。首场 18，后四场分别 14、16、16、16。全部为真实 `API_FOOTBALL + BOOKMAKER + PRE_MATCH` 数据。

## 19. Selection

`OddsSelectionV2: 312 → 492`，增量 180。MATCH_WINNER 保持 HOME/DRAW/AWAY，亚洲盘保持 HOME/AWAY，大小球保持 OVER/UNDER；未把空值补成 0。

## 20. Latest

`OddsLatestV2: 84 → 164`，增量 80。验收样本的 `latest.snapshotId` 均指向本次正确 snapshot，payload、line 和 selection 一致。

## 21. Cursor

`OddsSyncCursorV2: 44 → 49`，增量 5。五个 fixture 均有 `lastSuccessfulAt`、正确 `lastSourceUpdatedAt`，`lastResult.state=COMMITTED`、`nodeDisposition=NODE_COMMITTED`。Planner 随后跳过 `alreadyCaptured=5`。

## 22. UI 闭环

浏览器 CDP 实测 matchId 2914：OddsCenter 欧赔 4 张、亚盘 6 张、大小球 8 张卡片；四家公司全部可见，真实 2.05/3.20、亚洲盘 1.25、大小球 2.5 均可见。只有一条历史时显示“历史数据不足”，没有制造走势图。欧赔监控、亚盘监控、大小球分析三页均显示 Bet365 等真实 BOOKMAKER 数据。所有对应 HTTP 请求为 200；浏览器触发 API-Football 请求数为 0。

截图：[OddsCenter](assets/phase3-6c-match-odds-center.png)、[赔率监控](assets/phase3-6c-odds-monitor.png)。

## 23. requestCost

quota refresh cost=`1`；Canary `/odds` cost=`5`；合计真实 API request cost=`6`。没有分页追加、retry 或隐藏 Scheduler 消耗。

## 24. dailyRemaining before/after

旧值：94（STALE）；refresh 后、Canary 前：7487；单场后：7486；五场后：7482。Canary 精确下降 5，与 `/odds` 请求数一致。Worker 将 response-header observation 连同 `quotaWindowKey` 持久化；后端重启后仍读取 `7482`、`CURRENT`、`RESPONSE_HEADER`。

## 25. Scheduler 状态

验收全程根接口确认 `externalSchedulersDisabled=true`、`sportterySchedulerDisabled=true`。环境保持 `DISABLE_EXTERNAL_SCHEDULERS=true`、`DISABLE_SPORTTERY_SCHEDULER=true`。未启用 PREMATCH Cron、LIVE Odds、Match Sync、LIVE_STATUS、Legacy Odds 或 AI Odds。

## 26. 两场 Manual Review 保持不变

`26083-0289-B53714` 与 `26083-0290-B110532` 仍为 `matched=false`、`matchId=null`、状态 `MATCHING/MANUAL_REVIEW_REQUIRED`。北单当前 18 条中 16 matched、2 unmatched；本轮没有调用 teams/search/fixtures，也没有修改 Identity/Alias/Matcher。

## 27. Build 与修改文件

- Backend `npx tsc --noEmit`：PASS
- NestJS `npm run build`：PASS
- Frontend `npx tsc --noEmit`：PASS
- Next.js `npm run build`：PASS（27 routes）

本轮文件：

- `backend/src/modules/odds-v2/api-football-quota-window.ts`
- `backend/src/modules/odds-v2/api-football-quota-refresh.service.ts`
- `backend/src/modules/odds-v2/api-football-quota.controller.ts`
- `backend/src/modules/odds-v2/odds-budget-guard.service.ts`
- `backend/src/modules/odds-v2/odds-prematch-worker.service.ts`（仅 quota preflight/日志，不改事务语义）
- `backend/src/modules/odds-v2/odds-v2.module.ts`
- `backend/scripts/verify-odds-v2-phase3-6-real-canary.ts`
- `scripts/verify-phase3-6c-ui.mjs`
- `docs/phase3-6c-quota-freshness-canary.md`

未修改 Prisma schema、赔率 UI、Odds V2 Contract、Planner 规则、Adapter contract、Team Identity、OfficialMarketEntry 或 Matcher。

## 28. 最终结论

Quota freshness、显式 refresh、Planner 恢复、单场 Canary、五场 Canary、raw→UI 5/5、亚洲盘方向、大小球 line isolation、Latest、Cursor、HTTP 与真实 UI 全部通过。

**PREMATCH_WORKER_CANARY_PASS**

即使 PASS，PREMATCH Cron、LIVE Odds 与 AI Odds 仍保持禁止启用，等待下一步明确确认。
