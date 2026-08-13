# Product Data Phase 5B.2：Team Intelligence Scheduler 受控上线报告

验收日期：2026-08-11（Asia/Shanghai）  
Canary 业务日：2026-08-10  
最终结论：`TEAM_INTELLIGENCE_SCHEDULER_ROLLOUT_PASS`

> 2026-08-11 当时没有 `OfficialMarketEntry` 快照，无法产生真实到期计划。Canary 仅通过进程环境变量将业务日固定为已验收的 2026-08-10，并把 Planner 时钟固定为 2026-08-11 00:00 北京时间；请求、API 响应、数据库写入和 UI 均为真实链路。该覆盖变量没有写入 `.env.example`，也不会启用 Scheduler。

## 1. Standings 开关

- `TEAM_STANDINGS_CRON_ENABLED=true` 才启用。
- 仅精确字符串 `true` 生效；`false`、缺失和其他值都关闭。
- 与 `DISABLE_EXTERNAL_SCHEDULERS`、`ODDS_PREMATCH_CRON_ENABLED` 独立。

## 2. Availability 开关

- `TEAM_AVAILABILITY_CRON_ENABLED=true` 才启用。
- 仅精确字符串 `true` 生效；`false`、缺失和其他值都关闭。
- 可在 Standings 开启或关闭时独立运行。

## 3. 默认 OFF

`.env.example` 明确配置两个开关为 `false`。代码在环境变量缺失时也返回 `false`，不会因主 Scheduler 安全开关的值而自动开启。

## 4. Scheduler 解释

两个 Supervisor 每分钟检查一次本地计划，但检查不等于外部请求：

- Standings 仅在北京配置时间之后、当前业务日未成功同步时执行。
- Availability 仅在 Planner 返回 due node 时执行。
- 无计划、已完成、关闭、锁竞争和 quota 拒绝均为零业务请求路径。
- 状态只读接口：`GET /admin/team-intelligence/scheduler/status`。

## 5. Standings 频率

- 集中配置：`TEAM_STANDINGS_CRON_BEIJING_TIME=10:15`。
- 频率：每个中国彩票业务日最多一次成功批次。
- 赛后补同步保持关闭。
- 数据范围仅来自该业务日已匹配 `OfficialMarketEntry` 的唯一 `leagueId + season`，不扫描全球联赛。

## 6. Standings 去重

- 业务范围先按 `leagueId` 去重，再解析对应 season。
- 成功日志作为持久 Cursor；重复 Tick 返回 `ALREADY_SYNCED_BUSINESS_DAY`。
- 自动 SUCCESS 后下一真实 Tick 的进程外部请求增量为 `0`。
- 数据库唯一键复验无膨胀；三组冻结 Canary 仍为 16、16、18 行。

## 7. Availability Planner

新增 `TeamIntelligenceAvailabilityPlanner`。输入为业务日、官方已匹配 fixture、真实 kickoff 和已完成 Cursor；输出按北京自然日聚合的 due refresh node。Planner 本身不调用外部 API。

## 8. T-24 / T-6 / T-1

支持 `T_24H`、`T_6H`、`T_1H` 三个节点。Planner 根据每场比赛距开赛的分钟数选择最近且优先级最高的到期节点，不假设所有比赛同一开赛时间。

本次真实 Canary 选择：

- refresh node：`T_1H`
- 自然日：`2026-08-11`
- 官方唯一 fixture：16
- 该日期 fixture：15
- 进入节点的 fixture：7
- 最近开赛距离：60 分钟

## 9. Date batch

Availability 继续调用 `/injuries?date=YYYY-MM-DD&timezone=Asia/Shanghai`，没有 fixture N+1。

本次 16 个唯一 fixture 的实际外部请求为 `1` 个自然日请求；同一 `businessDate + refreshNode + naturalDate` 成功后持久去重。后续多个真实 Tick 均为 `NO_DUE_PLAN`，进程请求总数仍为 1。

## 10. Daily budget

- `TEAM_INTELLIGENCE_DAILY_BUDGET` 默认硬上限：100。
- 稳态目标：Standings 约 12 + Availability 最多约 6 = 约 18/业务日。
- 本次成功 Canary：Standings 13（包含一次批量 season 解析）+ Availability 1 = 14。
- 本轮调试期总计 66：5 次 Standings 尝试共 65 + 1 次 Availability。仍低于硬上限 100；报告生成后不再触发外部请求。

## 11. Quota freshness

复用 Phase 3.6C 的 `OddsBudgetGuard` 和受控 quota refresh，不建立第二套额度缓存。`STALE_QUOTA`、`UNKNOWN_QUOTA` 均 fail closed；低于 10% 停止 Team Intelligence，低于 20% 优先跳过 Standings。

