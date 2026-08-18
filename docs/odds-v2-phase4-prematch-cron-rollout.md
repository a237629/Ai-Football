# Odds V2 Phase 4：PREMATCH Cron 受控上线报告

业务日期：`2026-08-10`  
最终状态：`PREMATCH_CRON_ROLLOUT_PASS`  
上线范围：仅 API-Football PRE_MATCH Odds；LIVE Odds、AI Odds、Legacy Odds、Match Sync、LIVE_STATUS_V2 均保持关闭。

## 1. PREMATCH 独立开关

新增 `ODDS_PREMATCH_CRON_ENABLED`。只有值严格为 `true`，且现有外部 Scheduler 与 Sporttery Scheduler 仍处于安全关闭状态时，PREMATCH Cron 才会执行。`DISABLE_EXTERNAL_SCHEDULERS=false` 本身不能开启 PREMATCH。

## 2. 默认状态

`backend/.env.example` 默认 `ODDS_PREMATCH_CRON_ENABLED=false`。变量缺失也视为 false，不会因配置 fallback 自动开启。

## 3. Scheduler 安全

Phase 4 的有效开启条件为：专用 PREMATCH 开关 true，同时 `DISABLE_EXTERNAL_SCHEDULERS=true`、`DISABLE_SPORTTERY_SCHEDULER=true`。状态接口实测：Match Sync=OFF、LIVE_STATUS_V2=OFF、Legacy Odds=OFF、LIVE Odds=OFF、AI Odds=OFF，只允许 PREMATCH。

## 4. Cron 频率

使用 NestJS `EVERY_MINUTE`。每分钟只执行 Planner 并处理当前真正 due 的 Plan Item；没有新增 10/30/60 分钟赔率轮询节点，也不会全量重抓所有 fixture。

## 5. Planner 复用

正式链路固定为 `Cron → OddsPreMatchRequestPlanner.planForExecution() → approved Plan Items`。Cron 不扫描 OfficialMarketEntry 自行生成任务，不决定 fixture、dueNode、优先级或比赛时间。六节点保持：FIRST_CAPTURED、MID_12H、MID_9H、MID_6H_OR_3H、NEAR_90M、FINAL_15M。

## 6. Worker 复用

approved Plan Item 继续交给原 `OddsPreMatchWorkerService.execute()`。Worker 仍执行二次 Planner 校验、BudgetGuard、API client、Adapter、单 fixture Prisma transaction、Latest 与 Cursor。单 fixture 事务成功才写 `NODE_COMMITTED`；事务语义未改变。

## 7. 并发

Worker 使用严格的两槽有限队列：每轮最多两个 approved item 并发执行，下一 chunk 必须等待前一 chunk 完成。没有对全部 fixture 使用无界 `Promise.all`。日预算剩余额度会先裁剪队列，chunk 内再预留 expected cost，避免两个并发 item 在 1200 边界上越界。

## 8. request rate

API client 增加 250ms 全局发送间隔，单 Nest 进程最多约 4 requests/s；分页与 retry 也经过同一 gate。本次自动运行 12 requests 耗时 9.674 秒，实际平均约 1.24 requests/s。

## 9. DB lock

每轮使用 PostgreSQL transaction advisory lock，key=`17462004`。锁覆盖完整 Planner→Worker batch；不引入 Redis。实测外部会话持锁跨过分钟边界后，Cron 返回 `SKIPPED_LOCKED`，request cost=0，释放后 `lockStatus=AVAILABLE`。

## 10. duplicate fixture 保护

Cron 在 Planner 结果上再次按 `fixtureId + dueNode` 去重；竞彩与北单指向同一 fixture 时只保留一个任务。首次自动运行后的下一分钟为 `NO_DUE_PLAN`、cost=0，证明 12 个已提交节点没有重复请求。

## 11. BudgetGuard

每个 batch 与每个分页/重试前继续检查 dailyRemaining、remainingRatio、minuteRemaining、quota freshness 和 PREMATCH bucket。配置只提供 limit capacity，绝不伪造 remaining。

## 12. quota freshness

`STALE_QUOTA` 与 `UNKNOWN_QUOTA` 自动 fail closed，Cron 状态为 `QUOTA_REFRESH_REQUIRED`。当前自动运行使用 response-header observation：7482/7500、CURRENT；执行后为 7470/7500、CURRENT。

