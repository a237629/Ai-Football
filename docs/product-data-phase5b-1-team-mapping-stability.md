# Product Data Phase 5B.1：Team Mapping Stability 验收报告

验收日期：2026-08-11（Asia/Shanghai）  
业务日：2026-08-10  
最终结论：`TEAM_INTELLIGENCE_V1_STABLE_PASS`

本阶段补全 API Team provider identity，完成三组 Canary 积分榜覆盖、Standings/Availability 幂等性、Freshness、聚合 API 与真实 UI 验收。没有启用 Standings/Availability Scheduler，没有修改 PREMATCH Planner、Worker、Cron、BudgetGuard、Odds V2、OfficialMarketEntry、Matcher 或 Team Identity 既有记录。

## 1. 26 个 mapping 缺口

以下排名是 Phase 5B 首次 Canary 的审计基线。26 支球队均已有唯一 canonical Team，但缺少独立的 API_FOOTBALL team provider identity。

| leagueId | season | providerTeamId | providerTeamName | baseline rank | 无法关联原因 |
|---:|---:|---:|---|---:|---|
| 113 | 2026 | 363 | Hammarby FF | 2 | canonical Team 存在，缺 provider external identity |
| 113 | 2026 | 367 | BK Hacken | 4 | canonical Team 存在，缺 provider external identity |
| 113 | 2026 | 2170 | Gais | 7 | canonical Team 存在，缺 provider external identity |
| 113 | 2026 | 375 | Malmo FF | 8 | canonical Team 存在，缺 provider external identity |
| 113 | 2026 | 366 | IFK Goteborg | 10 | canonical Team 存在，缺 provider external identity |
| 113 | 2026 | 374 | Kalmar FF | 11 | canonical Team 存在，缺 provider external identity |
| 113 | 2026 | 2172 | Degerfors IF | 14 | canonical Team 存在，缺 provider external identity |
| 113 | 2026 | 766 | Halmstad | 16 | canonical Team 存在，缺 provider external identity |
| 283 | 2026 | 2592 | Arges Pitesti | 1 | canonical Team 存在，缺 provider external identity |
| 283 | 2026 | 6231 | Rapid | 2 | canonical Team 存在，缺 provider external identity |
| 283 | 2026 | 632 | Universitatea Craiova | 6 | canonical Team 存在，缺 provider external identity |
| 283 | 2026 | 2599 | Universitatea Cluj | 7 | canonical Team 存在，缺 provider external identity |
| 283 | 2026 | 2598 | Petrolul Ploiesti | 8 | canonical Team 存在，缺 provider external identity |
| 283 | 2026 | 6886 | Oţelul | 10 | canonical Team 存在，缺 provider external identity |
| 283 | 2026 | 2246 | CFR 1907 Cluj | 13 | canonical Team 存在，缺 provider external identity |
| 283 | 2026 | 2589 | Uta Arad | 15 | canonical Team 存在，缺 provider external identity |
| 94 | 2026 | 212 | FC Porto | 1 | canonical Team 存在，缺 provider external identity |
| 94 | 2026 | 762 | GIL Vicente | 2 | canonical Team 存在，缺 provider external identity |
| 94 | 2026 | 217 | SC Braga | 6 | canonical Team 存在，缺 provider external identity |
| 94 | 2026 | 238 | Academico Viseu | 7 | canonical Team 存在，缺 provider external identity |
| 94 | 2026 | 242 | Famalicao | 8 | canonical Team 存在，缺 provider external identity |
| 94 | 2026 | 230 | Estoril | 10 | canonical Team 存在，缺 provider external identity |
| 94 | 2026 | 215 | Moreirense | 11 | canonical Team 存在，缺 provider external identity |
| 94 | 2026 | 211 | Benfica | 12 | canonical Team 存在，缺 provider external identity |
| 94 | 2026 | 226 | Rio Ave | 16 | canonical Team 存在，缺 provider external identity |
| 94 | 2026 | 4724 | Alverca | 18 | canonical Team 存在，缺 provider external identity |

## 2. 缺口分类

