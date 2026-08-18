# Product UI Phase 5A 验收报告

验收时间：2026-08-11（Asia/Shanghai）  
验收业务日：2026-08-10  
结论：Phase 5A 的首页、今日赛事、比赛详情、Odds Center V2 和三类赔率监控已接入本地真实数据；浏览器、数据库逐值、Build 与 TypeScript 验收通过。  
UI/验收新增外部 API 请求：`0`。

## 基线数据

`GET /matches/today?date=2026-08-10`：HTTP 200，返回 18 场 active 唯一赛事。

| 指标 | 数量 |
|---|---:|
| 今日唯一赛事 | 18 |
| 竞彩 active | 3 |
| 北单 active | 18 |
| 竞彩+北单重叠 | 3 |
| matched | 16 |
| unmatched | 2 |
| LIVE | 0 |
| SCHEDULED | 18 |

赔率聚合接口返回 `european=16`、`asian=16`、`totals=16`，页面按 16 个唯一 `matchId` 展示，而不是按 bookmaker 展开成 64 个比赛卡。

## 1–9：首页与今日赛事

1. **首页 V2**：`/` 统一跳转 `/dashboard`；首页主体改为今日概览、即将开赛、今日重点赛事、市场异动榜、我的关注。数据状态降级到右上角折叠区域。
2. **首页真实赛事**：清单只来自 OfficialMarketEntry 驱动的 `/matches/today`；首屏显示 18 场唯一赛事、竞彩 3、北单 18、LIVE 0、未开始 18，避免把竞彩与北单直接相加。
3. **首页市场异动**：使用 `GET /odds-v2/monitor/dashboard` 的 Odds V2 聚合结果，展示真实的升降/持平公司数和 movement score，不包含“必胜、看好、建议投注”等推荐语义。
4. **首页即将开赛**：按 `kickoffTimeBeijing ASC` 取最多 8 场，展示中文联赛/球队、Logo、官方市场标签及本地赔率可用状态。
5. **首页关注**：复用现有 MatchFollow 状态，最多显示 5 场；无数据时显示“暂未关注比赛”，没有 Mock。
6. **今日赛事卡片**：联赛、官方编号、竞彩/北单标签、球队 Logo、中文球队、开赛时间与状态统一由后端 DTO 提供；仅北单比赛显示“官方赔率当前未接入”，不再出现“海外赔率等待真实采集”。
7. **HAD**：真实样本 Match 877 的 `SPORTTERY_HAD` 为 `HOME 2.77 / DRAW 3.25 / AWAY 2.17`，数据库、接口和详情 UI 逐值一致。
8. **HHAD**：同一样本 `SPORTTERY_HHAD`，`lineKey=1`，值为 `HOME 1.51 / DRAW 3.80 / AWAY 4.90`，数据库、接口和详情 UI 逐值一致。
9. **北单空赔率语义**：当前业务日的北单卡不会显示 0、假竞彩赔率或等待海外采集；显示“北单赛事 · 官方赔率当前未接入”。

说明：2026-08-10 的 3 场 active 竞彩在数据库中没有 Sporttery V2 snapshot，因此本轮遵循“无真实数据不展示”。卡片 DTO/组件已支持 HAD/HHAD 紧凑两行；真实 Sporttery 的端到端展示以历史官方 Match 877 验证。没有为了满足截图向 active 赛事复制或制造赔率。

## 10–17：统一展示 DTO 与详情头部

