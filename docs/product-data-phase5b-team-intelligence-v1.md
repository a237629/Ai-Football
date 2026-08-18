# Product Data Phase 5B：Team Intelligence V1 验收报告

验收日期：2026-08-11（Asia/Shanghai）  
Canary 业务日：2026-08-10  
结论：`TEAM_INTELLIGENCE_V1_PASS`

本阶段只建设 Standings、Player Availability 和详情情报本地读取闭环。没有修改或重置 PREMATCH Planner、Worker、Cron、BudgetGuard、Odds V2、OfficialMarketEntry、Matcher、Team Identity；没有启用 Standings/Injury Cron。

## 1. Standings schema

新增赛季化 `LeagueStanding`：`leagueId`、`season`、`teamId`、`providerTeamId`、`rank`、`points`、`played`、`won`、`drawn`、`lost`、`goalsFor`、`goalsAgainst`、`goalDifference`、`form`、`group`、`sourceProvider`、`sourceUpdatedAt`、`capturedAt`、`updatedAt`。

唯一约束为 `(leagueId, season, teamId, group)`；同步使用该键 upsert。当前 24 行对应 24 个唯一键，重复键为 0。`Team.ranking` 保留，只在没有 `LeagueStanding` 时作为 `LEGACY_PARTIAL` fallback。

## 2. Season 规则

没有写死 2026。同步先从当前业务日官方赛事取得 API fixture ID，再通过一次批量 `getMatchesByIds` 读取真实 `fixture.league.season`。本次三组均由 Provider 返回 season 2026：联赛 113、283、94。

如果 fixture 未返回 season，记录 `SEASON_REQUIRED`，不会猜测或写入错误赛季。

## 3. League 去重

2026-08-10：OfficialMarketEntry 共 21 条，其中已匹配记录 19 条，涉及 12 个唯一 `leagueId`。同步先按 canonical Match 的 `leagueId` 去重，再按联赛/赛季最多请求一次 standings；不会按比赛逐场请求。

Canary 显式限制为 3 个联赛：113（瑞典超）、283（罗马尼亚）、94（葡萄牙）。

## 4. Standings sync

人工接口：

```http
POST /admin/team-intelligence/standings/sync
Content-Type: application/json

{
  "businessDate": "2026-08-10",
  "maxLeagues": 3,
  "leagueIds": [113, 283, 94]
}
```

链路：OfficialMarketEntry → canonical Match → unique league → batched fixture season → `/standings` → Adapter → verified API Team ID → `LeagueStanding.upsert`。

结果：三个联赛原始行数分别 16、16、18；安全落库分别 8、8、8，共 24。其余 26 支球队没有唯一 verified API Team ID 映射，统一记录 `TEAM_MAPPING_REQUIRED`，没有按队名强绑。

## 5. Standings request cost

| 项目 | 请求数 |
|---|---:|
| 批量 season 解析 | 1 |
| `/standings` | 3 |
| Standings 合计 | 4 |

目标“每个 league + season 最多 1 次 standings”达成。

## 6. Standings 5 组逐值

以下字段均完成 raw API → Adapter → LeagueStanding → HTTP DTO → UI 的 5/5 一致性核验。

| 球队 | API Team ID | 排名 | 积分 | 场 | 胜/平/负 | 进/失 | 净胜 | form | sourceUpdatedAt | 结果 |
|---|---:|---:|---:|---:|---:|---:|---:|---|---|---|
| 天狼星 | 370 | 1 | 41 | 15 | 13/2/0 | 42/17 | +25 | WWWWD | 2026-08-10T00:00:00.000Z | 5 层一致 |
| 佐加顿斯 | 364 | 3 | 26 | 14 | 8/2/4 | 33/15 | +18 | WWDWW | 2026-08-10T00:00:00.000Z | 5 层一致 |
| AIK索尔纳 | 377 | 5 | 25 | 16 | 7/4/5 | 22/24 | -2 | WLDWW | 2026-08-10T00:00:00.000Z | 5 层一致 |
| 埃尔夫斯堡 | 372 | 6 | 24 | 16 | 6/6/4 | 21/18 | +3 | WWLLL | 2026-08-10T00:00:00.000Z | 5 层一致 |
| 韦斯特罗斯 | 2241 | 9 | 22 | 15 | 6/4/5 | 24/29 | -5 | LWDWW | 2026-08-10T00:00:00.000Z | 5 层一致 |