| 分类 | 数量 |
|---|---:|
| `TEAM_EXISTS_BUT_PROVIDER_ID_MISSING` | 26 |
| `NO_DATASOURCE` | 0 |
| `NO_CANONICAL_TEAM` | 0 |
| `AMBIGUOUS_MAPPING` | 0 |
| `OTHER` | 0 |

审计决策为 `SAFE_PROVIDER_TEAM_MAPPING=26`，`MANUAL_REVIEW_REQUIRED=0`，外部请求为 0。

## 3. DataSource 审计

原 `DataSource` schema 是 Match-only：`matchId + providerName + externalId`，不能安全承担 Team identity。为保持 Match DataSource 语义和唯一键不变，新增独立 `TeamDataSource`：

- `teamId`
- `providerName`
- `externalId`
- `verified`
- `evidenceType/evidence`
- `sourceLeagueId`
- `createdAt/updatedAt`
- 唯一键 `(providerName, externalId)`、`(teamId, providerName)`

现有 standings/availability 映射优先读取 verified `TeamDataSource`，再兼容历史 verified `TeamAlias.apiTeamId`。

## 4. TeamAlias 审计

本阶段 `TeamAlias` 创建数为 0，也没有修改既有别名。名称 identity 与 provider external identity 保持分离：TeamAlias 继续负责名称，TeamDataSource 负责 API Team ID。

## 5. 安全绑定规则

自动绑定必须同时满足：

1. Provider Team ID 与持久化 API 队徽 URL `/football/teams/{id}.png` 精确一致；
2. canonical Team 存在同 `leagueId` 的 API-Football Match；
3. provider ID 和 canonical Team 都只有一个强证据候选；
4. canonical Team 没有不同的 API_FOOTBALL externalId；
5. 不使用 Levenshtein、includes、拼音或模糊队名绑定。

名称精确一致只作为审计上下文，不能单独触发写入。

## 6. 新增 provider mapping

第一次安全应用：`created=26`、`alreadyBound=0`、`conflicts=0`。第二次执行：`created=0`、`alreadyBound=26`，证明 mapping 写入幂等。全部记录 `verified=true`、`evidenceType=SAFE_PROVIDER_TEAM_MAPPING`。

## 7. Provider 冲突

实际 `PROVIDER_ID_CONFLICT=0`。数据库按 provider externalId 和 team/provider 双唯一键复核，重复或交叉冲突均为 0；没有覆盖任何已有 provider identity。

## 8. Manual review

`MANUAL_REVIEW_REQUIRED=0`，`AMBIGUOUS_MAPPING=0`。本批 26 支球队全部具有唯一强证据，因此没有遗留人工审核项。

## 9. 联赛 113 覆盖

| providerRows | mappedRows | unmappedRows | coverageRate | status |
|---:|---:|---:|---:|---|
| 16 | 16 | 0 | 100% | FULL |

排名 1→16 顺序、积分、场次、胜平负、进失球、净胜球、form 全字段 DB→HTTP DTO 一致。

## 10. 联赛 283 覆盖

| providerRows | mappedRows | unmappedRows | coverageRate | status |
|---:|---:|---:|---:|---|
| 16 | 16 | 0 | 100% | FULL |

## 11. 联赛 94 覆盖

| providerRows | mappedRows | unmappedRows | coverageRate | status |
|---:|---:|---:|---:|---|
| 18 | 18 | 0 | 100% | FULL |

## 12. Standings 总覆盖率

Phase 5B：24/50（48%）。  
Phase 5B.1：50/50（100%）。  
新增安全映射 26，mappingRequired 从 26 降为 0，数据库 duplicateKeys=0。

## 13. 完整积分榜状态

`GET /league/:leagueId/standings` 返回 `coverage`：providerRows、mappedRows、unmappedRows、coverageRate、FULL/PARTIAL。UI 显示“已映射 X / Provider Y”；若未来不是 100%，明确显示“部分球队尚待身份映射”。本次三个页面均显示“身份映射完整”。

![完整积分榜桌面端](assets/product-data-phase5b1-standings-complete-desktop.png)

![完整积分榜移动端](assets/product-data-phase5b1-standings-complete-mobile.png)

## 14. Standings idempotency

映射后的真实 Canary：