Scheduler 成功日志现在持久化 `quotaWindowKey`、`observedAt`、daily/minute limit/remaining，使重启后的额度基线仍可复用。

## 12. Priority

优先级为：PREMATCH > 临近 Availability > Standings。

- Team Scheduler 在运行前检测 PREMATCH advisory lock。
- Availability due 时 Standings 跳过。
- quota 紧张时先跳过 Standings。
- PREMATCH 本轮持续启用，最近状态 `NO_DUE_PLAN`、成本 0。

## 13. Concurrency

Team Intelligence 外部工作并发为 `1`。Standings 与 Availability 共享进程级 external-running guard，避免同实例并发批次。

## 14. Global rate

新增进程级 `waitForApiFootballRateSlot()`，Team Provider 与 PREMATCH Odds Client 共同复用，整体最多 4 rps。HTTP 请求本身不被全程串行，只串行分配请求时间槽。

## 15. DB lock

- Standings PostgreSQL advisory lock：`17462015`
- Availability PostgreSQL advisory lock：`17462016`
- PREMATCH lock：`17462004`（只读检查，不修改 PREMATCH）
- 锁失败返回 `SKIPPED_LOCKED`、`requestCost=0`，适用于多 Nest 实例。

## 16. Standings logs

成功自动日志：

- runId：`team-standings-20260811024330016`
- businessDate：`2026-08-10`
- unique/planned/executed：`12 / 12 / 12`
- requestCost：13
- created/updated：`0 / 142`
- mapped/unmapped：`142 / 162`
- coverageRate：46.71%
- duplicateKeys：0
- 单联赛 48：`NO_DATA`，不会让其他 11 个联赛失败或反复重试

未映射行仅记为 `TEAM_MAPPING_REQUIRED`；它是行级数据质量信号，不再错误提升为整批重试条件。

## 17. Availability logs

成功自动日志：

- runId：`team-availability-20260811024645017`
- businessDate：`2026-08-10`
- refreshNode：`T_1H`
- naturalDates：`["2026-08-11"]`
- sourceRows / filteredRows：`44 / 40`
- uniqueAvailability：20
- created / updated：`0 / 40`
- requestCost：1
- duplicate database keys：0

## 18. Duplicate source rows

Provider 返回 40 条相关 payload 行，但仅 20 个唯一 `fixtureId + playerId`，因此 `duplicateSourceRows=20`。所有重复项通过现有唯一键合并，不被误报为数据库丢失。

## 19. Add/update only

Availability 保持 upsert/add-update-only；本轮没有删除缺席记录。Provider 未返回某球员不等价于球员已恢复。

## 20. Freshness

- Standings 继续返回 `CURRENT / STALE / UNKNOWN`；三组 Canary 为 `CURRENT`。
- Availability 的 `sourceUpdatedAt=null` 继续展示为未知，不因 Scheduler 刚执行就伪装成“实时伤停”。

## 21. Disabled 验收

两个开关均为 false 启动后跨过真实 Supervisor 周期：

- Standings Tick：2026-08-11 10:34:30，北京时间
- Availability Tick：2026-08-11 10:34:45，北京时间
- 两者状态：`TEAM_INTELLIGENCE_CRON_DISABLED_SAFE`
- scheduler external requests：0
- daily Team Intelligence cost：0

最终交付前再次以真实业务日 2026-08-11、无 Canary 覆盖启动：11:02:45 Availability 与 11:03:30 Standings 均返回同一安全状态，进程外部请求仍为 0；后端 3001 保持运行，两个 Team 开关均为 OFF。

## 22. Standings 自动 Canary

只开启 Standings，未调用手工 sync 接口。真实 Cron 于 10:43:30 触发并在 10:43:36 完成 `SUCCESS`。下一周期为 `ALREADY_SYNCED_BUSINESS_DAY`，外部请求增量 0。

调试期间安全阀曾拒绝两次 stale-baseline quota drop，并发现两个调度层阻断 bug：

1. 未映射行被错误当作整批失败；已改为保留行级告警但允许完成 Cursor。
2. API 返回 `NO_DATA` 的单联赛导致整批重试；已改为单联赛结果，不影响已成功联赛。

这些尝试及成本均保留在 SyncLog，没有删除或美化历史。

## 23. Availability 自动 Canary

Standings 成功后开启 Availability。真实 Cron 于 10:46:45 触发，Planner 批准一个 `T_1H` date batch，并在 10:46:46 完成 `SUCCESS`。未调用手工同步接口。

## 24. Request cost

Provider 暴露实际 request counter；每次真实 HTTP 尝试（包括最多一次 retry）都计入成本。