核验脚本：`scripts/verify-phase5b-team-intelligence.cjs`。

## 7. Ranking UI

比赛 2932（天狼星 vs 布鲁马波卡纳）显示：

- 天狼星：第 1 名、41 分、15 场、13/2/0、42/17、+25。
- 布鲁马波卡纳：第 13 名、17 分、15 场、4/5/6、20/24、-4。
- 展示主客队附近 ±2 名的安全映射上下文，不在详情页加载完整大表。
- 390px 下两张排名卡保持同排紧凑对比。

![比赛情报桌面验收](assets/product-data-phase5b-intelligence-desktop.png)

![比赛情报移动端验收](assets/product-data-phase5b-intelligence-mobile.png)

## 8. Full standings page

新增前端 `/league/[leagueId]/standings?season=`，后端 `GET /league/:leagueId/standings?season=&group=`。页面只读本地 `LeagueStanding`，显示安全映射成功的 8 支球队，明确标注 `externalApiRequests = 0`；访问页面不会调用 Provider。

![完整积分榜桌面验收](assets/product-data-phase5b-standings-desktop.png)

![完整积分榜移动端验收](assets/product-data-phase5b-standings-mobile.png)

## 9. PlayerAvailability schema

新增 `PlayerAvailability`：`fixtureId`、`matchId`、`teamId`、`providerTeamId`、`playerId`、`playerName`、`type`、`reason`、`status`、`sourceProvider`、`sourceUpdatedAt`、`capturedAt`、`updatedAt`。

`type` 只允许 `INJURY | SUSPENSION | UNKNOWN`。唯一约束 `(sourceProvider, fixtureId, playerId)`，当前 23 行对应 23 个唯一键，重复键为 0。

## 10. Injury Provider

审计确认原 `ApiFootballProvider.getNews()` 已使用 `/injuries?date=...&timezone=Asia/Shanghai` 和日期缓存。本阶段没有另写第二套 HTTP client；新增 `getInjuriesByDate()` 复用同一 Provider 请求与缓存，并由现有 ApiFootballAdapter 输出结构化 DTO。

Standings 同样通过现有 Provider 的统一 request 方法调用 `/standings`。

## 11. Injury sync

人工接口：

```http
POST /admin/team-intelligence/availability/sync
Content-Type: application/json

{ "businessDate": "2026-08-10" }
```

只选择业务窗口内实际包含官方比赛的自然日 2026-08-10、2026-08-11，按 date 批量请求，再用 16 个官方 fixture ID 过滤；不会按 fixture 逐场请求。

原始 192 行，属于官方 fixture 的处理行 46，upsert 动作 46，最终唯一记录 23，`TEAM_MAPPING_REQUIRED = 0`。

## 12. Injury request cost

| 项目 | 请求数 |
|---|---:|
| `/injuries?date=2026-08-10` | 1 |
| `/injuries?date=2026-08-11` | 1 |
| Injury 合计 | 2 |

按日期批量策略达成，没有产生 fixture N+1。

## 13. Injury 5 组逐值

API 本次没有显式 injury/suspension 类型，以下 5 行严格得到 `UNKNOWN`。字段完成 raw → 当前 Adapter 语义 → DB → DTO → UI 核验。

