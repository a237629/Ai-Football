# Odds V2 Phase 3.6 真实 Bookmaker UI 闭环验收

验收时间：2026-08-10（Asia/Shanghai）  
最终状态：`PREMATCH_WORKER_CANARY_NOT_APPROVED`

## 1. 验收边界

本轮只执行 Phase 3 Canary 补验收与真实 UI 闭环验证。未修改赔率 UI、Odds V2 Contract、Prisma、Planner、BudgetGuard、PREMATCH Worker、Sporttery、Match、Matcher，也未开启 PREMATCH Cron。

## 2. 真实 API-Football Quota

通过独立 `GET /status` 只读探测获得：

| 指标 | 值 |
| --- | ---: |
| dailyLimit | 7500 |
| dailyRemaining | 7489 |
| remainingRatio | 99.85% |
| minuteLimit | 300 |
| minuteRemaining | 299 |

额度满足单场 Canary（>=10%）和最多五场 Canary（>=20%）的门槛。

## 3. Planner 前置验收

真实当前时间为 `2026-08-10T12:12Z`。冻结 Planner 对 `businessDate=2026-08-10` 的结果：

| 指标 | 值 |
| --- | ---: |
| officialUniqueMatches | 0 |
| matchedMatches | 0 |
| scheduledCandidates | 0 |
| plannedRequests | 0 |
| externalRequests | 0 |

数据库官方快照分布：

| businessDate | OfficialMarketEntry | 最早开赛 UTC | 最晚开赛 UTC |
| --- | ---: | --- | --- |
| 2026-08-09 | 24 | 2026-08-09T09:00:00Z | 2026-08-09T22:30:00Z |
| 2026-08-08 | 154 | 2026-08-08T05:40:00Z | 2026-08-09T00:00:00Z |

只读查询确认当前不存在“已匹配、Match=SCHEDULED、尚未开赛”的官方赛事。因此没有合法的 Plan Item 可交给 Worker。

## 4. 单场与五场 Canary

单场 Canary 未执行。原因不是额度不足，而是 Planner 批准数为 0。Worker 要求每个 fixture/planItemId 必须仍存在于实时 `planForExecution()` 结果中，不能使用历史计划项。

最多五场 Canary 同样未执行。没有修改 Match 状态/时间，没有绕过 Planner，也没有直接调用 API 客户端伪装完整链路。

本轮真实 `/odds?fixture=` 请求数：`0`。

## 5. 原始 API 到数据库逐值核对

本轮真实 raw API 样本为 0 组，因而以下验收不能宣告通过：

1. bookmakerId/name 一致；
2. market 一致；
3. lineKey 一致；
4. MATCH_WINNER HOME/DRAW/AWAY 一致；
5. ASIAN_HANDICAP HOME/AWAY 一致；
6. OVER_UNDER OVER/UNDER 一致；
7. sourceUpdatedAt 一致；
8. OddsLatestV2 指向正确；
9. Cursor `NODE_COMMITTED` 正确；
10. 页面显示与 API DTO 一致。

不能用模拟数据、旧 payload 或直接数据库写入补足要求的五组样本。

## 6. 亚洲盘与大小球专项

由于没有真实 Canary raw payload，盘口正负方向和 `2.5 / 2.75 / 3.0` 多 line 不覆盖只能保留为待验收项。本轮没有修改已经冻结的 Adapter 或 line identity。

## 7. GET odds 与 OddsCenter

`GET /matches/:matchId/odds` 和 Phase 3.5 `OddsCenter` 的代码路径保持不变。本轮没有真实 BOOKMAKER 数据进入数据库，因此不能完成 raw API -> Adapter DTO -> Database -> Latest -> HTTP DTO -> OddsCenter 的真实值闭环，也没有为了通过验收重新设计 UI。

“只有一条历史时显示 `首次采集 · 历史数据不足`”的既有逻辑未修改；本轮没有真实 Snapshot 可用于浏览器逐值证明。

## 8. 数据库影响

Planner 阶段即停止，未进入 Worker 请求和事务：

- BOOKMAKER Snapshot：无新增；
- BOOKMAKER Selection：无新增；
- BOOKMAKER Latest：无新增；
- PRE_MATCH Cursor：无新增；
- Sporttery：未修改；
- Prisma schema/migration：未修改。

## 9. 验收工具文件

- `backend/scripts/probe-api-football-quota.ts`
- `backend/scripts/inspect-prematch-canary-dates.ts`
- `backend/scripts/verify-odds-v2-phase3-6-real-canary.ts`
- `docs/odds-v2-phase3-prematch-worker-canary.md`
- `docs/odds-v2-phase3-6-real-bookmaker-ui-validation.md`

工具脚本只负责真实额度读取、Planner/Worker 编排与逐值验收，不改变冻结业务代码。

## 10. 继续验收的必要条件

需要先由既有官方赛事同步流程生成当前业务日、已匹配且未来开赛的 OfficialMarketEntry/Match。该前置数据存在后，重新执行：先 1 场；单场 COMMITTED 且剩余额度 >=20% 时，总计最多 5 场；至少完成 5 组 raw -> Adapter -> DB -> Latest/Cursor -> HTTP DTO -> OddsCenter 逐值核对。

即使届时全部通过，也不得自动开启 PREMATCH Cron。

## 11. 结论

真实额度充足，但当前数据库没有任何 Planner 可批准的真实赛前 fixture，完整真实 UI 链路无法执行。为避免绕过冻结规则或制造数据，本轮结论为：`PREMATCH_WORKER_CANARY_NOT_APPROVED`。
