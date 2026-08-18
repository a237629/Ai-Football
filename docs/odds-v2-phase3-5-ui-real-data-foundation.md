# Odds V2 Phase 3.5 UI 真实数据底座验收报告

验收日期：2026-08-09  
阶段范围：只建设 Odds V2 前端真实数据出口、空状态与本地验证；未启动采集 Worker，未请求任何外部赔率或赛事接口。

## 1. 新赔率 UI

比赛详情页已经收口到统一的 `OddsCenter`。页面提供“体彩彩票、欧赔、亚盘、大小球、滚球”五个入口，并明确区分加载中、有数据、无数据、过期、来源更新时间未知和请求失败状态。初次打开详情页只加载比赛详情、Sporttery Latest 和 Bookmaker Latest，不预取历史。

## 2. Sporttery 真实数据展示

体彩彩票区域只消费本地 `OddsSnapshotV2` / `OddsLatestV2` 经后端 DTO 返回的数据。展示官方编号、玩法、让球值、选项赔率、采集时间及来源新鲜度。页面不再从旧 Match 字段或静态常量拼装赔率。

## 3. HAD 展示

HAD 按 HOME、DRAW、AWAY 展示真实胜、平、负赔率。赔率统一保留 2 至 3 位小数，不用 `0`、`undefined` 或占位数字补齐不存在的值。

## 4. HHAD 展示

HHAD 在 HAD 三项赔率之外保留真实让球值及正负号，例如 `+1`、`-1`。不同 line identity 不会混为一条记录。

## 5. 欧赔空状态

当前 Bookmaker V2 数据为 0，因此欧赔页显示：

> 暂无海外赔率数据  
> 等待真实赔率采集

页面没有博彩公司行、模拟赔率或默认公司。

## 6. 亚盘空状态

当前没有真实 Bookmaker 亚洲让球数据，亚盘页展示同一真实空状态，不从旧赔率字段回退，也不生成虚假主盘。

## 7. 大小球空状态

当前没有真实 Bookmaker 大小球数据，大小球页展示真实空状态，不生成盘口线或 Over/Under 赔率。

## 8. 历史数据空状态

历史数据仅在用户点击具体盘口后按完整 identity 请求。返回记录少于 2 条时显示“首次采集 · 历史数据不足”，不会用单点伪造趋势线；0 条时保持无历史数据状态。

## 9. Freshness 展示

每条赔率独立展示 freshness。后端明确提供来源更新时间时，根据 `freshnessStatus` 展示当前或过期；来源没有更新时间时显示“更新时间未知”，不会声称实时。

## 10. 首次采集文案

只有一个有效历史采样点时，使用“首次采集 · 历史数据不足”。该文案准确表达数据事实，不推断上涨、下跌或稳定趋势。

## 11. 主盘与候选盘口文案

只有 provider 明确给出 `main=true` 时才标记“主盘”。没有主盘标记时，展示“候选盘口 · 参考主盘”，避免 UI 将推测结果描述为数据源事实。

## 12. 动态博彩公司

博彩公司完全由 Bookmaker V2 返回值动态生成。前端仅设置显示优先级，不补齐缺失公司，不维护静态公司数组；当前数据为 0，因此公司行数量也为 0。

## 13. 移动端适配

赔率采用响应式卡片布局，窄屏下自动纵向排列，没有依赖宽表格。球队信息、赔率选项、盘口、时间与状态保持分层，空状态在移动端仍居中且可读。

## 14. Dashboard Mock 清理

Dashboard 中原有静态比赛、赔率、策略、模型与复盘内容已移除。市场概览改用本地比赛接口 stats；赔率趋势区在没有真实序列时展示空状态，不再渲染静态折线和 AI 数字。

## 15. MatchDetail Mock 清理

旧 `components/matches/MatchDetail.tsx` 中硬编码的 Manchester City 比赛、赔率、图表与 AI 内容已删除，两个详情路由现在都进入同一真实 `MatchDetailPage`。详情头只展示后端存在的比赛、官方市场、比分、开赛时间和状态信息。