- 成功 Standings：logical 13，actual 13
- 成功 Availability：actual 1
- 重复 Standings Tick：0
- 重复 Availability Tick：0

## 25. Quota before/after

- Standings SUCCESS：`7442 -> 7429`，下降 13，与实际请求一致。
- Availability SUCCESS：`7429 -> 7428`，下降 1，与实际请求一致。
- 最终 freshness：`CURRENT`
- 最终 remaining ratio：`7428 / 7500 = 99.04%`

若下降明显超过 `actual cost + 2`，批次状态为 `UNEXPECTED_QUOTA_DROP`，不会推进成功 Cursor。

## 26. UI 自动更新

Scheduler 完成后没有手工写数据库。直接访问比赛 2932：

- 排名：天狼星第 1、布鲁马波卡纳第 12，capturedAt 为自动 Standings 时间。
- 伤停：主队 4 条、客队 2 条；capturedAt 中最新值为自动 Availability 时间。
- `sourceUpdatedAt=null` 保持未知语义。
- 比赛详情与积分榜接口 `externalApiRequests=0`。
- Headless Edge 桌面 1440×1000、移动 390×844 验证通过；浏览器外部 API 请求为 0。

## 27. Standings coverage

冻结的三个完整积分榜在自动同步后仍为：

| League | Provider | Mapped | 状态 | 重复键 |
| --- | ---: | ---: | --- | ---: |
| 113 | 16 | 16 | FULL / CURRENT | 0 |
| 283 | 16 | 16 | FULL / CURRENT | 0 |
| 94 | 18 | 18 | FULL / CURRENT | 0 |

自动批次覆盖全部 12 个业务日唯一联赛；其他联赛的未映射球队不会被模糊绑定。

## 28. Team mapping protection

Scheduler 只读取现有 verified `TeamDataSource`。新 provider Team ID 只写入 `TEAM_MAPPING_REQUIRED` 日志，不创建映射、不改 TeamAlias，也不让已映射球队无法落库。

## 29. PREMATCH 保护

- `ODDS_PREMATCH_CRON_ENABLED=true` 保持有效。
- 最近 Tick：`NO_DUE_PLAN`，requestCost 0。
- PREMATCH daily cost：0；lock 可用。
- 未修改 PREMATCH Planner、Worker、Cron、Cursor、Odds Contract 或赔率数据。
- 全局 request gate 只收口供应商速率，不改变 PREMATCH 业务语义。

## 30. Build

- NestJS backend build：PASS
- Next.js frontend build：PASS（27/27 static pages）
- Prisma validate：PASS

Prisma 仅输出既有的 package.json 配置弃用提示，schema 有效；本阶段未修改 Prisma schema 或 migration。

## 31. TypeScript

- backend `tsc --noEmit`：PASS
- frontend `tsc --noEmit`：PASS

## 32. 最终结论

两个 Scheduler 已完成、默认 OFF 安全、独立控制、真实自动 Canary 均成功；Availability 无 fixture N+1，数据库无重复膨胀，成本和 quota 可审计且低于硬预算，PREMATCH 未受影响。Lineups、Expected Lineups、Team News、LIVE Odds 和 AI 均保持 OFF。

`TEAM_INTELLIGENCE_SCHEDULER_ROLLOUT_PASS`

## 修改文件

- `backend/.env.example`
- `backend/src/common/scheduler/scheduler-flags.ts`
- `backend/src/common/scheduler/api-football-request-gate.ts`
- `backend/src/modules/data-provider/providers/football-provider.interface.ts`
- `backend/src/modules/data-provider/providers/api-football.provider.ts`
- `backend/src/modules/odds-v2/api-football-prematch-odds.client.ts`（仅接入共享 rate gate）
- `backend/src/modules/odds-v2/odds-v2.module.ts`（仅导出既有 quota 服务）
- `backend/src/modules/team-intelligence/team-intelligence-availability-planner.ts`
- `backend/src/modules/team-intelligence/team-intelligence-scheduler.config.ts`
- `backend/src/modules/team-intelligence/team-intelligence-scheduler.service.ts`
- `backend/src/modules/team-intelligence/team-intelligence-sync.service.ts`
- `backend/src/modules/team-intelligence/team-intelligence.controller.ts`
- `backend/src/modules/team-intelligence/team-intelligence.module.ts`
- `backend/scripts/inspect-team-scheduler.cjs`
- `docs/product-data-phase5b-2-team-intelligence-scheduler.md`

本阶段未修改前端业务代码、Prisma、OfficialMarketEntry、Matcher、Team Identity、Odds V2 Contract、PREMATCH Planner/Worker/Cron。
