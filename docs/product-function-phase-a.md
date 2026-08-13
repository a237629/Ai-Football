# Product Function Phase A 验收报告

验收时间：2026-08-10  
阶段范围：实时比赛、Odds V2 赔率中心、收藏/关注、用户中心。除下文明确记录的启动事故外，功能数据链路均只读取本地 PostgreSQL 与 NestJS。

## 1. 实时比赛页面

新增 `GET /matches/live?date=YYYY-MM-DD` 和真实实时比赛页面。接口基于 `OfficialMarketEntry` 业务日快照，只返回已关联 Match 且 `Match.status=LIVE` 的官方赛事；`HT` 通过 `statusDetail` 与 `statusDisplay` 展示。页面每 60 秒重新读取 NestJS，不主动同步外部数据。

当前业务日没有 LIVE 比赛，页面正常展示“当前暂无进行中的比赛”，没有 Network Error、静态比赛或“0 场假状态”。

## 2. LIVE 数据来源

数据来源仅为本地 PostgreSQL：

- `OfficialMarketEntry`：确定竞彩/北单身份与官方编号
- `Match`：比分、分钟、LIVE/HT 状态
- `Team` 与 Match 中文缓存字段：中文名称和 Logo
- `dataFreshness`、`lastLiveSyncAt`：数据新鲜度

页面请求不会调用 `/fixtures` 或实时同步服务。

## 3. 欧赔监控

新增 `GET /odds-v2/monitor/european`，固定查询：

- `sourceType=BOOKMAKER`
- `phase=PRE_MATCH`
- `marketKey=MATCH_WINNER`

未来有真实数据时展示比赛、联赛、开赛时间、动态博彩公司、主胜/平/客胜、首次采集、最新赔率、变化、`sourceUpdatedAt` 和 freshness。当前 Bookmaker V2 为 0，页面展示“暂无海外欧赔数据 / 等待真实赔率采集”。

## 4. 亚盘监控

新增 `GET /odds-v2/monitor/asian`，固定查询 `marketKey=ASIAN_HANDICAP`。盘口 line 保持独立 identity；provider 明确 `main=true` 才显示“主盘”，否则显示“参考主盘”，不称为官方主盘。

当前真实数据为 0，页面展示“暂无海外亚盘数据 / 等待真实赔率采集”。

## 5. 大小球分析

新增 `GET /odds-v2/monitor/totals`，固定查询 `marketKey=OVER_UNDER`。每个 `lineKey` 独立返回，展示 Over/Under、变化与 freshness，不允许不同 line 相互覆盖。

当前真实数据为 0，页面展示“暂无海外大小球数据 / 等待真实赔率采集”。

## 6. Odds V2 聚合接口

三个接口统一支持：

- `businessDate`
- `league`
- `matchId`
- `bookmaker`
- `freshness`
- `search`
- `page`
- `pageSize`

单次聚合查询读取 `OddsLatestV2`，并 include Snapshot、Selection、Bookmaker、Match、Team 与官方市场关系。当前页需要历史比较时，再用一次批量 distinct 查询获取所有 identity 的首次 Snapshot，不会逐比赛请求。

接口响应包含 `status`、`externalApiRequests`、业务日、分页、动态筛选项、freshness 统计和数据列表。

## 7. 公共空状态

赔率监控统一支持 LOADING、READY、NO_ODDS_DATA、STALE/UNKNOWN 展示及 ERROR。`NO_ODDS_DATA` 被视为正常业务状态，不显示错误或伪造赔率。

本地接口验收：

| 接口 | HTTP | status | total | externalApiRequests |
| --- | ---: | --- | ---: | ---: |
| `/odds-v2/monitor/european` | 200 | NO_ODDS_DATA | 0 | 0 |
| `/odds-v2/monitor/asian` | 200 | NO_ODDS_DATA | 0 | 0 |
| `/odds-v2/monitor/totals` | 200 | NO_ODDS_DATA | 0 | 0 |

## 8. Freshness

赔率 UI 将内部枚举转换为中文：

- CURRENT → 数据最新
- STALE → 数据延迟
- UNKNOWN → 更新时间未知