| 球队/API Team ID | fixture/player | 球员 | provider status | reason | type | sourceUpdatedAt | 结果 |
|---|---|---|---|---|---|---|---|
| Sirius / 370 | 1494239 / 441216 | N. Jonsson | Missing Fixture | Inactive | UNKNOWN | null | 一致 |
| Sirius / 370 | 1494239 / 453905 | M. Nartey | Missing Fixture | Inactive | UNKNOWN | null | 一致 |
| Sirius / 370 | 1494239 / 409840 | J. Uneken | Missing Fixture | Inactive | UNKNOWN | null | 一致 |
| Sirius / 370 | 1494239 / 288005 | N. Milleskog | Questionable | Shoulder Injury | UNKNOWN | null | 一致 |
| IF Brommapojkarna / 371 | 1494239 / 156536 | M. Hansen | Missing Fixture | Red Card | UNKNOWN | null | 一致 |

页面实际显示以上 5 名球员，并显示来源状态、原因及“更新时间未知”。没有制造样本。

## 14. Suspension 语义

分类只读取 Provider 明确的 `player.type`：包含 `suspension/suspended` 才写 `SUSPENSION`，包含 `injury/injured` 才写 `INJURY`，其余为 `UNKNOWN`。绝不根据 `reason` 猜测。

特别验证：M. Hansen 的 reason 为 `Red Card`，但 provider type 是 `Missing Fixture`，因此仍为 `UNKNOWN`。当前 23 条均为 UNKNOWN，SUSPENSION 为 0，符合“不猜停赛”。

## 15. MatchNews legacy

原 78 条 `MatchNews(INJURY)` 完整保留，未删除、未迁移覆盖。UI 优先结构化 `PlayerAvailability`；仅当新表无记录时才返回 MatchNews，并标记 `legacyFallback=true` 且不可可靠分配主客队。

## 16. Intelligence aggregate API

新增 `GET /matches/:matchId/intelligence`，一次返回：`standings`、`recentForm`、`h2h`、`playerAvailability`、`lineupsAvailability`、`newsAvailability`、`externalApiRequests`。

现有详情 `GET /matches/:id` 内部复用同一 Query Service 并嵌入完全相同的 `teamIntelligence`，因此活动详情页只需一次比赛详情请求，不拆分 standings/injury/form/H2H 四组请求。

## 17. Recent form

近况只查询 PostgreSQL 中开赛前的 FINISHED Match，各队最多 5 场；返回对手、比分、主客、比赛日期和 W/D/L。本轮没有调用外部 form API。

Canary 两队在本地暂无可用历史，UI 如实显示“暂无本地历史比赛”，不生成假近况。

## 18. Recent form statistics

聚合 API 本地计算 `played/won/drawn/lost/goalsFor/goalsAgainst/avgGoalsFor/avgGoalsAgainst`。平均值保留两位小数；无历史时为 0 场并显示空态，不把 0 场结果冒充真实状态。

## 19. H2H

只从本地 FINISHED Match 查询双方最近 5 场，返回比赛明细以及主胜/平/客胜汇总，不调用外部 H2H。Canary 双方无本地交锋时显示明确空态。

## 20. Injury UI

伤停按主客队分栏，每行显示球员、类型、provider status、reason、来源更新时间。当前源无明确类型，所以展示“缺席原因未分类”，不会显示成“伤病”或“停赛”。

## 21. Empty states

- 无结构化 Availability 且无 legacy：显示“当前暂无可靠伤停数据；没有记录不代表没有伤停”。
- 无 standings：显示 `DATA_SOURCE_REQUIRED` 或保留 `Team.ranking` 的 `LEGACY_PARTIAL`。
- 阵容、新闻使用紧凑 `NOT_INTEGRATED` 提示，不占用大块页面。
- 无近况/H2H 时显示本地数据不足，不制造数据。

## 22. Freshness

Standings 显示 Provider `sourceUpdatedAt`；本次为 2026-08-10T00:00:00.000Z。Availability 原始源没有 update，数据库与 DTO 保持 null，UI 显示“更新时间未知”，不标记“实时”。

## 23. N+1

- Standings：12 个当前官方联赛先去重；Canary 每个 league+season 仅 1 次请求。
- Availability：按 2 个自然日批量，不按 16 个 fixture 请求。
- 详情页面：单个聚合 DTO；页面访问外部请求 0。
- 完整积分榜：单个本地 API 请求；外部请求 0。

## 24. Mobile