10. **MatchDisplayDTO**：后端新增共享 DTO，包含 `matchId/fixtureId/kickoff/status/statusDisplay`、中英文联赛/球队字段、Logo、官方市场、官方编号和 official display；详情 URL 刷新时自行请求完整 DTO，不依赖 route state。
11. **中文球队**：显示优先使用 OfficialMarketEntry 已确认中文名，再回退现有 canonical/映射字段，最后才允许原始名。Match 2914 不再显示 `FC Botosani / Corvinul Hunedoara`。
12. **球队 Logo**：列表和详情使用同一后端 URL；5 场浏览器样本的主客队 Logo 无障碍标识与卡片名称一致，5/5。
13. **中文联赛**：官方联赛中文名优先；Match 2914 全页面均为“罗甲”，不再回退 `Liga I`。
14. **联赛 Logo**：DTO 已统一提供 `league.logo`/`leagueLogo`；当前官方记录缺 Logo 时使用本地简洁联赛缩写标识，不借用其他联赛 Logo。
15. **详情 Header**：展示中文联赛、市场标签、官方编号、主客队 Logo/中文名、北京日期时间、状态；LIVE 时支持比分和分钟，未开始显示开赛时间。
16. **体彩赔率 Tab**：只读取 `/matches/:matchId/sporttery-odds` 的 Odds V2 SPORTTERY Latest，HAD/HHAD 使用可折叠玩法块。
17. **CRS/TTG/HAFU 动态支持**：映射为比分、总进球、半全场；只有真实 snapshot 存在才生成玩法块。当前无数据时明确说明未提供，不创建假赔率。

## 18–28：赔率详情、监控与聚合

18. **欧赔详情**：一场比赛一张表，每家公司一行，列出主胜/平/客胜、较首次采集变化、采集时间和源更新时间。
19. **亚盘详情**：每家公司一行，展示 `lineKey/lineValue`、HOME/AWAY 赔率和变化；候选参考线只写“参考主盘”，不声称官方主盘。正负盘口直接取 Odds V2，不做方向反转。
20. **大小球详情**：默认每家公司展示参考 line，可展开全部 line；不同 `lineKey` 保持独立 identity，不互相覆盖。
21. **变化箭头**：所有变化同时显示 `↑/↓/→` 和绝对数值，颜色仅作为辅助。
22. **市场变化摘要**：后端根据真实 selection delta 汇总“X 家下调、Y 家上调、Z 家持平”，明确属于数据描述而非 AI 推荐。
23. **欧赔监控新结构**：一个 `matchId` 一个模块，内部展示 Bet365、Pinnacle、SBO、必发等真实存在的公司行。
24. **亚盘监控新结构**：同样按比赛聚合，行内展示盘口、主/客赔率、变化与更新时间。
25. **大小球监控新结构**：同样按比赛聚合，展示参考 line、大/小赔率及变化。
26. **Bookmaker 中文映射**：映射集中在后端聚合服务；Bet365/Pinnacle/SBO 保留品牌名，Betfair 显示“必发”，下方保留英文 `Betfair`。没有机器翻译品牌。
27. **聚合 API**：新增 `GET /odds-v2/monitor/dashboard` 与 `GET /odds-v2/monitor/match/:matchId`。返回 `match + officialMarkets + bookmakers[] + lines[]`，并明确 `externalApiRequests=0`。
28. **N+1**：首页与监控页各使用单个 dashboard 聚合请求；监控页不会对 16 场分别请求赔率。详情页只为当前一场调用一次 match aggregate，这是详情资源而非列表 N+1。

筛选支持日期、联赛、博彩公司、freshness、竞彩/北单身份、搜索；排序支持开赛时间、异动程度、最近更新。`sourceUpdatedAt` 确实早于 freshness 阈值的记录继续显示 `STALE/数据延迟`，没有因 `capturedAt` 较新而伪装为最新。

## 29–35：Team Intelligence