比赛卡片额外支持 CACHE → 缓存数据。代码内部 enum 保持不变。没有 `sourceUpdatedAt` 时不会声称实时。

## 9. 收藏

复用现有 `FavoriteMatch`，不新增重复模型。今日赛事、实时赛事、历史赛事和比赛详情均提供收藏操作。前端先进行即时状态反馈，失败时回滚；未登录用户转到登录页。

## 10. 关注

复用现有 `MatchFollow`。关注与收藏为独立按钮、独立状态和独立 API。修复了 `POST /follows/:matchId` 无 body 时读取 `body.notify` 导致 500 的问题：前端发送 `{}`，后端同时允许 body 缺省。

## 11. 收藏持久化

通过真实 JWT User 与 HTTP API 验证：新增后重新 GET 列表仍存在，删除后重新 GET 不存在。浏览器 390px 验收完成“取消收藏 → 收藏恢复”，最终数据库恢复测试前状态。

最终测试用户 matchId 32：`FavoriteMatch=1`。

## 12. 关注持久化

通过真实 JWT User 与 HTTP API 验证：新增、列表读取、删除均通过。修复 body 兼容后，浏览器完成“取消关注 → 关注恢复”。

最终测试用户 matchId 32：`MatchFollow=1`，与测试前一致。

## 13. 用户中心

新增受 JWT 保护的 `GET /auth/me/summary`，一次返回真实账号信息、收藏数量、关注数量和会员状态。用户中心不展示虚假盈利、胜率或 AI 使用次数。

## 14. 最近浏览

本阶段未新增最近浏览 Prisma 模型，避免超出范围。用户中心明确显示“暂无最近浏览记录 / 本阶段未新增数据模型”，没有模拟记录。后续如实现，应单独设计真实 User + Match 关系、数量上限和清空机制。

## 15. 页面联动

赔率监控卡片进入 `/match/:id?odds=<tab>#match-odds`：

- 欧赔 → `european`
- 亚盘 → `asian`
- 大小球 → `total`

`OddsCenter` 读取 query 并自动切换对应 Tab。历史赛事仍进入同一 MatchDetailPage，详情只读取本地赔率接口。

## 16. 移动端

使用 390×844 视口完成验收。实时比赛、三类赔率、收藏、关注、用户中心及详情跳转均通过。赔率监控使用卡片与响应式筛选器，没有超宽表格。

![390px 实时比赛空状态](assets/phase-a-mobile-live.png)

![390px 大小球真实空状态](assets/phase-a-mobile-odds-empty.png)

## 17. N+1 检查

赔率中心列表不逐比赛请求 `/matches/:id/odds`。每次筛选只调用一个 monitor 聚合接口；后端使用一次 Latest 聚合查询，当前页存在数据时最多增加一次批量首次 Snapshot 查询。Bookmaker 数据为 0 时只有一次数据库查询。

比赛卡片的收藏/关注状态由 Zustand store 批量读取 `/favorites` 与 `/follows`，不是每张卡片单独请求关系状态。

## 18. Scheduler 开关

新增：

- `DISABLE_EXTERNAL_SCHEDULERS`
- `DISABLE_SPORTTERY_SCHEDULER`

覆盖 API-Football Match Sync、LIVE_STATUS_V2、legacy Odds、PREMATCH Planner cron，并将 Sporttery cron 单独控制。开关采用 fail-safe：未配置时默认禁用，只有显式设为 `false` 才允许定时任务执行。手动管理接口语义不变。

根状态接口公开安全状态。当前运行实例返回：

```json
{
  "schedulerSafety": {
    "externalSchedulersDisabled": true,
    "sportterySchedulerDisabled": true
  }
}
```

## 19. externalApiRequests

### 功能与浏览器网络验收

390px 浏览器验收共观察 236 个请求；API-Football `/fixtures`、`/odds`、`/odds/live` 请求为 0。4 个外部资源请求是球队 Logo 图片，不属于赔率或赛事 API。

### Phase 全过程审计：未通过