## 13. quota refresh 策略

CURRENT observation 直接复用，本次 Cron 没有调用 `/status`。仅 STALE/UNKNOWN 才允许调用一次现有 quota refresh；同一进程与持久日志共同限制最短间隔为 15 分钟，避免每分钟刷新。

## 14. daily PRE budget

硬上限保持 `ODDS_PREMATCH=1200`。Cron 按中国彩票业务窗口（北京 10:00 至次日 10:00）聚合 `ODDS_PREMATCH_EXECUTE.requestCount`，并把已消费值传给 Planner、队列裁剪与 Worker。当前日成本 17/1200（1.42%）。

## 15. retry

沿用冻结策略：timeout/5xx 最多一次受限 retry；每次 retry 经过 rate gate 与 BudgetGuard，并计入 actualRequestCost。429 不立即 retry；401/403 映射 `NON_RETRYABLE_CONFIG`。

## 16. error abort

任一 chunk 出现 `NON_RETRYABLE_CONFIG`、`RATE_LIMITED` 或 `LIMIT_REACHED`，停止提交后续 chunk。Worker 内部也在严重结果后停止后续 item；已开始的最多仅为当前两个受控并发槽。

## 17. quota abnormal drop

每个最多两 fixture 的 chunk 后比较 response-header remaining drop 与 actualRequestCost。若下降超过实际成本+2 的容忍值，立即 `UNEXPECTED_QUOTA_DROP` 并终止 batch。本次 7482→7470 与 12 requests 完全一致，未触发异常。

## 18. SyncLog

每轮写入 `SyncLog(type=ODDS_PREMATCH_CRON)`：runId、startedAt、finishedAt、durationMs、businessDate、plannerCandidates、plannedRequests、executed/committed/noOdds/failed、各类 skip、actualRequestCost、quota before/after/freshness 与 databaseGrowth。禁用 tick 不刷数据库日志；锁冲突会记录 cost=0 的 `SKIPPED_LOCKED`。

## 19. node log

Cron run message 内为每个执行 fixture 记录 fixtureId、matchId、officialCode、dueNode、priority、requestCount、result、createdSnapshots、createdSelections、updatedLatest、nodeDisposition；不写完整 provider 巨型 payload。

## 20. status endpoint

新增 `GET /admin/odds-v2/prematch/cron/status`，返回 enabled/requested、Scheduler 安全项、last tick/run、last cost、daily PREMATCH cost/budget、current quota/freshness、nextCronApprox、lockStatus、workerConcurrency=2、maxRequestsPerSecond=4 和 businessDate。读取接口不会触发外部请求。

## 21. disabled 状态验收

以 `ODDS_PREMATCH_CRON_ENABLED=false` 启动并跨过真实分钟边界：`lastTickAt=2026-08-10T14:03:00.009Z`、`lastTickStatus=PREMATCH_CRON_DISABLED_SAFE`、externalRequests=0；未产生 PREMATCH run log 或赔率增长。

## 22. enabled 状态验收

以 `ODDS_PREMATCH_CRON_ENABLED=true`、其余调度安全关闭启动：status endpoint 返回 enabled=true、requested=true，五类非 PREMATCH Scheduler 全部 OFF。最终构建重启后的真实 tick 为 `NO_DUE_PLAN`、cost=0，服务保持运行。

## 23. 首次 Cron 结果

没有手工调用 Cron。系统时钟在 `2026-08-10T14:05:00.037Z` 自动触发：plannerCandidates=16、plannedRequests=12、executedFixtures=12、committedFixtures=12、noOdds=0、failed=0、skippedAlreadyCaptured=4、duration=9674ms、result=SUCCESS。

## 24. 自动 COMMITTED 样本

代表样本：officialCode=`26083-0273-B105148`、matchId=2914、fixtureId=1565210、dueNode=NEAR_90M、priority=400、requestCount=1、result=COMMITTED、createdSnapshots=16、createdSelections=36、updatedLatest=18、nodeDisposition=NODE_COMMITTED。其余 11 场也全部 COMMITTED。

## 25. Odds UI 变化

自动采集后直接访问数据库驱动 UI：match 2914 的 Latest 采集时间由 21:16 更新到 22:05；大小球卡片由 8 增至 9，真实历史由一条增至两条并显示走势图。OddsCenter、欧赔监控、亚盘监控、大小球分析均展示 Bet365/Pinnacle/SBO/Betfair 的新数据；浏览器触发外部 API 请求数为 0。