## 16. OddsTrend Mock 清理

`OddsTrendAnalysis` 中固定赔率序列、固定 AI 分值和虚构走势已经移除。当前无真实趋势数据时只显示清晰空状态。

## 17. 接口使用情况

当前 UI 使用以下本地接口：

- 比赛详情：`GET /matches/:matchId`
- Sporttery 最新赔率：`GET /matches/:matchId/sporttery-odds`
- Sporttery 历史：`GET /matches/:matchId/sporttery-odds/history`
- Bookmaker 最新赔率：`GET /matches/:matchId/odds?sourceType=BOOKMAKER&phase=PRE_MATCH`
- Bookmaker 历史：`GET /matches/:matchId/odds/history`，并提交 provider、bookmaker、marketKey、selectionKey、lineKey、from、to、sourceType、phase 和分页参数

本阶段没有调用 API-Football、Sportmonks 或其他外部接口。

## 18. N+1 检查

赛事列表卡片不逐场请求赔率，只显示“进入详情查看”或“等待真实采集”的轻量提示。赔率请求只在进入单场详情后发生；历史请求只在用户选择具体真实盘口后发生，因此列表页没有赔率 N+1。

## 19. Legacy 隔离

活动详情页已停止调用 legacy `/odds-history`，也不消费旧 Match DTO 中的赔率和 AI 字段。兼容函数仅为尚未迁移的非活动组件保留，未进入本阶段 UI 数据链路。

## 20. Mock 隔离

本阶段涉及的 Dashboard、MatchDetail、OddsTrendAnalysis 和比赛卡片均已清除会被用户误认为真实赔率/AI 结论的静态内容。占位展示只使用明确的 `--`、空状态或“等待真实采集”，不伪装成 bookmaker 数据。

## 21. 五场 Sporttery DB → DTO 对照

验证脚本直接使用 Prisma 和 `SportteryOddsQueryService`，未加载 Nest AppModule 或 Scheduler。5 场全部通过逐字段对照：

| matchId | 官方编号 | HAD（胜/平/负） | HHAD 让球 | HHAD（胜/平/负） | 结果 |
| ---: | --- | --- | ---: | --- | --- |
| 746 | 周六006 | 5.15 / 4.75 / 1.38 | +1 | 2.58 / 4.05 / 2.02 | PASS |
| 848 | 周六008 | 2.63 / 3.40 / 2.20 | +1 | 1.52 / 4.08 / 4.42 | PASS |
| 877 | 周六007 | 2.77 / 3.25 / 2.17 | +1 | 1.51 / 3.80 / 4.90 | PASS |
| 936 | 周六011 | 1.27 / 5.30 / 6.50 | -1 | 1.81 / 4.16 / 2.97 | PASS |
| 1030 | 周六010 | 2.70 / 3.05 / 2.32 | +1 | 1.47 / 3.90 / 5.20 | PASS |

对照内容包括 snapshotId、officialCode、marketKey、lineKey、selectionKey、odds 和 handicap。结果：`comparedMatches=5`，`passed=5`。

## 22. 当前 Bookmaker 数据量

本地数据库验证结果：

- API_FOOTBALL `BookmakerV2`：0
- BOOKMAKER `OddsSnapshotV2`：0
- BOOKMAKER `OddsSelectionV2`：0
- BOOKMAKER `OddsLatestV2`：0

因此当前页面显示真实空状态符合数据库事实。

## 23. 外部 API 请求

本阶段验证记录：`externalApiRequests=0`，`schedulerLoaded=false`。没有请求 `/odds`、`/odds/live`、`/fixtures` 或 Sportmonks；没有启动 PREMATCH/LIVE cron，没有执行 quota canary。

## 24. Next.js Build

`frontend/npm run build`：PASS。Next.js 生产构建完成，共生成 27 个路由。

## 25. NestJS Build

`backend/npm run build`：PASS。