- beforeRows=24
- afterRows=50
- created=26（新映射球队首次落库）
- updated=24
- duplicateKeys=0

随后使用本次保存的 50 条 normalized rows 做零外部请求本地重放：

- 50→50
- created=0
- updated=50
- duplicateKeys=0
- externalApiRequests=0

同 `(leagueId, season, teamId, group)` 的排名变化更新原行，不创建第二行。本次 Provider 数据变化也真实更新了若干 rank/points/played，例如 Gais baseline rank 7 更新为 rank 8。

## 15. Standings freshness

三种时间语义已区分：

- `sourceUpdatedAt`：Provider 更新时间，本次为 `2026-08-10T00:00:00.000Z`。
- `capturedAt`：当前成功采集/本地重放时间；本 Contract 采用 latest capture 语义。
- `updatedAt`：数据库行最后写入时间。

Freshness：sourceUpdatedAt 缺失为 UNKNOWN；存在且年龄不超过 36 小时为 CURRENT；超过为 STALE。当前三个联赛为 CURRENT。UI 显示“数据状态 CURRENT”，不会把 capturedAt 当 Provider 时间，也没有使用“实时排名”。

## 16. Availability 46→23 解释

首次 Canary：sourceRows=192、官方 fixture 处理 46、upsert 动作 46、唯一记录 23。补充埋点后的重复 Canary：sourceRows=186、处理 40、来源唯一键 20、重复来源行 20。

Provider 响应内同一个 `(fixtureId, playerId)` 会重复出现；当前样本证明重复发生在同一自然日响应内部，而不是数据库吞掉记录。唯一键将重复 payload 合并为同一 PlayerAvailability。另有 3 条此前已确认记录本次 feed 未返回，但系统不删除，所以 DB 仍为 23。

## 17. Availability idempotency

重复同步结果：

- requestedDates=[2026-08-10, 2026-08-11]
- beforeRows=23
- afterRows=23
- created=0
- updated=40（包含 Provider payload 内重复 upsert）
- database duplicateKeys=0

唯一键继续为 `(sourceProvider, fixtureId, playerId)`。

## 18. Availability change

相同 player 的 team、name、type、reason、status、sourceUpdatedAt 变化会 update 原记录；`capturedAt` 更新为当前采集时间，`updatedAt` 由数据库维护。未在当前 feed 出现的既有记录不删除，避免把“本次未返回”误判为恢复或数据失效。

## 19. UNKNOWN 类型

当前 23 条仍全部为 UNKNOWN。分类只读取 Provider 明确 `player.type`：suspension/suspended → SUSPENSION，injury/injured → INJURY，其他 → UNKNOWN。M. Hansen 即使 reason=`Red Card` 仍不猜测停赛。

## 20. MatchNews legacy

78 条 MatchNews(INJURY) 完整保留。UI 优先 PlayerAvailability；新表无数据时才允许 `legacyFallback=true`。

## 21. Intelligence API

对联赛 94/113/283 的代表比赛 2962、2932、2974 验证：

- `GET /matches/:matchId/intelligence`
- `GET /matches/:id` 中的 `teamIntelligence`

三组 JSON 3/3 一致，externalApiRequests=0。页面读取 PostgreSQL，不触发 `/standings` 或 `/injuries`。

## 22. 详情排名改善

详情页无需按比赛写特殊逻辑。排名上下文直接从同赛季 LeagueStanding 计算主客队附近 ±2 名。覆盖扩展后，比赛 2932 自动出现 Hammarby FF、IFK Goteborg 等新增上下文球队。

![详情排名改善](assets/product-data-phase5b1-detail-ranking-desktop.png)

## 23. 5 组 mapping 核对

完成 provider Team ID → TeamDataSource → canonical Team → LeagueStanding → HTTP DTO → UI 的 5/5 验证：