截图沿用最新自动验收输出：[OddsCenter](assets/phase3-6c-match-odds-center.png)、[赔率监控](assets/phase3-6c-odds-monitor.png)。

## 26. requestCost

首次自动 batch quotaRefreshRequestCost=0、oddsRequestCost=12、total=12。6 个 Worker execute log 各 cost=2，总和 12。下一分钟 `NO_DUE_PLAN`=0；锁测试 `SKIPPED_LOCKED`=0；未发现隐藏 Scheduler 消耗。

## 27. daily budget usage

Phase 3.6C Canary 5 + Phase 4 自动 Cron 12 = 当前业务日 PREMATCH cost 17；使用率 1.42%，剩余 1183，远低于硬上限 1200。API daily remaining 当前 7470/7500，quota level=NORMAL。

## 28. database growth

首次自动 batch：createdSnapshots=209、createdSelections=466、updatedLatest=211。保护阈值按 committed fixture 监测异常快照膨胀，`possibleDedupeFailure=false`。当前 API-Football BOOKMAKER PRE_MATCH 总量：4 bookmakers、289 snapshots、646 selections、274 latest、16 cursors。

## 29. Sporttery 保护

自动运行窗口内没有 `SPORTTERY_ODDS_V2` 外部日志。Sporttery 当前保持 104 snapshots、84 latest；PREMATCH Cron 不读取或修改 SPORTTERY identity、Latest、Cursor。

## 30. Legacy 隔离

自动运行窗口内 `MATCH/LIVE_STATUS_V2/ODDS/SPORTTERY_ODDS_V2` 无任何 unrelated external SyncLog。新 Cron 只写 Odds V2 BOOKMAKER/PRE_MATCH，不读取 Legacy OddsHistory；Legacy Scheduler 继续 OFF。

## 31. Manual Review 保持

`26083-0289-B53714` 与 `26083-0290-B110532` 均保持 matchId=null、matchedFixtureId=null、matchStatus=UNMATCHED。Cron 没有调用 teams/search/fixtures，也没有强制绑定。

## 32. Build

- NestJS `npm run build`：PASS
- Next.js `npm run build`：PASS（27 routes）
- `npx prisma validate`：PASS

## 33. TypeScript

- Backend `npx tsc --noEmit`：PASS
- Frontend `npx tsc --noEmit`：PASS

本阶段修改文件：

- `backend/.env.example`
- `backend/src/common/scheduler/scheduler-flags.ts`
- `backend/src/modules/odds-v2/api-football-prematch-odds.client.ts`
- `backend/src/modules/odds-v2/odds-prematch-worker.service.ts`
- `backend/src/modules/odds-v2/odds-prematch-cron.service.ts`
- `backend/src/modules/odds-v2/odds-prematch-planner.controller.ts`
- `backend/src/modules/odds-v2/odds-v2.module.ts`
- `backend/scripts/verify-odds-v2-phase4-cron.cjs`
- `docs/odds-v2-phase4-prematch-cron-rollout.md`

没有修改 Prisma schema、Planner 规则、Adapter/Contract、赔率 UI、OfficialMarketEntry、Matcher、Team Identity 或 Sporttery writer。

## 34. 下一阶段建议

保持当前仅 PREMATCH 开启的安全组合，继续观察一个完整中国彩票业务日，并按 Official/Matched/Planned/Executed/Committed/No Odds/Failed、API cost、1200 budget、quota、bookmaker/market coverage、Snapshot/Selection growth 汇总。未完成完整业务日观察前，不开启 LIVE Odds、AI Odds、Legacy Odds 或其他外部 Scheduler。

## 最终结论

独立开关、默认 OFF、真实分钟 Cron、Planner/Worker 复用、两槽并发、4 rps gate、PostgreSQL lock、fixture+node 去重、BudgetGuard、quota freshness/异常下降、运行与 node 日志、管理状态接口、真实自动 12/12 COMMITTED、UI 自动更新、Build/TypeScript/Prisma 全部通过。

**PREMATCH_CRON_ROLLOUT_PASS**

LIVE Odds 与 AI Odds 继续禁止，等待下一步确认。