必须如实记录：一次 Windows 后台启动未成功注入 `DISABLE_EXTERNAL_SCHEDULERS`，旧 Scheduler 在 2026-08-10T03:32Z 至 03:37Z 运行。数据库 SyncLog 记录：

- ODDS：6 次，每次 `requestCount=222`，合计 1332
- MATCH：`requestCount=2`
- FILTER 的 `requestCount=2` 是同一次 Match 同步的统计日志，不重复计入

因此按 SyncLog 口径至少记录 1334 次 API Football 请求，本阶段“全过程 externalApiRequests=0”不能标记为 PASS，也无法撤销已经发生的请求。事故后服务已停止，并以 fail-safe 开关重新启动；安全启动后未再产生外部同步日志。

## 20. 修改文件

后端：

- `backend/.env.example`
- `backend/src/app.controller.ts`
- `backend/src/common/scheduler/scheduler-flags.ts`
- `backend/src/auth/auth.controller.ts`
- `backend/src/auth/auth.service.ts`
- `backend/src/modules/match/match.controller.ts`
- `backend/src/modules/match/official-match-list.service.ts`
- `backend/src/modules/follow/follow.controller.ts`
- `backend/src/modules/data-provider/services/sync-live-match.service.ts`
- `backend/src/modules/data-provider/services/sync-match.service.ts`
- `backend/src/modules/data-provider/services/sync-odds.service.ts`
- `backend/src/modules/odds-v2/odds-monitor.controller.ts`
- `backend/src/modules/odds-v2/odds-monitor-query.service.ts`
- `backend/src/modules/odds-v2/odds-v2.module.ts`
- `backend/src/modules/odds-v2/odds-prematch-request-planner.service.ts`
- `backend/src/modules/odds-v2/sporttery-odds-scheduler.service.ts`

前端：

- `frontend/src/services/official-matches.ts`
- `frontend/src/services/odds-monitor.ts`
- `frontend/src/services/engagement.ts`
- `frontend/src/services/auth.ts`
- `frontend/src/store/engagement-store.ts`
- `frontend/src/components/match/LiveMatches.tsx`
- `frontend/src/components/match/MatchCard.tsx`
- `frontend/src/components/match/MatchEngagementActions.tsx`
- `frontend/src/components/match/SavedMatches.tsx`
- `frontend/src/components/odds/OddsMonitorPage.tsx`
- `frontend/src/components/profile/ProfileCenter.tsx`
- `frontend/src/components/match-detail/OddsCenter.tsx`
- `frontend/src/components/match-detail/MatchDetailPage.tsx`
- `frontend/src/app/(system)/matches/live/page.tsx`
- `frontend/src/app/(system)/odds/european/page.tsx`
- `frontend/src/app/(system)/odds/asian/page.tsx`
- `frontend/src/app/(system)/odds/totals/page.tsx`
- `frontend/src/app/(system)/favorites/page.tsx`
- `frontend/src/app/(system)/follows/page.tsx`
- `frontend/src/app/(system)/profile/page.tsx`

验收资产：

- `scripts/verify-phase-a-ui.cjs`
- `docs/assets/phase-a-mobile-live.png`
- `docs/assets/phase-a-mobile-odds-empty.png`
- `docs/product-function-phase-a.md`

## 21. Build

- frontend `npm run build`：PASS，27 个路由
- backend `npm run build`：PASS
- `npx prisma validate`：PASS

## 22. TypeScript

- frontend `npx tsc --noEmit`：PASS
- backend `npx tsc --noEmit`：PASS

## 23. 下一阶段建议

在 API-Football quota 恢复前不要执行 Canary。下一步首先保持两个 Scheduler 开关为禁用状态，观察至少一个完整 cron 周期并确认 SyncLog 无新增外部请求；quota 恢复并获得确认后，再显式设置所需开关为 `false`，以严格请求预算运行最小 PREMATCH Canary。

## 结论

产品功能、数据库持久化、移动端、构建与类型验收均通过；当前运行实例处于 fail-safe 禁用状态。但由于开发期间的错误启动已经触发旧 Scheduler，Phase 全过程 `externalApiRequests=0` 验收失败。本报告不将该项伪装为通过。