| Provider ID | canonical Team | rank | points | played | W/D/L | GF/GA | GD | form | 结果 |
|---:|---|---:|---:|---:|---|---|---:|---|---|
| 363 | Hammarby FF | 2 | 30 | 16 | 9/3/4 | 36/15 | +21 | WDWWW | PASS |
| 367 | BK Hacken | 4 | 25 | 16 | 6/7/3 | 28/26 | +2 | LDDWL | PASS |
| 2170 | Gais | 8 | 23 | 16 | 6/5/5 | 21/15 | +6 | WDLWD | PASS |
| 375 | Malmo FF | 9 | 23 | 16 | 7/2/7 | 31/27 | +4 | LWLDW | PASS |
| 366 | IFK Goteborg | 10 | 19 | 16 | 5/4/7 | 22/35 | -13 | WWLWL | PASS |

真实 Edge 验证三个积分榜分别渲染 16、16、18 行，相关本地接口均 HTTP 200，浏览器外部 API 请求 0，fatal errors 0。

## 24. External request cost

| 项目 | 请求数 |
|---|---:|
| mappingRequests | 0 |
| standingsRequests | 3 |
| injuryRequests | 2 |
| otherRequests（批量 season 解析） | 1 |
| **totalRequests** | **6** |

本地 standings replay、API/DB/UI 验收均为 0 外部请求。没有调用 `/teams`、team search 或额外 fixtures search。

## 25. Future scheduler budget

当前完整业务日约 12 个 unique league+season、2 个自然日。以下只做预算设计，未启用：

| 模型 | Standings | Availability | 估算/业务日 | 说明 |
|---|---:|---:|---:|---|
| LOW | 12×每日 1 次 | 2 dates×1 node=2 | 14 | 单次日榜 + 单次日期批量伤停 |
| NORMAL | 12×每日 1 次 | 2 dates×3 nodes=6 | 18 | T-24h/T-6h/T-1h |
| HIGH | 12 日榜 + 最多 12 赛后补同步 | 2×3=6 | 30 | 赛后按 league+season 去重补刷 |

三档均远低于现有 Pro 日预算，但必须继续经过统一 BudgetGuard/配额观测设计后才能启用；Availability 必须按 date 批量，禁止 fixture N+1。

## 26. PREMATCH 保护

Standings Cron=OFF，Availability Cron=OFF。PREMATCH Cron 保持 `enabled=true`，最终状态 `NO_DUE_PLAN`。未修改 Cursor、Odds、Planner、Worker、Cron 或 BudgetGuard。

## 27. Build

| 检查 | 结果 |
|---|---|
| NestJS build | PASS |
| Next.js 16 build | PASS（27 routes） |
| Prisma validate | PASS |
| migration deploy | PASS |

新增迁移：`20260811095400_phase5b1_team_provider_identity`。

## 28. TypeScript

backend `npx tsc --noEmit`：PASS。  
frontend `npx tsc --noEmit`：PASS。

主要修改文件：

- `backend/prisma/schema.prisma`
- `backend/prisma/migrations/20260811095400_phase5b1_team_provider_identity/migration.sql`
- `backend/src/modules/team-intelligence/team-provider-mapping.service.ts`
- `backend/src/modules/team-intelligence/team-intelligence-sync.service.ts`
- `backend/src/modules/team-intelligence/team-intelligence-query.service.ts`
- `backend/src/modules/team-intelligence/team-intelligence.controller.ts`
- `backend/src/modules/team-intelligence/team-intelligence.module.ts`
- `frontend/src/components/match-detail/types.ts`
- `frontend/src/components/match-detail/TeamIntelligence.tsx`
- `frontend/src/services/team-intelligence.ts`
- `frontend/src/components/team-intelligence/LeagueStandingsPage.tsx`
- `scripts/audit-phase5b1-team-mappings.cjs`
- `scripts/verify-phase5b1-team-mapping-stability.cjs`
- `scripts/verify-phase5b1-team-mapping-ui.cjs`

## 29. 最终结论

26/26 mapping 安全完成；三联赛覆盖从 24/50 提升至 50/50；provider conflict=0；manual review=0；Standings 和 Availability 重复同步均不膨胀；Freshness 三时间语义与 CURRENT/STALE/UNKNOWN 正确；本阶段新增 API 成本 6；PREMATCH 未受影响。

最终状态：`TEAM_INTELLIGENCE_V1_STABLE_PASS`。

本阶段到此停止，不开启任何 Team Intelligence Scheduler，等待下一步确认。
