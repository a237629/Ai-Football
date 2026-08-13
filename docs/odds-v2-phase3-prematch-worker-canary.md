# Odds V2 Phase 3 PRE_MATCH Worker + Canary 验收报告

验收业务日：`2026-08-09`  
结论：Worker 与查询出口已实现；真实额度为 `66 / 7500 = 0.88%`，命中 `<10%` 硬闸门，Canary 按要求全部停止，状态为 `QUOTA_TOO_LOW_FOR_CANARY`。本轮没有发出 `/odds?fixture=` 请求，也没有写入 BOOKMAKER 数据。PREMATCH 自动执行 Cron 未启用。

## 1. Worker 架构

正式链路为：`Planner -> Plan Item -> Worker 二次校验 -> BudgetGuard 二次校验 -> 单 fixture API 客户端 -> ApiFootballPreMatchOddsAdapterV2 -> 单 fixture Prisma transaction -> Cursor`。

Worker 状态遵循已冻结语义：`PLANNED -> REQUESTING -> SOURCE_SUCCESS -> PARSED -> PERSISTED -> COMMITTED`。只有事务成功才写 `NODE_COMMITTED`；失败保持 `NOT_SUBMITTED`。Worker 没有 Cron，仅由 `POST /admin/odds-v2/prematch/execute` 手工触发。

## 2. Planner 消费方式

Worker 不扫描 `OfficialMarketEntry` 生成任务，也不自行决定 fixture、时间、dueNode 或优先级。它调用 `OddsPreMatchRequestPlanner.planForExecution()` 重新执行同一套 Planner 规则，只接受当前批准结果中的 `fixtureIds` 或 `planItemIds`。

Plan Item 现包含：`planItemId`、`matchId`、`fixtureId`、`businessDate`、`dueNode`、`priority`、`scheduledAt`、`expectedCost`，以及诊断展示字段。

执行前再次确认：Match 存在、Match 为 `SCHEDULED`、业务日内存在 `MATCHED` OfficialMarketEntry、`matchId` 与 `matchedFixtureId` 一致。否则返回 `PLAN_STALE`，不请求 API。

## 3. BudgetGuard 二次校验

Worker 在任何 API 请求前重新读取真实 daily/minute quota 和 `ODDS_PREMATCH` bucket 消耗。分页页与一次受限重试前也重新校验，不允许后续页面或重试越过预算。

Canary 另有更严格硬闸门：remaining ratio `<10%` 时直接返回 `QUOTA_TOO_LOW_FOR_CANARY`；`10%~20%` 时不得执行五场 Canary。

隔离探针结果：

```json
{
  "status": "QUOTA_TOO_LOW_FOR_CANARY",
  "canaryExecuted": false,
  "currentApiRemaining": 66,
  "dailyLimit": 7500,
  "remainingRatio": 0.0088,
  "actualRequestCost": 0
}
```

## 4. API 请求方式

客户端只实现 `GET /odds?fixture=<fixtureId>`。不按 bookmaker 单独请求，不按 market 单独请求。响应获取后才在本地按白名单过滤。

API Key 未配置、401、403 均为不可重试配置错误；429 不立即重试；响应内 quota/limit 错误会停止本次执行。

## 5. 分页处理

读取 `paging.total`，当总页数大于 1 时依次请求 `page=2...N`。每一页和每次实际重试均累加 `actualRequestCost`，并在发出前重新经过 BudgetGuard。

## 6. 四家公司过滤

生产白名单仅为：`Bet365`、`Pinnacle`、`SBO`、`Betfair`。使用 API 返回的真实 bookmaker ID/name；只有真实响应第一次出现时才 upsert `BookmakerV2`，没有预置静态 bookmaker。

## 7. 三市场过滤

只生产：`MATCH_WINNER`、`ASIAN_HANDICAP`、`OVER_UNDER`。未知 bet 不再生成猜测 market key，也不会写 `OddsSnapshotV2`。

Selection 约束：胜平负必须完整包含 HOME/DRAW/AWAY，亚洲盘必须完整包含 HOME/AWAY，大小球必须完整包含 OVER/UNDER。无效赔率被跳过，不转成 0；选择不完整的 line 不入库。

## 8. Primary Line Resolver

`MATCH_WINNER` 固定为 `NO_LINE`。亚洲盘会把客队反向 handicap 归并到主队盘口 identity；大小球按 total line 归组。

若 provider 仅有一个明确 `main=true` line，则选择该 line。没有唯一 provider main 信号时，不宣称“官方主盘”，只按两边赔率平衡度做确定性排序并最多保留两个 `PRIMARY_LINE_CANDIDATE` 语义候选。不会随机选第一条，也不会把候选伪装为官方主盘。

## 9. Transaction 边界

每个 fixture 的以下操作在同一个 Prisma transaction 内：

- Bookmaker upsert
- MarketDefinition upsert
- Snapshot 与 Selection
- OddsLatest 推进
- Cursor `NODE_COMMITTED`

