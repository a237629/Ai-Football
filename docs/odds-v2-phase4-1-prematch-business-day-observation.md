# Odds V2 Phase 4.1：PREMATCH 业务日稳定性观察

业务日期：`2026-08-10`  
中国彩票业务窗口：`2026-08-10 10:00` 至 `2026-08-11 10:00`（Asia/Shanghai）  
UTC 窗口：`2026-08-10T02:00:00Z` 至 `2026-08-11T02:00:00Z`  
Phase 4.1 观察起点：`2026-08-10T14:30:00Z`（北京时间 22:30）  
本次统计时刻：`2026-08-10T14:46:44.974Z`

> 业务日尚未结束。本报告是可复核的阶段性快照，不冒充完整业务日结论。服务保持运行并继续由真实 Cron 观察。

## 1. Cron 修改前频率

Phase 4 使用 NestJS `EVERY_MINUTE`，即每分钟执行一次 Planner。它没有造成重复赔率请求，但产生了较多 `NO_DUE_PLAN` 轮次。

## 2. Cron 修改后频率

Phase 4.1 改为 NestJS `EVERY_5_MINUTES`（等价于 `*/5 * * * *`）。最终构建在 22:25 后启动，状态接口预告下一次为 22:30；真实 tick 在 `14:30:00.019Z` 发生，下一次预告为 14:35Z，频率收口 PASS。

仅 Scheduler 检查频率变化；六个 dueNode 与赔率采集规则没有变化。

## 3. PREMATCH 开关

PREMATCH 是否被调度由 `ODDS_PREMATCH_CRON_ENABLED=true` 与 PREMATCH 自身安全条件决定。外部 Scheduler 总开关继续用于保持 Match/LIVE/Legacy OFF，但 Sporttery 不再参与 PREMATCH enabled 判断。

当前：requested=true、enabled=true。

## 4. Sporttery 开关解耦

代码级隔离测试：

```json
{
  "prematch": true,
  "sportteryDisabled": false,
  "externalDisabled": true
}
```

证明未来即使 Sporttery 单独开启，PREMATCH 仍可运行。本阶段实际环境继续 `DISABLE_SPORTTERY_SCHEDULER=true`，没有真实开启 Sporttery。

## 5. Scheduler 组合

- PREMATCH Odds：ON
- Sporttery Scheduler：OFF
- Match Sync Cron：OFF
- LIVE_STATUS_V2：OFF
- Legacy Odds：OFF
- LIVE Odds：OFF
- AI Odds：OFF

Phase 4.1 观察起点之后，上述旧 Scheduler 外部请求日志为 0。

## 6. DB lock

继续使用 PostgreSQL transaction advisory lock（key `17462004`）。Phase 4 已实测锁占用时返回 `SKIPPED_LOCKED`、requestCost=0；Phase 4.1 改为 5 分钟后锁逻辑未改变。当前 lockStatus=AVAILABLE。

## 7. concurrency

Worker 继续使用严格两槽有限队列，`workerConcurrency=2`。没有无界并发；日预算临界处先按剩余额度裁剪，再为同 chunk 的第二个 item 预留 expected cost。

## 8. rate limit

API client 继续保持 250ms 全局请求间隔，约束为最多 4 requests/s。频率改为 5 分钟没有提高并发或发送速率。

## 9. 观察窗口

完整业务窗口尚未结束。Phase 4.1 代码观察从北京时间 22:30 开始，将持续到次日 10:00；当前只覆盖约 17 分钟。未修改 kickoff、Cursor、Match 或 Plan Item，也未手工调用 execute 或 `/odds`。

## 10. Cron 总轮数

当前业务窗口内共有 26 条 PREMATCH Cron run log，其中包含 Phase 4 的每分钟历史轮次。Phase 4.1 自 22:30 起共有 4 个真实 5 分钟轮次（22:30、22:35、22:40、22:45）。

## 11. NO_DUE 轮数

