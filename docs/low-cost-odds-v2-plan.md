# 低成本 Odds V2 正式实施方案

评估日期：2026-08-09（Asia/Shanghai）  
预算基线业务日：2026-08-08  
最终推荐：`PRO_SUFFICIENT`  
本轮性质：只读审计与方案设计；未修改 Prisma、未执行 migration、未启动赔率 Cron、未修改赔率 UI、未购买或变更任何套餐。

## 执行摘要

API-Football Pro 足以支持 Odds V2 MVP。按本报告的保守上界，日请求约 **3,272**，占 Pro 7,500 日额度的 **43.6%**，剩余 **4,228**；同一策略在 Ultra 下仅使用 **4.36%**。因此现在购买 Ultra 不产生数据质量提升，只增加额度闲置。

最重要的频率修正是：API-Football 官方将 `/odds` 标为约 **每 3 小时更新**，并推荐每 3 小时调用一次。MVP 不应在临场阶段每 3、5、10 或 30 分钟重复请求赛前赔率。应以每场最多 6 个有意义的赛前请求节点为上限，并用 `sourceUpdatedAt + payloadHash` 阻止重复入库。[API-Football Odds 文档](https://www.api-football.com/documentation-v3)

当前真实验证证据：

- 官方快照 154 条；去重后 130 场官方赛事，其中 150/154 entry 已匹配，折算为 126 场可定向的唯一 matched 官方赛事。
- `/odds?fixture=<fixtureId>` 真实请求 20 场，每场均只需 1 页、1 请求；18 场返回赔率，2 场无赔率。
- 在 18 场有赔率赛事中，Bet365 与 Pinnacle 三核心市场均为 18/18；SBO 为 18/17/18；Betfair 为 18/16/18；William Hill 为 18/0/0。
- 之前两个自然日日期分页实测为 66 + 47 = 113 请求/完整业务窗口快照。
- API-Football 当前官方价格：Pro **$19/月、7,500 请求/日**；Ultra **$29/月、75,000 请求/日**。两者均在数据源月成本约 $30 的约束内，但 Ultra 当前无必要。[官方定价](https://www.api-football.com/?language=en#pricing)

---

## 1. 产品赔率范围

MVP 仅生产以下数据：

1. Sporttery 官方 HAD（胜平负）与 HHAD（让球胜平负）。
2. Sporttery CRS / TTG / HAFU 仅在真实 selection 赔率存在时保存，不创建空盘口。
3. API-Football PRE_MATCH 的具名 bookmaker：
   - `MATCH_WINNER`
   - `ASIAN_HANDICAP`
   - `OVER_UNDER`
4. API-Football LIVE 仅作为 `LIVE_AGGREGATED` 聚合参考。
5. 赔率历史只服务于首次采集、最新值、变化方向、盘口移动和简易走势。

MVP 不生产 Correct Score、BTTS、Double Chance、角球、牌、球员、上下半场特殊盘、全盘口树、凯利指数或套利产品。

## 2. 数据源职责

| 数据源 | sourceType | phase | 职责 | 是否消耗 API-Football 配额 |
|---|---|---|---|---:|
| Sporttery | SPORTTERY | PRE_MATCH | 中国体彩官方 HAD/HHAD 等真实官方价格 | 否 |
| API-Football `/odds` | BOOKMAKER | PRE_MATCH | 具名公司欧赔、亚洲让球、大小球 | 是 |
| API-Football `/odds/live` | LIVE_AGGREGATED | LIVE | 无可靠 bookmaker 身份的滚球聚合参考 | 是 |
| PostgreSQL Odds V2 | — | — | 自建变化历史、最新值和 AI 特征输入 | 否 |

Sporttery 与 Bet365/Pinnacle 等绝不混成同一来源或同一曲线。API-Football LIVE 当前也不得显示为 Bet365 LIVE 或 Pinnacle LIVE。

## 3. 官方赛事候选规则

赛前候选必须同时满足：

```text
OfficialMarketEntry.businessDate = 当前业务日
AND OfficialMarketEntry.matchStatus = MATCHED
AND matchId IS NOT NULL
AND matchedFixtureId IS NOT NULL
AND Match.status = SCHEDULED
AND kickoff - now <= 24h
```

滚球候选必须满足上述官方身份条件，且 `Match.status = LIVE`。FINISHED、POSTPONED、CANCELLED 全部停止采集。四场 unmatched 官方赛事继续展示，但不会产生赔率 API 请求。

候选以 OfficialMarketEntry 的竞彩/北单并集去重，同一场竞彩+北单只请求一次。不能从 1,000+ API-Football Match 反推官方赛事。

## 4. PRE_MATCH 频率

官方文档显示 `/odds` 约每 3 小时更新，推荐每 3 小时一次；赔率可在开赛前 1–14 天出现，并只保留最近约 7 天。因此候选频率调整为：

| 距开赛 | 请求策略 | 目标节点 |
|---|---|---|
| >24h | 不请求 | 无 |
| 12–24h | 最多 1 次 | FIRST_CAPTURED / 早盘基线 |
| 6–12h | 每 3 小时，最多 2 次 | 中段变化 |
| 2–6h | 每 3 小时，最多 1 次 | 临场前段 |
| 30m–2h | 最多 1 次，建议约 -90m | 临场节点 |
| <30m | 最多 1 次，建议 -15m | FINAL_PREMATCH |
| 已开赛 | 停止 PRE_MATCH | — |

每场最大约 6 次请求：`-24h、-12h、-9h、-6h/-3h 中择取有效节点、-90m、-15m`。具体时刻由 Request Planner 防重，不要求每场机械凑满 6 次。

这比原候选中的每 30 分钟、每 10 分钟更符合真实源更新周期。最后一次请求仍有价值，因为不同 bookmaker 的源更新时间并不完全同步；但相同 payload 不再形成新 Snapshot。

## 5. LIVE 频率

MVP 采用全局批量调用：

```text
有至少一场官方 LIVE：GET /odds/live，每 3 分钟一次
无官方 LIVE：不请求 /odds/live
```

一次响应后只保留 OfficialMarketEntry 对应 fixture。不得逐场调用，也不得按 bookmaker 调用。额度降级时改为 5 分钟；低于 10% 时停止滚球赔率，仅保留比赛状态。

当前赛事开赛时间分布按每场约 120 分钟估算，官方 LIVE 覆盖窗口合计约 19 小时，3 分钟频率约：

```text
19 × 60 / 3 = 380 请求/业务日
```

API-Football 文档说明 live odds 可在秒级更新且没有历史留存，但 MVP 只是聚合参考，不需要按源端最高频率抓取。[官方入门与赔率端点说明](https://www.api-football.com/news/post/how-to-get-started-with-api-football-the-complete-beginners-guide)

## 6. fixture 与 date 分页请求比较

API-Football `/odds` 明确支持 `fixture`、`date`、`bookmaker`、`bet` 和 `page`；分页为 10 个 fixture/页。

真实数据：

| 方案 | 单次范围 | 实测请求量 | 特点 |
|---|---:|---:|---|
| 双日期分页 | 业务窗口全部赔率池 | 66 + 47 = 113 | 含大量非官方赛事 |
| fixture 定向 | 126 场 matched 官方赛事 | 126 | 精确、可按单场到期调度 |
| fixture 20 场抽样 | 20 场 | 20 | 每场 paging.total=1 |

等价 24 小时更新比较：

```text
日期分页，每3小时一次：113 × 8 = 904 请求/日
fixture 定向，每场最多6节点：126 × 6 = 756 请求/日
按130场保守预算：130 × 6 = 780 请求/日
```

结论：

- 单次“全体基线”时，日期分页 113 比逐 fixture 126 少 13 次，约省 10.3%。
- 连续采集时，fixture Planner 能只请求本轮到期比赛，保守 780 次低于日期分页 904 次，并能给不同开赛时间保留最后采集点。
- 正式 MVP 选择 **fixture 定向为主**。
- 日期分页只保留为一次性补基线/灾后对账工具，且必须完整翻页后再过滤官方 fixture；不进入常规 Cron。

## 7. Bookmaker 白名单

20 场官方 fixture 真实抽样结果：

| Bookmaker | 任意赔率 fixture | MATCH_WINNER | ASIAN_HANDICAP | OVER_UNDER | 三市场判断 |
|---|---:|---:|---:|---:|---|
| Bet365 | 18/20 | 18/20 | 18/20 | 18/20 | 保留 |
| Pinnacle | 18/20 | 18/20 | 18/20 | 18/20 | 保留 |
| SBO | 18/20 | 18/20 | 17/20 | 18/20 | 保留 |
| Betfair | 18/20 | 18/20 | 16/20 | 18/20 | 保留 |
| William Hill | 18/20 | 18/20 | 0/20 | 0/20 | 不进入三市场白名单 |

其中两场 API 没有任何赔率；若只按 18 场有赔率赛事计算，Bet365/Pinnacle 三项都是 100%，SBO 亚洲盘 94.4%，Betfair 亚洲盘 88.9%。

正式初始白名单建议仅启用 **4 家**：Bet365、Pinnacle、SBO、Betfair。第一阶段是“最多 5 家”，不必强行凑满。第五席位在上线前用同一 20 场审计 10Bet、Unibet、1xBet 后，选择三市场联合覆盖最高者；在没有统计证据前不写死。

## 8. 三核心市场

只接受精确映射：

| Provider market | Canonical market |
|---|---|
| Match Winner / Fulltime Result / 1X2 | MATCH_WINNER |
| Asian Handicap | ASIAN_HANDICAP |
| Goals Over/Under / Over/Under Line | OVER_UNDER |

未知 market 保留在 raw 审计中，但不进入生产 Snapshot。PRE_MATCH 与 LIVE bet ID 体系必须分离缓存，不能交叉使用。

## 9. 主盘策略

按以下优先级解析：

1. Provider 明确返回唯一 `main=true`：标记为 `PROVIDER_MAIN`，优先保存。
2. PRE_MATCH 没有可靠 main：只生成 `PRIMARY_LINE_CANDIDATE`，绝不冒充官方主盘。
3. 候选 line 必须有完整双方 selection、合法正赔率、未 suspended。
4. 对同一 bookmaker/market，综合：
   - 两边隐含概率接近平衡；
   - 同一 line 在多个白名单 bookmaker 中的共识数；
   - line 在相邻采集点的连续性；
   - 返还率/overround 合理性。
5. 唯一高置信候选只存 1 条 line；无法可靠区分时最多保留 2 条核心 line，并明确 `PRIMARY_LINE_CANDIDATE`。

可靠性说明：这种规则可以减少边缘盘，但只是产品推断，可靠性为中等，不等同于 bookmaker 官方 main。若候选打分接近，宁可保留两条，也不做随机选择。

## 10. Payload 去重

稳定身份：

```text
identityHash = SHA256(
  sourceType|provider|phase|matchId/officialEntryId|bookmakerId|
  marketKey|lineKey
)
```

内容身份：

```text
payloadHash = SHA256(sorted(selectionKey, odds, handicap, suspended, main))
```

写入规则：

- `identityHash` 不同：新 identity，新 Snapshot。
- identity 相同且 payloadHash 变化：写新 Snapshot，并更新 Latest。
- identity 与 payload 均相同：不写 Snapshot，只更新 `OddsLatestV2.lastSeenAt` 和请求游标。
- `sourceUpdatedAt` 未变化且 payload 未变化：标记 `UNCHANGED_SOURCE`。
- 心跳证据由 SyncLog + `lastSeenAt` 保留，不用重复 Snapshot 制造历史。
- 如未来合规要求不可变心跳，最多每 12 小时另存一条 heartbeat，不能按每次 Cron 保存。

## 11. Odds Sync Request Planner

Cron 只触发 Planner，不直接请求。Planner 输入：

```text
businessDate
OfficialMarketEntry matched union
Match.status / kickoff UTC
provider fixtureId
lastRequestedAt
lastSuccessfulAt
lastSourceUpdatedAt
lastPayloadHash
requestedNode (FIRST/MID/NEAR/FINAL)
apiRemainingRatio
```

Planner 输出不可变请求计划：

```text
fixtureId, matchId, dueReason, priority,
scheduledAt, lastRequestedAt, expectedCost=1,
markets=[3 core], bookmakers=[whitelist]
```

排序：LIVE 状态保护 > FINAL_PREMATCH > <2h > 2–12h > 基线。相同 fixture 在一轮只出现一次，因为一次 `/odds?fixture=` 已返回全部公司和市场。

跳过原因必须可统计：`UNMATCHED`、`NO_FIXTURE`、`TERMINAL_STATUS`、`TOO_EARLY`、`NOT_DUE`、`SOURCE_NOT_EXPECTED_TO_UPDATE`、`BUDGET_GUARD`、`LIMIT_REACHED`。

网络错误最多一次短退避重试，且重试计入预算；429、LIMIT_REACHED、认证和套餐错误不重试。

## 12. Budget Guard

Guard 同时读取 daily 与 minute headers。官方当前限额：Pro 7,500/日、300/分钟、5/秒；Ultra 75,000/日、450/分钟、7.5/秒。[官方额度说明](https://www.api-football.com/news/post/how-to-optimize-api-sports-calls-and-quota-usage)、[Rate limit](https://www.api-football.com/news/post/how-ratelimit-works)

| apiRemainingRatio | 行为 |
|---:|---|
| >40% | 正常执行 Planner；请求队列限制在 Pro 4 req/s |
| 20–40% | 停止 >6h 远期赔率；LIVE odds 改 5 分钟 |
| 10–20% | 只保留 <2h PRE_MATCH、LIVE 比赛状态；停止详情和聚合滚球 |
| <10% | 停止所有非关键赔率；只保留批量 LIVE 状态与极少数 FINAL_PREMATCH |
| LIMIT_REACHED | 停止全部外部赔率；不重试；保留数据库缓存并记录恢复时间 |

建议日预算分桶：

| Bucket | Pro 配额 | 比例 |
|---|---:|---:|
| MATCH_SYNC_BUDGET | 300 | 4% |
| LIVE_STATUS_BUDGET | 2,250 | 30% |
| ODDS_PREMATCH_BUDGET | 1,200 | 16% |
| ODDS_LIVE_BUDGET | 600 | 8% |
| DETAIL_DATA_BUDGET | 1,200 | 16% |
| RESERVE_BUDGET | 1,950 | 26% |
| 合计 | 7,500 | 100% |

额度不是必须花完；分桶上限用于防止单模块侵占其他模块。

## 13. Pro 日请求模拟

模拟假设：130 场/日作为保守上限；126 场 matched 是当前实际可定向基线；每场赛前最多 6 次；官方 LIVE 总窗口约 19 小时；比赛状态批量请求并将终态对账降为每 5 分钟批量一次。

| 模块 | 日请求估算 | 计算依据 |
|---|---:|---|
| Match 同步 | 12 | 当前业务日 SyncLog 实际总和 |
| Live 状态 | 1,500 | live=all 每分钟约1,140 + 分批终态对账/安全裕量 |
| PRE_MATCH Odds | 780 | 130 × 6；实际126场为756 |
| LIVE Odds | 380 | 19小时 × 20次/小时 |
| 伤停/统计/详情预留 | 600 | injuries 批量低频 + 临场/赛后按需 |
| **预计合计** | **3,272** | — |
| **剩余 buffer** | **4,228** | 7,500 - 3,272 |

峰值小时保守估算约 **215 请求/小时**：状态批量及对账约120、LIVE odds 20、集中开赛的 PRE_MATCH fixture 队列约50、详情约25。Planner 必须把集中 fixture 请求平滑排队到不超过 4 req/s；这远低于 Pro 300/分钟限制。

## 14. Ultra 日请求模拟

Ultra 使用相同低成本策略，不因为额度高而提高无价值频率：

| 指标 | 数值 |
|---|---:|
| 日额度 | 75,000 |
| 预计请求 | 3,272 |
| 剩余 | 71,728 |
| 峰值小时 | 约215 |

Ultra 不会让 `/odds` 从每3小时更新变成更高频，也不会让 `/odds/live` 自动获得具名 bookmaker，因此目前增加的只是额度空间。

## 15. Pro 使用率

```text
3,272 / 7,500 = 43.63%
```

即使 PRE_MATCH 使用实际 126 场，使用量还会减少 24 次。43.6% 低于推荐阈值 60%，且剩余 56.4% 可覆盖赛事波动、分页增加和短期重试，判断为 `PRO_SUFFICIENT`。

## 16. Ultra 使用率

```text
3,272 / 75,000 = 4.36%
```

95.6% 额度闲置。当前升级 Ultra 的实际产品价值接近零。

## 17. 数据库日增长

按用户给定容量上限：130 场 × 5 公司 × 3 市场 × 6 个有效节点：

```text
OddsSnapshot/day = 130 × 5 × 3 × 6 = 11,700
OddsSelection/day = 130 × 5 × 6 × (3 + 2 + 2) = 27,300
```

这是“每次都发生变化”的保守上界。payload 去重后实际值应更低。初始只启用4家公司时：

```text
Snapshot/day = 9,360
Selection/day = 21,840
```

Sporttery HAD/HHAD 是额外少量记录，且只覆盖竞彩 entry，不会改变数量级。

## 18. 数据库月增长

5 家公司上界，按30天：

| 记录 | 日增长 | 月增长 |
|---|---:|---:|
| OddsSnapshotV2 | 11,700 | 351,000 |
| OddsSelectionV2 | 27,300 | 819,000 |
| 合计主记录 | 39,000 | 1,170,000 |

旧方案为 Snapshot 1,755,000/月、Selection 4,095,000/月。本方案两者均减少 **80%**。初始4家公司方案相对旧方案减少约 **84%**。

这些仍是未扣 payload 去重的上界；完全相同的快照只更新 `lastSeenAt` 后，实际增长会进一步下降。

## 19. Sporttery 落地顺序

严格分三次上线和验收：

1. Sporttery HAD / HHAD 正式落库，验证官方 entry 关系、去重、Latest 和历史查询。
2. API-Football PRE_MATCH，只启用 fixture Planner、4家公司和3个市场。
3. API-Football LIVE_AGGREGATED，独立同步与独立 UI 标签。

每一步至少运行一个完整业务日并核对额度、覆盖和数据增长后，才开启下一步。禁止同时启动三个新任务。

## 20. Odds V2 migration 最终草案

保留已冻结的四个核心模型：`BookmakerV2`、`OddsMarketDefinitionV2`、`OddsSnapshotV2`、`OddsSelectionV2`。迁移前补充关系：

```prisma
model Match {
  oddsSnapshotsV2 OddsSnapshotV2[]
}

model OfficialMarketEntry {
  oddsSnapshotsV2 OddsSnapshotV2[]
}

model OddsSnapshotV2 {
  matchId               Int?
  officialMarketEntryId Int?
  match                 Match?               @relation(fields: [matchId], references: [id], onDelete: Cascade)
  officialMarketEntry   OfficialMarketEntry? @relation(fields: [officialMarketEntryId], references: [id], onDelete: Cascade)
}
```

另需两个低成本运行态模型，但不改变 Contract 语义：

- `OddsLatestV2`：`identityHash @unique`、`snapshotId @unique`、`lastSeenAt`、`sourceUpdatedAt`、`payloadHash`。
- `OddsSyncCursorV2`：`provider + phase + fixtureId @unique`、`lastRequestedAt`、`lastSuccessfulAt`、`nextDueAt`、`lastSourceUpdatedAt`、`lastPayloadHash`、`lastResult`。

建议数据库 CHECK：

```sql
CHECK ("matchId" IS NOT NULL OR "officialMarketEntryId" IS NOT NULL);

CHECK (
  ("sourceType" = 'SPORTTERY'
    AND "phase" = 'PRE_MATCH'
    AND "officialMarketEntryId" IS NOT NULL
    AND "bookmakerId" IS NULL)
  OR
  ("sourceType" = 'BOOKMAKER'
    AND "phase" = 'PRE_MATCH'
    AND "matchId" IS NOT NULL
    AND "bookmakerId" IS NOT NULL)
  OR
  ("sourceType" = 'LIVE_AGGREGATED'
    AND "phase" = 'LIVE'
    AND "matchId" IS NOT NULL
    AND "bookmakerId" IS NULL)
);

CHECK (length("identityHash") = 64);
CHECK (length("payloadHash") = 64);
CHECK ("freshnessThresholdSecs" > 0);
CHECK ("lineKey" <> '');
```

本轮没有修改 `schema.prisma`，上述仍是评审草案。

## 21. Latest Odds 方案

选择独立表 `OddsLatestV2`，不选 materialized view 或 Redis：

- 与 Snapshot 在同一 PostgreSQL 事务中 upsert，强一致且实现简单。
- 列表/详情按 `identityHash` 或 `matchId + source + market` 读取，不扫描历史。
- 相同 payload 时只更新 `lastSeenAt`，无需新 Snapshot。
- Redis 会增加部署组件与缓存一致性成本；当前规模没有必要。
- Materialized view 需要刷新策略，无法自然处理每次 payload 去重和 lastSeen 更新。

历史表继续按 identity + capturedAt 查询；数据达到数百万后再根据真实查询计划决定月分区/BRIN，不提前过度架构。

## 22. API 接口范围

正式第一阶段建议：

```text
POST /admin/odds-v2/sporttery/sync
POST /admin/odds-v2/prematch/plan
POST /admin/odds-v2/prematch/sync
POST /admin/odds-v2/live/plan
POST /admin/odds-v2/live/sync
GET  /admin/odds-v2/budget

GET /matches/:matchId/odds
GET /matches/:matchId/odds/history
GET /matches/:matchId/sporttery-odds
```

计划接口必须先返回 planned/skipped/requestCost；同步接口只执行已生成计划。历史接口必须要求稳定 identity、时间范围和分页，禁止返回整场全部历史。

## 23. UI 第一阶段范围

仅支持：

- 体彩官方 HAD / HHAD。
- 海外赛前欧赔、亚洲盘、大小球。
- 首次采集、最新值、变化方向、简易走势。
- LIVE_AGGREGATED 明确标注“滚球聚合参考”。
- 缺数据、陈旧、聚合、候选主盘必须有不同文案。

不显示凯利指数、复杂套利、100家公司、全盘口树或具名公司滚球走势。本轮未修改任何 UI。

## 24. Mock 清理计划

正式 Odds V2 UI 接入时需删除或替换：

- `frontend/src/components/dashboard/Dashboard.tsx`：固定比赛、比分、赔率、趋势、AI策略。
- `frontend/src/components/dashboard/MarketOverview.tsx`：固定赛事数、LIVE 数、赔率变化数和更新时间。
- `frontend/src/components/dashboard/OddsTrendAnalysis.tsx`：固定赔率/盘口曲线并标记“实时绘制”。
- `frontend/src/components/matches/MatchDetail.tsx`：固定比赛、盘口、赔率曲线、球队数据、伤停和 AI 结论。

处理原则：真实 DTO 未就绪时显示空态/Coming Soon，禁止继续用静态数值冒充实时数据。本轮只列清单，没有修改这些文件。

## 25. 预计月数据成本

价格依据为 2026-08-09 API-Football 官方定价；不含税费、汇率、服务器和 PostgreSQL 托管费用。当前 Sporttery 接口不增加 API-Football 订阅成本，商用许可仍需独立合规确认。

| 方案 | 月数据源成本 | 日上限 | 预计日请求 | 使用率 | 风险 | 适合阶段 |
|---|---:|---:|---:|---:|---|---|
| A：Pro + Sporttery | 约 **$19/月** | 7,500 | 3,272 | 43.6% | 大赛日/异常重试需 Guard | MVP、首阶段生产 |
| B：Ultra + Sporttery | 约 **$29/月** | 75,000 | 3,272 | 4.36% | 额度大量闲置，不提升赔率质量 | 规模化后备选 |

两者都符合约 $30 的目标，但成本约束不是购买 Ultra 的理由；应按需要而不是“预算刚好”选择。

## 26. MVP 推荐套餐

最终结论：`PRO_SUFFICIENT`。

Pro 能支持：

- Sporttery 官方竞彩赔率（不消耗其额度）。
- API-Football 具名赛前欧赔、亚洲盘、大小球。
- 六个以内的基础变盘采集节点。
- 3分钟一次的官方赛事滚球聚合参考。
- 当前比赛同步、LIVE 状态以及伤停/统计预留。

## 27. 升级 Ultra 触发条件

只有满足以下任一持续条件才重新评估：

1. 7日移动平均请求 >5,250/日（Pro 70%）。
2. P95 日请求 >6,000（80%）或每周两次以上进入 20%额度降级区。
3. 关键 FINAL_PREMATCH 或 LIVE 状态因预算被跳过。
4. 官方唯一赛事长期显著超过当前130场，或新增多国家/多业务日并行。
5. 上线统计、伤停、阵容等详情后，经真实日志证明 Pro 分桶不足。
6. 不是 bug、重试风暴或错误全量扫描造成的用量增长。

现在不需要购买 Ultra。

## 28. 未来第二赔率源触发条件

以下是第二源触发器，而不是本轮采购项：

- API-Football 官方 fixture 三核心市场联合覆盖长期低于产品门槛。
- 需要具名 bookmaker LIVE 走势，而 API-Football LIVE 仍无法证明 bookmaker 身份。
- 需要供应商官方 opening/closing、完整历史或增量推送。
- 亚洲主盘无法从当前 payload 可靠识别。
- 需要更低延迟、更稳定的 Pinnacle/交易所价格或可审计 SLA。
- 需要超过5家公司、更多盘口深度或套利级同步。

这些功能不能靠升级 Ultra 自动获得；Ultra 只解决请求额度。

## 29. 风险

1. 20场样本中2场无任何赔率，API 覆盖不是100%。
2. William Hill 在当前样本没有亚洲盘和大小球，品牌白名单可能造成伪覆盖。
3. `/odds` 每3小时更新，无法提供分钟级赛前曲线。
4. 本地第一条是 `FIRST_CAPTURED`，不是供应商官方 opening。
5. LIVE 无可靠 bookmaker 身份，只能聚合展示。
6. PRE_MATCH main 字段未证明稳定，Primary Line Resolver 只能输出候选。
7. 日期分页页数会随赛事日变化，113只是当前业务日实测，不得硬编码。
8. Official matched、Match、DataSource 的可请求集合必须在 Planner 中逐项验证并记录跳过原因。
9. 旧 SyncOddsService 每分钟触发、按自然日缓存、Mock 回退和 Legacy 表均不能直接复用为 V2 正式链路。
10. 网络错误重试、任务重叠或全量扫描可能快速消耗额度，必须先有互斥锁、Request Plan 和 BudgetGuard。
11. Sporttery 商用使用、缓存和展示条款需要产品方独立确认。

## 30. 下一阶段精确实施顺序

1. 评审并确认本报告的 `PRO_SUFFICIENT`、4家公司起步、3市场和6节点上限。
2. 冻结 Prisma V2 migration 文本，补齐关系、CHECK、Latest 和 SyncCursor；单独审批后才迁移。
3. 只实现 Sporttery HAD/HHAD writer + payload 去重 + Latest，跑一个完整业务日。
4. 验证 Sporttery 数量、变化、空值和查询接口，再批准 PRE_MATCH。
5. 实现 API-Football Request Planner 与 BudgetGuard；先提供 dry-run，不发请求。
6. 用 dry-run 对一个完整业务日核对 planned/skipped/peak hour/预算。
7. 实现 PRE_MATCH fixture worker，只开放4家公司、3市场和主盘候选；禁止 Mock 回退。
8. 运行一个完整业务日，验收覆盖率、sourceUpdatedAt、重复率、请求量和数据库增长。
9. 接入 `OddsLatestV2` 公共查询与历史分页接口。
10. 删除/替换第24节静态 Mock 后，才开发第一阶段赔率 UI。
11. 最后单独实现 `/odds/live` 全局聚合 worker，3分钟频率，并验证无具名 bookmaker 文案。
12. 连续观察7天 Pro 使用率；只有达到第27节触发条件才评估 Ultra。

---

## 最终问题回答

1. **API-Football Pro 是否足够支撑 MVP？** 是，`PRO_SUFFICIENT`，预计使用43.6%。
2. **什么时候升级 Ultra？** 7日均值超过70%、P95超过80%，或关键临场任务持续被 BudgetGuard 降级时。
3. **Ultra 现在是否有必要购买？** 没有；当前同策略只使用4.36%，且不改善覆盖、更新频率或LIVE bookmaker身份。
4. **低成本方案能否支持目标功能？** 能支持体彩官方赔率、欧赔、亚洲盘、大小球、基础变盘历史与滚球聚合参考。
5. **哪些功能必须等未来第二赔率源？** 具名公司滚球走势、可靠官方主盘、官方 opening/closing、供应商历史/增量推送、套利级低延迟和更广公司/盘口深度。

本报告完成后停止，不执行 migration、Cron、UI 或订阅变更。