原生 Edge 在 390×844 验收通过：排名双卡同排；近 5 场容器可横向滚动；伤停按球队纵向排列；H2H 使用紧凑结构；页面没有水平溢出。完整积分榜表格保留横向滚动能力，首屏优先显示排名和球队。

## 25. externalRequestCost

Phase 5B 真实 Canary 精确成本：

| 类型 | 请求数 |
|---|---:|
| season 批量解析 | 1 |
| standings | 3 |
| injuries | 2 |
| **总计** | **6** |

UI 验收对 API-Football 的浏览器请求为 0。开发过程没有重复执行真实 Canary。PREMATCH 自身按原 Cron 独立运行，其请求不计入 Team Intelligence Canary。

## 26. PREMATCH 保护

PREMATCH Cron 保持 `enabled=true`；最终状态检查为 `NO_DUE_PLAN`。Phase 5B 没有清空 Cursor、修改 Odds、Planner、Worker、Cron 或 BudgetGuard。新同步服务独立，Standings/Injury scheduler 均为 `false`。

## 27. Build

| 检查 | 结果 |
|---|---|
| NestJS `npm run build` | PASS |
| Next.js 16 `npm run build` | PASS（27 pages，新动态路由已识别） |
| `npx prisma validate` | PASS |
| migration deploy | PASS |

迁移：`20260810171828_phase5b_team_intelligence_v1`。

## 28. TypeScript

| 检查 | 结果 |
|---|---|
| backend `npx tsc --noEmit` | PASS |
| frontend `npx tsc --noEmit` | PASS |

浏览器验收：桌面 1440×1000、移动 390×844；所有断言 PASS、fatal page errors 0、相关本地 GET 200、外部 standings/injuries 请求 0。

## 29. 修改文件

后端：

- `backend/prisma/schema.prisma`
- `backend/prisma/migrations/20260810171828_phase5b_team_intelligence_v1/migration.sql`
- `backend/src/app.module.ts`
- `backend/src/modules/data-provider/dto/team-intelligence.dto.ts`
- `backend/src/modules/data-provider/providers/football-provider.interface.ts`
- `backend/src/modules/data-provider/providers/football-data.adapter.interface.ts`
- `backend/src/modules/data-provider/providers/api-football.provider.ts`
- `backend/src/modules/data-provider/adapters/api-football.adapter.ts`
- `backend/src/modules/team-intelligence/team-intelligence.module.ts`
- `backend/src/modules/team-intelligence/team-intelligence.controller.ts`
- `backend/src/modules/team-intelligence/team-intelligence-sync.service.ts`
- `backend/src/modules/team-intelligence/team-intelligence-query.service.ts`
- `backend/src/modules/match/match.module.ts`
- `backend/src/modules/match/match.service.ts`

前端：

- `frontend/src/components/match-detail/types.ts`
- `frontend/src/components/match-detail/TeamIntelligence.tsx`
- `frontend/src/services/matches.ts`
- `frontend/src/services/team-intelligence.ts`
- `frontend/src/components/team-intelligence/LeagueStandingsPage.tsx`
- `frontend/src/app/(system)/league/[leagueId]/standings/page.tsx`

验收与文档：

- `scripts/audit-phase5b-readonly.cjs`
- `scripts/normalize-phase5b-availability-types.cjs`
- `scripts/verify-phase5b-team-intelligence.cjs`
- `scripts/verify-phase5b-team-intelligence-ui.cjs`
- `docs/assets/product-data-phase5b-*.png`
- `docs/product-data-phase5b-team-intelligence-v1.md`

## 30. 下一阶段建议

先处理本次 26 个 `TEAM_MAPPING_REQUIRED` 的 verified API Team ID 映射，让完整积分榜从安全子集扩展到完整联赛；随后再做一次受控人工 idempotency/freshness Canary。确认覆盖率和数据稳定性后，才评估 T-24h/T-6h/T-1h 的 Standings/Availability Scheduler 设计。

本阶段不自动开启任何 Team Intelligence Cron，等待下一步确认。