业务窗口累计 `NO_DUE_PLAN=24`；Phase 4.1 的 4/4 轮均为 `NO_DUE_PLAN`、cost=0。这是正常结果，未为制造数据重复抓 fixture。

另有 Phase 4 锁测试 `SKIPPED_LOCKED=1`，cost=0。

## 12. planned nodes

当前累计真实自动 planned nodes=12。Phase 4.1 观察开始后尚无新 due node，因此新增 planned=0。

## 13. executed nodes

当前累计自动 executed nodes=12，全部来自真实 Scheduler；Phase 4.1 开始后新增 executed=0。

## 14. committed nodes

当前累计自动 committed nodes=12，成功率 100%。Phase 4.1 开始后尚未到新节点窗口，新增 committed=0。

## 15. noOdds

当前累计 `REQUEST_SUCCESS_NO_ODDS=0`。

## 16. failed

当前自动节点 failed=0；没有 401、403、429、LIMIT_REACHED、UNEXPECTED_QUOTA_DROP 或 transaction failure。

## 17. duplicateNodeRequests

按 `fixtureId + dueNode` 汇总全部自动 node log，duplicateNodeRequests=`0`。竞彩/北单重叠没有造成重复请求。

## 18. 六节点分布

| dueNode | planned | executed | committed | noOdds | failed |
|---|---:|---:|---:|---:|---:|
| FIRST_CAPTURED | 0 | 0 | 0 | 0 | 0 |
| MID_12H | 0 | 0 | 0 | 0 | 0 |
| MID_9H | 2 | 2 | 2 | 0 | 0 |
| MID_6H_OR_3H | 9 | 9 | 9 | 0 | 0 |
| NEAR_90M | 1 | 1 | 1 | 0 | 0 |
| FINAL_15M | 0 | 0 | 0 | 0 | 0 |

业务日未结束，表中 0 不代表节点缺失，只表示截至统计时刻尚未由真实时间到达或已不适用。

## 19. requestCost

当前业务日 PREMATCH execute requestCost=17，其中 Phase 3.6C Canary=5、Phase 4 自动 Cron=12、Phase 4.1 观察后=0。

## 20. budgetUsage

actual=17，daily hard budget=1200，usagePercent=1.42%，剩余 1183。当前未接近预算上限。

## 21. quota before/after

最后一次有请求的自动 batch：dailyRemaining `7482 → 7470`，下降 12，与 actualRequestCost=12 一致。Phase 4.1 四轮均 cost=0，当前仍为 7470/7500、freshness=CURRENT、source=RESPONSE_HEADER，没有异常下降。

## 22. Snapshot 增长

业务日 API-Football BOOKMAKER PRE_MATCH 基线为 0，当前 `OddsSnapshotV2=289`，增长 289。17 个成功 fixture observations 平均 17.00 snapshots/observation。

## 23. Selection 增长

基线 0，当前 `OddsSelectionV2=646`，增长 646；平均 38.00 selections/成功 observation。

## 24. Latest

当前 `OddsLatestV2=274`。所有成功观察均推进 Latest/lastSeenAt；15 个 identity 具有两个真实 Snapshot，因此 Snapshot 289 与 Latest 274 的差值符合历史形成逻辑。赔率未变的 2 个观察没有创建新 Snapshot，但推进了观察状态。

## 25. Cursor

当前 `OddsSyncCursorV2=16`，对应 16 个 unique matched fixture。全部自动成功节点为 `NODE_COMMITTED`；COMMITTED/NO_ODDS 节点不重新规划，当前 duplicate=0。

## 26. dedupe

newSnapshots=289；自动重复观察中 unchangedObservations=2。未变 payload 没有新增 Snapshot，变化 payload 才形成历史。当前未发现“赔率不变但 Snapshot 持续增长”，状态 PASS；不输出 DEDUPE_FAILURE。

## 27. sourceUpdatedAt