29. **排名**：只在 `Team.ranking` 有值时展示，并标记数据质量为 PARTIAL；否则为“暂无排名数据 · DATA_SOURCE_REQUIRED”。当前只有 6/4,551 支持 ranking，不能生成积分等不存在字段。
30. **近期状态**：使用本地已完赛 Match 按 canonical Team 推导最近 5 场；没有历史时明确显示暂无本地比赛。
31. **H2H**：使用双方 canonical Team ID 双向查询本地已完赛 Match，最多 5 场；不调用外部 H2H。
32. **伤停空状态**：无当前比赛真实记录时显示“伤停数据暂未接入/当前暂无可靠伤停数据”，禁止“暂无伤停”。
33. **阵容空状态**：没有真实 LINEUP 数据时显示“首发及预计阵容数据暂未接入”。
34. **新闻空状态**：没有真实 NEWS 数据时显示“新闻数据暂未接入”，不表达为“没有新闻”。
35. **Team Intelligence Audit**：完整数据结构、Provider 支持、刷新建议和成本审计见 [team-intelligence-data-audit.md](./team-intelligence-data-audit.md)。本轮未增加 schema、Scheduler 或外部调用。

## 36–43：端到端验收

36. **移动端**：390×844 实测通过。首页按概览、即将开赛、重点赛事、市场异动、关注排列；赔率表以单比赛卡 + 横向轻量滚动呈现。
37. **5 场详情一致性**：浏览器逐一从列表 DTO 对照详情 DTO，中文联赛、主队、客队、Logo 均为 5/5。

| Match | 市场覆盖 | 联赛 | 主队 | 客队 | 结果 |
|---:|---|---|---|---|---|
| 2914 | 北单 | 罗甲 | 博托沙尼 | 胡内多阿拉乌鸦 | PASS |
| 2932 | 竞彩+北单 | 瑞典超级联赛 | 天狼星 | 布鲁马波卡纳 | PASS |
| 2933 | 竞彩+北单 | 瑞典超级联赛 | 韦斯特罗斯 | 佐加顿斯 | PASS |
| 2974 | 竞彩+北单 | 葡萄牙超级联赛 | 圣克拉拉 | 葡萄牙国民 | PASS |
| 2940 | 北单 | 丹超 | 锡尔克堡 | 欧登塞 | PASS |

38. **Sporttery 逐值验证**：Match 877 的 HAD/HHAD 从 `OddsSnapshotV2 + OddsSelectionV2 + OddsLatestV2` 到 API/UI 全部一致；Latest 指针指向页面所示 snapshot。
39. **Bookmaker 逐值验证**：bookmaker id/name、marketKey、lineKey、selection、sourceUpdatedAt、Latest pointer 均通过。
40. **变化 5 组逐值验证**：

| 公司 | Market | Line | 首次采集 | Latest | Delta/方向 | 结果 |
|---|---|---|---|---|---|---|
| Bet365 | MATCH_WINNER | NO_LINE | H 2.05 / D 3.20 / A 3.20 | H 2.20 / D 3.10 / A 2.90 | H +0.15 ↑ / D -0.10 ↓ / A -0.30 ↓ | PASS |
| Pinnacle | MATCH_WINNER | NO_LINE | H 2.19 / D 3.39 / A 3.37 | H 2.35 / D 3.34 / A 3.10 | H +0.16 ↑ / D -0.05 ↓ / A -0.27 ↓ | PASS |
| Bet365 | ASIAN_HANDICAP | 1.25 | H 1.11 / A 1.27 | H 1.10 / A 1.27 | H -0.01 ↓ / A 0.00 → | PASS |
| Bet365 | OVER_UNDER | 2.5 | O 1.95 / U 1.85 | O 2.05 / U 1.75 | O +0.10 ↑ / U -0.10 ↓ | PASS |
| Betfair | OVER_UNDER | 1.5 | O 1.33 / U 3.25 | O 1.29 / U 3.30 | O -0.04 ↓ / U +0.05 ↑ | PASS |

