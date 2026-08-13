# Team Intelligence 本地数据审计

审计时间：2026-08-11（Asia/Shanghai）  
范围：只读 PostgreSQL、Prisma schema、现有 Provider 与同步代码。  
外部 API 请求：`0`。

## 结论

当前可以可靠展示的球队情报只有两类：从本地已完赛 `Match` 推导的近期比赛/历史交锋，以及已写入 `MatchNews(INJURY)` 的伤停记录。其余能力要么只有极少量 `Team.ranking`，要么只有空枚举而没有数据与采集链路，不能向用户表达为“没有事件”。

本地数据实测：

- `Team`：4,551 条，其中 `ranking IS NOT NULL` 仅 6 条。
- `Match(status=FINISHED)`：1,665 条，可用于 canonical Team 的近期比赛和 H2H 推导。
- `MatchNews`：78 条，全部为 `INJURY`；`LINEUP=0`，`NEWS=0`。
- 无独立 standings、team statistics、suspension、lineup、expected lineup、team news 表。

## 分项审计

| 能力 | 当前数据库 | 现有 Provider/代码支持 | 当前 UI 语义 | 后续建议存储 | 建议刷新 | 预计 API 成本 |
|---|---|---|---|---|---|---|
| 积分排名 | `Team.ranking` 仅 6/4,551，缺积分、场次、胜平负、进失球与赛季维度 | 未发现 standings 同步实现 | 有 ranking 才显示并标记 `PARTIAL`；否则 `暂无排名数据 · DATA_SOURCE_REQUIRED` | `LeagueStanding(leagueId, season, teamId, rank, points, played, won, drawn, lost, goalsFor, goalsAgainst, sourceUpdatedAt)` | 每日 1 次，比赛日赛后补 1 次 | 典型为每联赛/赛季 1 请求；实际以供应商计费为准 |
| Team statistics | 无 | 未发现 `/teams/statistics` 采集实现 | 不展示推断统计 | `TeamSeasonStatistics`，按球队+联赛+赛季唯一 | 每日或赛后 | 通常每球队/联赛/赛季 1 请求 |
| 近期状态 | 有 1,665 场已完赛 `Match` | 已有 fixtures/Match 同步；详情服务本地查询 | 按 canonical Team 取最近 5 场；无记录明确显示“暂无本地历史比赛” | 不需新表；量大后可加只读物化视图/缓存 | 随 Match 状态同步 | `0`，完全本地推导 |
| 历史交锋 | 可从 canonical `homeTeamId/awayTeamId` 双向查询 | 无专门 H2H 调用，当前不需要 | 最近 5 场本地 H2H；无记录显示“本地数据库暂无双方历史交锋记录” | 不需新表；可选 H2H 聚合缓存 | 随已完赛 Match 更新 | `0`，完全本地推导 |
| 伤停 | `MatchNews(INJURY)` 78 条 | `ApiFootballProvider.getNews()` 已支持按日期读取 `/injuries`，Adapter 可归一化为 `INJURY` | 有真实记录才展示；无记录显示“伤停数据暂未接入/暂无可靠数据”，不写“暂无伤停” | 建议升级为 `PlayerAvailability(fixtureId, teamId, playerId, type, reason, status, sourceUpdatedAt)` | T-24h、T-6h、T-1h；可按日期合并请求 | 当前实现按日期缓存，通常每日期 1 请求；覆盖率需另行验证 |
| 停赛 | 无独立字段/模型 | 未发现可靠分类与同步 | 始终 `available=false`，明确未接入 | 复用 `PlayerAvailability`，`type=SUSPENSION` | 同伤停 | 取决于数据源是否提供，不能从 injury reason 猜测 |
| 首发阵容 | `MatchNews` 枚举允许 `LINEUP`，实测 0 条 | 未发现 `/fixtures/lineups` 采集实现 | “首发及预计阵容数据暂未接入” | `FixtureLineup` + `FixtureLineupPlayer`，保存 confirmed/formation/position | T-60、T-15 分钟 | 通常每 fixture 每次 1 请求；需严格预算 |
| 预计阵容 | 无 | 未发现可靠 Provider 支持 | 不推断、不 Mock | 与阵容表共用，增加 `isConfirmed`/`predictionSource` | T-24h/T-6h，前提是来源可靠 | Provider-specific；没有可靠来源时保持关闭 |
| 球队新闻 | `MatchNews(NEWS)` 枚举存在，实测 0 条 | API-Football 现有代码只把 injuries 归一化为 news；没有新闻采集链路 | “新闻数据暂未接入” | `TeamNews(teamId, fixtureId?, title, body, publishedAt, source, sourceUrl, language)` | 30–60 分钟或 Webhook | 需要独立且有授权的新闻源，成本未知 |

## 当前实现边界

详情接口只执行本地数据库查询：

- `recentForm`：按球队 ID 查询已完赛 `Match`，最多 5 场。
- `h2h`：双方 canonical Team ID 双向查询已完赛 `Match`，最多 5 场。
- `standings`：只透传 `Team.ranking`，并明确 `dataQuality=PARTIAL`。
- `injuries/lineups/news`：只读取已有 `MatchNews`。
- `suspensions/expectedLineups`：固定不可用，绝不制造数据。

## 推荐实施顺序（本轮不执行）

1. 先建立赛季化 standings 结构与低频联赛级同步；这是信息密度最高、单位请求成本最低的一项。
2. 将伤停从弱结构 `MatchNews` 升级为球员可用性结构，再评估当前 `/injuries` 覆盖率。
3. 仅对临近开赛的官方赛事按预算拉取 confirmed lineups。
4. 预计阵容与新闻必须在有明确授权、覆盖率和预算后单独立项。

以上建议均未在 Phase 5A 启用；没有新增 Scheduler、外部请求、Prisma 模型或模拟数据。