任何一步失败，整场持久化回滚，node 不提交。`NO_ODDS` 不创建 Snapshot，只原子记录该 node 的观察结果。

## 10. 幂等

identity 相同且 payloadHash 相同：不创建新 Snapshot，`createdSnapshots=0`，只更新 `OddsLatestV2.lastSeenAt/sourceUpdatedAt`，随后仍可提交本次真实观察的 dueNode。

identity 相同且 payloadHash 改变：创建新 Snapshot 并让 OddsLatest 指向新 Snapshot。

## 11. Retry

网络 timeout 和 5xx 最多进行一次 300ms 有界重试。原请求和重试都计入 `actualRequestCost`。429、401、403 不立即重试。任何失败都不得写 `NODE_COMMITTED`。

## 12. NO_ODDS

HTTP 成功但无任何可生产白名单赔率时返回 `REQUEST_SUCCESS_NO_ODDS`，Cursor 写 `NO_ODDS_OBSERVED`。不创建 Snapshot、不写 0、不生成 mock；当前 node 不再重复，未来其他 dueNode 仍可计划。

## 13. 单场 Canary

Planner 在核验时批准了：

- `planItemId`: `2026-08-09:1552122:FINAL_15M`
- Match: 鹿特丹斯巴达 vs 费耶诺德
- fixtureId: `1552122`
- dueNode: `FINAL_15M`

执行探针在网络请求前被额度闸门拦截：`QUOTA_TOO_LOW_FOR_CANARY`。结果不是 PASS/FAIL，而是按安全规则 `BLOCKED`；请求成本 0。

## 14. 五场 Canary

未执行。真实 remaining ratio 为 `0.88%`，既低于五场阈值 20%，也低于任何 Canary 的 10% 禁止线。没有为了凑齐重叠/仅竞彩/仅北单样本而制造比赛。

## 15. 原始 API 样本

0 组。额度安全规则禁止真实 `/odds` 请求，因此没有本轮原始 payload。报告不复用旧样本冒充本轮 Canary，也不生成模拟原始数据。

## 16. Adapter 样本

0 组真实 Canary Adapter DTO。Adapter 代码已接入生产 Worker，但因源请求被闸门阻止，没有生成本轮真实 DTO。

## 17. 数据库样本

0 组 BOOKMAKER 数据库样本。闸门前后 `BookmakerV2`、BOOKMAKER Snapshot/Selection/Latest/Cursor 都保持 0。

## 18. 五组逐值核对

状态：`NOT_EXECUTED_QUOTA_BLOCKED`，不是 5/5 PASS。没有原始 API payload 时不能诚实完成 raw -> adapter -> DB 的五组逐值核对。待额度恢复后必须从单场 Canary 开始补做，达到 5/5 后才可批准自动执行。

## 19. Bookmaker 数量

验收后 API_FOOTBALL `BookmakerV2 = 0`。符合“没有真实响应就不预写静态 bookmaker”。

## 20. Snapshot 数量

BOOKMAKER Snapshot：`0 -> 0`。

## 21. Selection 数量

BOOKMAKER Selection：`0 -> 0`。

## 22. Latest 数量

BOOKMAKER OddsLatest：`0 -> 0`。

## 23. Cursor 状态

API_FOOTBALL PRE_MATCH Cursor：`0 -> 0`。额度闸门发生在 `REQUESTING` 之前，因此没有伪造 Cursor，也没有提交 node。

Planner 对 `NODE_COMMITTED` 和 `NO_ODDS_OBSERVED` 才视为已观察；`REQUESTING`/失败仍不构成 node commit。

## 24. sourceUpdatedAt 有效率

本轮无真实 BOOKMAKER Snapshot，分母为 0，有效率记为 `N/A`，不能写成 0%。实现中优先使用 bookmaker/raw 的 API `update` 写 `sourceUpdatedAt`；`capturedAt` 独立使用实际抓取时刻。

## 25. Freshness

查询沿用 Odds V2 freshness：优先基于 `sourceUpdatedAt`，缺失时才回退到 `capturedAt`。因此即使刚抓取，只要源更新时间过旧，仍会返回现有对应状态 `STALE`，不会因为 capturedAt 新而误判 CURRENT。

## 26. actualRequestCost

PRE_MATCH Worker：`0`。分页和 retry 均未发生。

## 27. apiRemaining before/after

隔离额度探针：`66 -> 66`，Worker `/odds` 成本为 0。

补充审计：开发期启动完整 Nest 应用做本地 HTTP 冒烟时，既有且未修改的 `LIVE_STATUS_V2` Cron 在 `2026-08-09T09:59:02.704Z` 独立执行了 3 次 fixture 状态请求，使最近日志从 69 变为 66；这不是 PREMATCH Worker 或 `/odds` 请求。发现后立即停止完整应用，并把最终核验脚本改为无 Scheduler 的隔离实例，避免再次触发既有 Cron。

## 28. BOOKMAKER 数据增长

Bookmaker `0 -> 0`；Snapshot `0 -> 0`；Selection `0 -> 0`；Latest `0 -> 0`；Cursor `0 -> 0`。无 mock、无零赔率、无 Legacy 搬运。