Latest 中 sourceUpdatedAt known=`274/274`，覆盖率 100%。按真实 provider source time 与 freshness threshold 计算：CURRENT=0、STALE=274、UNKNOWN=0。

全部为 STALE 是正确语义：源更新时间已经超过阈值；不能因为 capturedAt 较新就伪标 CURRENT。

## 28. bookmaker 覆盖

16 个 unique matched fixtures 中：

- Bet365：16，100%
- Pinnacle：16，100%
- SBO：16，100%
- Betfair：16，100%

均来自真实 API 数据，没有静态补齐。

## 29. market 覆盖

- MATCH_WINNER：16/16，100%
- ASIAN_HANDICAP：16/16，100%
- OVER_UNDER：16/16，100%

## 30. UI 抽查

浏览器抽查自动 Cron 首次采集的 matchId `2940、2943、2944、2956、2957`：5/5 OddsCenter 均显示 4 张欧赔公司卡片，Bet365/Pinnacle/SBO/Betfair 全部可见。

欧赔监控、亚盘监控、大小球分析 3/3 PASS；浏览器触发 API-Football 请求数=0，页面只读取后端数据库。

## 31. History 走势

当前有 15 个 identity 形成两个真实 Snapshot。抽查三组 History API 均 HTTP 200、total=2：

- SBO / OVER_UNDER / line 2.25
- Betfair / MATCH_WINNER / NO_LINE
- Bet365 / MATCH_WINNER / NO_LINE

采集点为 `13:16:18Z` 与 `14:05:01Z`。前端已实测显示“2 个真实快照”与真实趋势图，没有制造曲线。

## 32. hidden scheduler

Phase 4.1 观察起点 `14:30Z` 之后，MATCH、LIVE_STATUS_V2、Legacy ODDS、SPORTTERY_ODDS_V2 外部请求日志均为 0，当前状态 PASS。

完整披露：业务日早些时候、Phase 4.1 上线前存在 8 条历史 Match/Legacy ODDS 日志（03:32Z–03:37Z 与 12:32Z）。它们不属于当前观察窗口，不能据此声称当前隐藏 Scheduler 活跃；完整日最终报告会继续单独列示该前置活动。

## 33. Manual Review

`26083-0289-B53714` 与 `26083-0290-B110532` 仍为 matchId=null、matchedFixtureId=null、matchStatus=UNMATCHED。没有为提高覆盖率自动强绑。

## 34. Build

- Backend `npx tsc --noEmit`：PASS
- NestJS `npm run build`：PASS
- Frontend `npx tsc --noEmit`：PASS
- Next.js `npm run build`：PASS（27 routes）
- `npx prisma validate`：PASS

本阶段修改文件：

- `backend/src/common/scheduler/scheduler-flags.ts`
- `backend/src/modules/odds-v2/odds-prematch-cron.service.ts`
- `backend/scripts/verify-odds-v2-phase4-1-observation.cjs`
- `scripts/verify-phase4-1-five-match-ui.mjs`
- `docs/odds-v2-phase4-1-prematch-business-day-observation.md`

未修改六节点、Planner、Adapter、Odds V2 Contract、Prisma schema、UI、OfficialMarketEntry、Matcher 或 Team Identity。

## 35. 最终结论

Cron 5 分钟收口、PREMATCH/Sporttery 解耦、Scheduler 组合、DB lock、concurrency=2、4 rps、去重、额度、数据库增长、四公司/三市场覆盖、5 场 UI 与三组真实 History 均通过当前阶段检查。

但业务日结束时间为 `2026-08-11T02:00:00Z`，当前尚未到达，不能签发完整业务日 STABLE PASS。

**PREMATCH_BUSINESS_DAY_OBSERVATION_IN_PROGRESS**

运行环境保持：PREMATCH ON，其余外部 Scheduler OFF；继续观察真实 Planner，不手工 execute，不开启 LIVE Odds 或 AI Odds。
