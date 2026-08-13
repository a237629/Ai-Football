# Phase 6 Daily Official Data Bootstrap 验收报告

> 当前结论：`DAILY_BOOTSTRAP_OBSERVATION_IN_PROGRESS`。代码、关闭态、2026-08-11 真实当前日和同日自动低频刷新已完成；尚未经历 2026-08-12 10:15（Asia/Shanghai）的真实新业务日自动全链路，因此不得标记最终 PASS。

## 1. 当前上游缺口

2026-08-11 初始 `OfficialMarketEntry=0`。安全手工读取官方源后确认并非空盘：竞彩业务窗口 10 场、北单业务窗口 13 场。问题是新业务日没有稳定的官方数据初始化入口，而不是官方源无赛事。

## 2. 独立开关

新增 `DAILY_OFFICIAL_BOOTSTRAP_ENABLED`，只接受字符串 `true`。它与 PREMATCH、Standings、Availability、Sporttery Odds 以及旧的全局 Scheduler 开关完全独立。

## 3. 默认 OFF

代码和 `.env.example` 默认均为 `false`；缺失也为 `false`。先完成关闭态验收后，才在本机运行配置中显式设为 `true`，用于下一真实业务日观察。没有打开 `DISABLE_EXTERNAL_SCHEDULERS=false`。

## 4. Business Day

复用冻结函数 `getChinaLotteryBusinessWindow`，未建立第二套日期逻辑。2026-08-11 窗口为北京时间 `2026-08-11 10:00:00` 至 `2026-08-12 10:00:00`，UTC 为 `[2026-08-11T02:00:00Z, 2026-08-12T02:00:00Z)`，requestedDates 为 `2026-08-11`、`2026-08-12`。

## 5. Official Sync

Bootstrap 复用 `SportteryJingcaiProvider` 与 `BeijingDanchangProvider`。官方记录通过 `storeOfficialEntries` 独立落库，Fixture 完成后再调用冻结 Matcher。官方资格记录只 add/update，不因 Feed 缺项或错误删除。

## 6. Source 状态

输出并持久化 `SOURCE_OK_WITH_DATA`、`SOURCE_OK_EMPTY`、`SOURCE_ERROR`、`PARSE_ERROR`。解析错误与 HTTP/源错误分离；单源失败保留另一个源和数据库现有记录，并产生 `PARTIAL_SOURCE_ERROR`。

## 7. Entry 生成

2026-08-11：竞彩 Feed 23 条、窗口 10 条；北单 Feed 47 条、窗口 13 条。首次安全官方同步创建 23 条 `OfficialMarketEntry`。Bootstrap 再执行时为 created 0、updated 0、unchanged 23，无重复 Entry。

## 8. API Fixture Sync

仅因当前业务日存在官方比赛才执行 exact-date batch。请求两个自然日，不逐 fixture 请求：

- 2026-08-11：119 条
- 2026-08-12：322 条
- 合并去重：441 条
- 业务窗口：214 条
- 数据库业务窗口 API-Football Match：214 条

## 9. Fixture Cost

真实 Bootstrap 的 Fixture 成本为 2 requests。后续手工幂等执行和 10:15 自动低频检查均为 0 个 API-Football requests。额外执行一次只读额度实测 `/status`，单独成本 1，不计入 Bootstrap 日预算。

## 10. Match Upsert

继续通过既有 DataSource `(providerName, externalId)` upsert。真实运行 created 212、updated 2、persistedWindowCount 214；没有删除 Match，也没有重复 fixture Match。

## 11. Team Identity

复用现有 Team、TeamAlias、TeamDataSource 和中文映射。Fixture 同步统计 chineseMapped 36。没有在 Bootstrap 中新增模糊相似度绑定规则。

## 12. Matcher

Fixture 完成后只对 2026-08-11 调用冻结 Official Match Matcher 2.0。未修改 ±30 分钟、HOME/HOME、AWAY/AWAY、联赛消歧和 confidence 规则。

## 13. Mapping Required

2026-08-11 结果：officialEntries 23、matchedEntries 3、unmatchedEntries 20、ambiguousEntries 0、uniqueMatches 2、mappingRequired 20、matchRate 13.04%。20 条保持待映射状态，没有为追求 100% 而自动模糊绑定；其他已确认比赛继续完成 Bootstrap。

## 14. Integrity