## 26. TypeScript

- frontend：`npx tsc --noEmit` PASS
- backend：`npx tsc --noEmit` PASS
- Phase 3.5 修改文件定向 ESLint：PASS

补充：仓库全量 lint 仍会命中 `SidebarItem.tsx`、`SavedMatches.tsx`、`TodayMatches.tsx` 中本阶段之前已存在的问题；这些文件未在本轮修改，且不影响上述 build 与 TypeScript 验收。

## 27. 修改文件

本阶段新增或修改：

- `frontend/src/services/odds-v2.ts`
- `frontend/src/services/matches.ts`
- `frontend/src/components/match-detail/OddsCenter.tsx`
- `frontend/src/components/match-detail/Panel.tsx`
- `frontend/src/components/match-detail/MatchDetailPage.tsx`
- `frontend/src/components/match-detail/DetailTabs.tsx`
- `frontend/src/components/match-detail/MatchHeader.tsx`
- `frontend/src/components/match-detail/types.ts`
- `frontend/src/components/matches/MatchDetail.tsx`
- `frontend/src/components/match/MatchCard.tsx`
- `frontend/src/components/dashboard/Dashboard.tsx`
- `frontend/src/components/dashboard/MarketOverview.tsx`
- `frontend/src/components/dashboard/OddsTrendAnalysis.tsx`
- `backend/scripts/verify-odds-v2-phase3-5-ui.ts`
- `screenshots/odds-v2-phase3-5-real-sporttery.png`
- `screenshots/odds-v2-phase3-5-bookmaker-empty.png`
- `docs/odds-v2-phase3-5-ui-real-data-foundation.md`

冻结的 Worker、Planner、BudgetGuard、API-Football adapter、Prisma Odds V2 contract、Matcher 和赛事生命周期逻辑均未因 Phase 3.5 改动。

## 28. 截图说明

### Sporttery 真实数据

![Sporttery 真实赔率](../screenshots/odds-v2-phase3-5-real-sporttery.png)

截图使用本地 Prisma 数据与 query service 提供的隔离验证接口，页面展示 matchId 746、官方编号周六006，以及与数据库一致的 HAD/HHAD 数据。验证服务未加载 Scheduler。

### Bookmaker 真实空状态

![Bookmaker 空状态](../screenshots/odds-v2-phase3-5-bookmaker-empty.png)

点击欧赔后显示“暂无海外赔率数据 / 等待真实赔率采集”，没有静态公司、伪造赔率、`undefined` 或 `NaN`。

## 29. Quota 恢复后待执行项

以下项目刻意留待 API-Football daily quota 恢复后执行：

- 按既定 Phase 3 worker 语义运行受预算保护的真实 PREMATCH canary
- 验证 provider bookmaker/market 映射与动态公司展示
- 验证欧赔、亚盘、大小球的真实 latest 和 exact-identity history
- 验证多盘口下 provider 主盘标记；没有标记时继续保留候选盘口文案
- 验证 freshness 阈值、重复采样、幂等写入和预算日志

上述待办不构成本阶段失败，因为 Phase 3.5 的验收目标就是在 Bookmaker 数据为 0、外部请求为 0 时完成可靠 UI 底座。

## 30. 下一阶段建议

下一阶段应在 quota 恢复后进入“最小真实 Bookmaker canary + UI 数据链路验收”：先严格限制比赛数、请求预算和 provider 范围，确认写入契约与幂等性，再使用本阶段 UI 检查真实欧赔/亚盘/大小球及历史走势。不要在 canary 之前扩展轮询频率、LIVE 抓取或 AI 分析。

## 验收结论

Odds V2 Phase 3.5 已完成：Sporttery 真实数据能够从 DB 经 DTO 到达页面，5 场对照 5/5 通过；Bookmaker 数据为 0 时呈现真实空状态；列表无赔率 N+1；静态赔率与 AI 伪数据已从活动页面清除；外部 API 请求为 0；前后端 build 与 TypeScript 均通过。