41. **首页旧等待状态**：数据库 BOOKMAKER Latest > 0 时，首页不再出现“等待真实赔率采集”或“暂无可聚合的真实赔率趋势”；实测出现真实重点赛事和市场异动。
42. **externalApiRequests**：浏览器记录 638 个本地页面/资源/API 请求，匹配 API-Football 外部 fixtures/teams/standings/injuries/odds 的请求为 `0`；数据逐值脚本也只访问 PostgreSQL 与 localhost。
43. **PREMATCH Cron 未修改**：Planner、Worker、BudgetGuard、Cron、Adapter、Cursor、dueNode 与数据均未修改/清空/手工重跑。最终健康检查为 `enabled=true`、`lastRunStatus=NO_DUE_PLAN`（本轮没有到期计划，属于正常空跑）。开发期间 Windows Nest watcher 因 `taskkill Access denied` 曾导致本地后端进程短暂重启，随后以同一配置恢复；未改变 PREMATCH 配置或业务状态。UI 验收请求与独立 PREMATCH 后台请求分开计数。

## 44–47：工程验收

44. **Build**：`frontend npm run build` PASS；`backend npm run build` PASS。
45. **TypeScript/Prisma**：`frontend npx tsc --noEmit` PASS；`backend npx tsc --noEmit` PASS；`backend npx prisma validate` PASS（仅有 Prisma 7 配置迁移提示，不影响校验）。
46. **Phase 5A 修改文件**：

后端：

- `backend/src/modules/match/dto/match-display.dto.ts`
- `backend/src/modules/match/dto/official-match-list-item.dto.ts`
- `backend/src/modules/match/match.service.ts`
- `backend/src/modules/match/official-match-list.service.ts`
- `backend/src/modules/odds-v2/odds-monitor-query.service.ts`
- `backend/src/modules/odds-v2/odds-monitor.controller.ts`
- `backend/src/modules/odds-v2/odds-v2.module.ts`（仅注册聚合查询/Controller）

前端：

- `frontend/src/app/page.tsx`
- `frontend/src/components/dashboard/Dashboard.tsx`
- `frontend/src/components/match/MatchCard.tsx`
- `frontend/src/components/match/TodayMatches.tsx`
- `frontend/src/components/match/types.ts`
- `frontend/src/components/match-detail/MatchDetailPage.tsx`
- `frontend/src/components/match-detail/MatchHeader.tsx`
- `frontend/src/components/match-detail/OddsCenter.tsx`
- `frontend/src/components/match-detail/TeamIntelligence.tsx`
- `frontend/src/components/match-detail/types.ts`
- `frontend/src/components/odds/OddsMonitorPage.tsx`
- `frontend/src/services/matches.ts`
- `frontend/src/services/official-matches.ts`
- `frontend/src/services/odds-monitor.ts`

验收与文档：

- `scripts/verify-product-ui-phase5a.cjs`
- `scripts/verify-product-ui-phase5a-data.cjs`
- `docs/product-ui-phase5a.md`
- `docs/team-intelligence-data-audit.md`

仓库在本阶段开始前已存在其他未提交改动；本轮没有回滚或覆盖这些改动。

47. **截图**：

- [首页桌面端](./assets/product-ui-phase5a-dashboard-desktop.png)
- [首页移动端 390px](./assets/product-ui-phase5a-dashboard-mobile.png)
- [今日赛事桌面端](./assets/product-ui-phase5a-today-desktop.png)
- [比赛详情桌面端](./assets/product-ui-phase5a-detail-desktop.png)
- [比赛详情移动端 390px](./assets/product-ui-phase5a-detail-mobile.png)
- [欧赔监控桌面端](./assets/product-ui-phase5a-odds-monitor-desktop.png)

## 最终边界确认

- 未开启 LIVE Odds。
- 未开启新的 Team Intelligence 外部 API。
- 未开发 AI 分析或交易实验室。
- 未修改 Odds V2 Contract、Prisma、OfficialMarketEntry、Team Identity、Matcher 或任何被冻结的 PREMATCH 组件。
- 页面只消费 PostgreSQL 与现有 NestJS API，真实数据缺失时保持诚实空状态。