真实审计：staleMatchReferences 0、missingDataSources 0、fixtureConflicts 0，问题列表为空。任何一项非 0 都会返回 `BOOTSTRAP_INTEGRITY_FAILED`，不会发出 Ready。

## 15. Bootstrap Cursor

复用 `SyncLog`，provider=`DAILY_BOOTSTRAP`、type=`DAILY_OFFICIAL_BOOTSTRAP`，持久化 STARTED、OFFICIAL_SYNCED、FIXTURES_SYNCED、MATCHED、INTEGRITY_PASS、BUSINESS_DAY_READY/失败状态、runId、businessDate、slot、请求成本和额度观察。

## 16. BUSINESS_DAY_READY

2026-08-11 于 `2026-08-11T03:27:08.809Z`（北京时间 11:27:08）产生 Ready。状态接口当前显示 10 条竞彩、13 条北单、22 场官方唯一比赛、2 个已关联 Match、20 条未关联记录、2 场 scheduled Match。

## 17. PREMATCH 依赖

PREMATCH Cron 在 enabled 检查后、Planner 前检查当前业务日 Ready。未 Ready 返回 `NO_BUSINESS_DAY_DATA` 且 externalRequests=0。只增加 Cron 门禁，未修改 Planner 或 Worker。

## 18. Standings 依赖

Standings Scheduler 在任何 Planner/外部调用前检查 Ready；未 Ready 返回 `WAITING_FOR_DAILY_BOOTSTRAP`。

## 19. Availability 依赖

Availability Scheduler 同样在 Availability Planner 前检查 Ready；status 查询在未 Ready 时也不会执行 Availability Planner。

## 20. Idempotency

同日重复安全执行结果：`ALREADY_BOOTSTRAPPED`、changes 0、externalApiRequests 0。Bootstrap 日成本执行前后都为 2；Entry、Match、DataSource 均未重复。

## 21. Official Refresh

集中配置时点为 10:15、14:00、18:00（Asia/Shanghai）。Supervisor 只用于命中低频 slot，不按分钟请求 Feed。同一 slot 由持久化 cursor 防止重复。

## 22. 增量赛事

每次 Refresh 比较 Entry 静态 identity/有意义字段。0 new / 0 meaningful update 时停止，不请求 API-Football；有新增或有意义更新时，仅刷新受影响的业务窗口 natural date，再运行 Matcher 与 Integrity。

## 23. API Budget

独立 `DAILY_BOOTSTRAP_API_BUDGET` 默认 50/day，只统计 API-Football。当前 Bootstrap 日成本 2/50，官方 Feed 请求单独审计、不占 API-Football 预算。

## 24. Quota

复用 OddsBudgetGuard、Quota freshness 和全局 API-Football rate gate，没有第三套额度缓存。Fixture 后把最新响应头观察写入既有 SyncLog 型额度观察，便于进程重启恢复。真实额度复核：dailyLimit 7500、dailyRemaining 7426、remainingRatio 99.01%、minuteLimit 300、minuteRemaining 299。

## 25. Lock

Bootstrap 使用独立 PostgreSQL transaction advisory lock `17462020`。还会检查 PREMATCH lock `17462004`，因此优先级低于临近 PREMATCH、高于 Team Standings/Availability；冲突返回 `SKIPPED_LOCKED` 或 `SKIPPED_PREMATCH_PRIORITY`。

## 26. Status Endpoint

新增：

- `GET /admin/bootstrap/status`：只读，不触发外部请求；连续读取前后 Bootstrap 进程请求计数保持 0。
- `POST /admin/bootstrap/business-day`：默认且只允许 safe mode，支持明确 businessDate 手工补跑。

状态包含 enabled、businessDate、bootstrapStatus、dataState、各市场数量、唯一比赛数、matched/unmatched/scheduled、时间、成本、quota、lock 和下一运行时间。

## 27. UI Initializing

比赛清单响应新增 `dataState` 与 `bootstrapStatus`。`DATA_INITIALIZING` 时 Today Matches 显示“今日赛事数据正在同步”，数量区不把初始化缺口表达成官方 0 场；只有 `NO_OFFICIAL_MARKETS` 才显示“今日暂无官方赛事”。

## 28. Dashboard 状态

Dashboard 明确区分 DATA_INITIALIZING、READY、NO_OFFICIAL_MARKETS、SOURCE_ERROR。初始化时数量显示 `--`，并且不读取 Odds Dashboard；当前 READY 页面 HTTP 200。