## 29. Sporttery 数据未受影响

验收前后均为：SPORTTERY Snapshot `86`，SPORTTERY OddsLatest `84`。没有删除、重建 identity 或被 BOOKMAKER 覆盖。

## 30. Legacy/Mock 隔离

新 Worker 只写 Odds V2 的 BOOKMAKER 分支。查询接口只读 `OddsLatestV2/OddsSnapshotV2`，响应明确 `legacyFallback=false`；没有读取 Legacy Odds，也没有创建模拟/补零数据。

## 31. 查询接口

实现 `GET /matches/:matchId/odds`，只读 `OddsLatestV2`，固定 BOOKMAKER + PRE_MATCH，可按 bookmaker、marketKey 过滤。

本地 HTTP 冒烟：`GET /matches/1/odds?sourceType=BOOKMAKER&phase=PRE_MATCH` 返回 HTTP 200、`NO_ODDS_DATA`、空 snapshots、`legacyFallback=false`。

## 32. 历史接口

实现 `GET /matches/:matchId/odds/history`。必须限定 `provider`、`phase`、`bookmaker`、`marketKey`、`selectionKey`、`lineKey`、`from`、`to`，并支持 page/pageSize。缺少限定条件返回 HTTP 400，禁止整场全历史导出；完整限定的空数据查询返回 HTTP 200。

## 33. NestJS build

`npm run build`（backend）：PASS。

## 34. Next.js build

`npm run build`（frontend）：PASS；27 个路由完成生产构建。前端代码未修改。

## 35. TypeScript

`npx tsc --noEmit`（backend）：PASS。Next.js build 内置 TypeScript：PASS。

隔离核验命令：`npm run test:odds-v2-phase3 -- 2026-08-09`，结果 `QUOTA_TOO_LOW_FOR_CANARY`、`actualRequestCost=0`。

## 36. 是否批准开启 PREMATCH Cron

**不批准。** 原因不是 Worker 编译失败，而是真实额度不足导致单场/五场 Canary、真实样本、5/5 逐值核对、Latest/Cursor 实际闭环尚未执行。待 daily quota 恢复后，应先手工完成单场 Canary，再完成最多五场 Canary 和 5/5 数据核对；即使全部 PASS，仍需下一步明确确认才可增加 PREMATCH 自动执行 Cron。

## 修改文件

- `backend/src/modules/odds-v2/api-football-prematch-odds.client.ts`
- `backend/src/modules/odds-v2/odds-prematch-worker.service.ts`
- `backend/src/modules/odds-v2/odds-prematch-planner.controller.ts`
- `backend/src/modules/odds-v2/odds-prematch-request-planner.service.ts`
- `backend/src/modules/odds-v2/adapters/api-football-prematch-odds.adapter-v2.ts`
- `backend/src/modules/odds-v2/bookmaker-odds-query.service.ts`
- `backend/src/modules/odds-v2/bookmaker-odds.controller.ts`
- `backend/src/modules/odds-v2/odds-v2.module.ts`
- `backend/scripts/verify-odds-v2-phase3.ts`
- `backend/package.json`
- `docs/odds-v2-phase3-prematch-worker-canary.md`

未修改 Prisma schema/migration、前端、LIVE Odds、Legacy Odds、Sporttery writer、Sportmonks 或第二数据源；未增加 PREMATCH Worker Cron。

---

## 2026-08-10 Canary 补验收

本次首先通过 API-Football `GET /status` 读取真实额度，结果如下：

```json
{
  "dailyLimit": 7500,
  "dailyRemaining": 7489,
  "remainingRatio": 0.9985333333,
  "minuteLimit": 300,
  "minuteRemaining": 299
}
```

额度比例为 `99.85%`，通过单场 Canary 的 10% 门槛，也通过最多五场 Canary 的 20% 门槛。额度不再是本次阻塞原因。

随后使用真实当前时间 `2026-08-10T12:12Z` 调用冻结的 `Planner.planForExecution()`。结果：

- `businessDate=2026-08-10` 的 `OfficialMarketEntry` 数量为 0；
- 数据库现有官方快照只有 `2026-08-08`（154 条）和 `2026-08-09`（24 条）；
- 当前不存在“OfficialMarketEntry 已匹配 + Match=SCHEDULED + 未来 24 小时内开赛”的候选；
- Planner 批准数量为 0，`externalRequests=0`；
- 未调用 `/odds?fixture=`，未写入 BOOKMAKER Snapshot/Selection/Latest/Cursor。

没有通过篡改 Match 时间/状态、绕过 Planner、直接调用 Adapter 或使用历史 fixture 强行制造 Canary。以上任一做法都会破坏本阶段要求的真实链路和冻结边界。

补验收结论：`PREMATCH_WORKER_CANARY_NOT_APPROVED`。重新同步出含未来 SCHEDULED 比赛的当前业务日官方快照后，才可再次从单场 Canary 开始。PREMATCH Cron 继续关闭。