## 29. Partial Failure

竞彩成功/北单失败或相反时，成功源 Entry 保留并继续安全处理，最终为 `PARTIAL_SOURCE_ERROR`，不做全量回滚。Fixture 失败也保留 OfficialMarketEntry，下一 slot 可安全补跑。

## 30. Disabled 验收

以 `DAILY_OFFICIAL_BOOTSTRAP_ENABLED=false` 重启并跨过真实 tick：lastTickStatus=`BOOTSTRAP_DISABLED_SAFE`、externalApiRequestsSinceStart=0、dailyBootstrapCost=0。随后才显式启用观察。

## 31. 2026-08-11 真实结果

- 官方：竞彩 10、北单 13、唯一赛事 22（其中 1 场市场重叠）
- Fixture：119 + 322，窗口 Match 214，API cost 2
- Matcher：3/23 Entry，2 unique Match，20 mapping required，0 ambiguous
- Integrity：0/0/0
- 页面出口：Today 22、Jingcai 10、Beidan 13，dataState READY，三个接口 HTTP 200
- 前端 `/` 与 `/matches/today`：HTTP 200

## 32. 下一真实业务日自动结果

待观察。`DAILY_OFFICIAL_BOOTSTRAP_ENABLED=true` 已在本机运行配置显式启用。2026-08-11 同日自动低频 slot 已返回 `ALREADY_BOOTSTRAPPED` 且 API cost 0；这不能替代 2026-08-12 新业务日从官方同步到 BUSINESS_DAY_READY 的完整自动验收。

## 33. External Request Cost

- 关闭态：0
- 2026-08-11 首次真实 Bootstrap Fixture：2
- 同日手工幂等：0
- 同日自动低频 refresh：0
- 独立 quota `/status` 复核：1（不计 Bootstrap budget）

## 34. Build

- `backend npm run build`：PASS
- `frontend npm run build`：PASS（27/27 静态页面生成完成）
- `npx prisma validate`：PASS，无 Prisma 模型修改

## 35. TypeScript

- backend `npx tsc --noEmit`：PASS
- frontend `npx tsc --noEmit`：PASS

## 36. 最终结论

当前日真实恢复、幂等、关闭态、自动同日 refresh、UI 四态、下游门禁、预算、锁和构建均已通过。根据验收规则，在下一真实业务日自动完整链路发生前，唯一允许的结论是：

`DAILY_BOOTSTRAP_OBSERVATION_IN_PROGRESS`

## 本阶段修改文件

- `backend/src/modules/daily-bootstrap/daily-bootstrap.config.ts`
- `backend/src/modules/daily-bootstrap/daily-bootstrap.service.ts`
- `backend/src/modules/daily-bootstrap/daily-bootstrap.controller.ts`
- `backend/src/modules/daily-bootstrap/daily-bootstrap.module.ts`
- `backend/src/common/bootstrap/business-day-bootstrap-state.ts`
- `backend/src/common/scheduler/scheduler-flags.ts`
- `backend/src/app.module.ts`
- `backend/.env.example`（默认 OFF）
- `backend/.env`（本机观察运行显式 ON，不进入版本库）
- `backend/src/modules/official-match/official-market-sync.service.ts`
- `backend/src/modules/official-match/official-match.service.ts`
- `backend/src/modules/official-match/official-match.module.ts`
- `backend/src/modules/official-match/providers/official-market.provider.ts`
- `backend/src/modules/official-match/providers/sporttery-jingcai.provider.ts`
- `backend/src/modules/official-match/providers/beijing-danchang.provider.ts`
- `backend/src/modules/data-provider/services/sync-match.service.ts`
- `backend/src/modules/odds-v2/api-football-quota-refresh.service.ts`
- `backend/src/modules/odds-v2/odds-prematch-cron.service.ts`
- `backend/src/modules/team-intelligence/team-intelligence-scheduler.service.ts`
- `backend/src/modules/match/official-match-list.service.ts`
- `frontend/src/services/official-matches.ts`
- `frontend/src/services/matches.ts`
- `frontend/src/components/match/TodayMatches.tsx`
- `frontend/src/components/dashboard/Dashboard.tsx`
- `docs/phase6-daily-official-bootstrap.md`

未修改 Prisma schema、Odds V2 Contract、PREMATCH Planner/Worker、Matcher 规则、Business Day 规则、Standings/Availability Contract、赔率 UI。
