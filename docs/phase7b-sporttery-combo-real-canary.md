# Phase 7B — Sporttery Current-Day / Combo Real Canary

业务日：`2026-08-11`（北京时间窗口 `2026-08-11 10:00` → `2026-08-12 10:00`）。本报告只使用真实官方响应与数据库记录；没有制造赔率、没有调用付费 LLM、没有触发 API-Football。

## 1. Current Sporttery Provider Audit

`SportteryJingcaiProvider` 调用官方 `getMatchListV1`，同时提供赛事身份字段、`poolList` 和 `oddsList`。`OfficialMarketSnapshot` 保存原始响应；Odds Writer 从同一快照读取，不建立第二赛事身份 Provider。

## 2. 当前竞彩金场数

Feed 共 23 场，业务日内 10 场；`OfficialMarketEntry` 10 条，8 条绑定本地 Match，2 条保持未匹配但赔率仍严格绑定 official entry。

## 3. HAD raw coverage

源行 10，可用 10，字段 `h/d/a`；状态 `SOURCE_AVAILABLE`。

## 4. HHAD raw coverage

源行 10，可用 10，字段 `goalLine/h/d/a`；真实 line 得到保留；状态 `SOURCE_AVAILABLE`。

## 5. CRS raw coverage

源中有 10 个玩法占位行，但赔率字段为空，可用 0：`SOURCE_NOT_AVAILABLE`。

## 6. TTG raw coverage

源中有 10 个玩法占位行，但赔率字段为空，可用 0：`SOURCE_NOT_AVAILABLE`。

## 7. HAFU raw coverage

源中有 10 个玩法占位行，但赔率字段为空，可用 0：`SOURCE_NOT_AVAILABLE`。

## 8. Source Missing vs Writer Missing

HAD/HHAD Writer Missing 为 0。CRS/TTG/HAFU 是 Source Missing：官方列表响应没有可售赔率 payload，禁止由 Bet365、模型概率或其他网站倒推。

## 9. Sporttery Writer

人工首次写入：20 Snapshot、60 Selection、20 Latest；10/10 official entry 命中，无 invalid、无 no-entry skip。Writer 现在同时输出五市场 sourceRows、availableMatches、source status 和逐场 coverage。

## 10. Snapshot

均为 `sourceType=SPORTTERY`、`provider=SPORTTERY`、`phase=PRE_MATCH`，marketKey 为 `SPORTTERY_HAD/SPORTTERY_HHAD`，并绑定 `officialMarketEntryId`。

## 11. Selection

HAD/HHAD 各自严格保存 HOME/DRAW/AWAY，共 60 条；HHAD handicap 与 lineValue/lineKey 保留。

## 12. Latest

20 个 identity 对应 20 个 `OddsLatestV2`。相同 payload 只推进 `lastSeenAt`，赔率变化才生成新 Snapshot。

## 13. Idempotency

第二次 Writer：createdSnapshots=0、createdSelections=0、unchangedSnapshots=20、updatedLatest=20。

## 14. 逐场 Market Coverage

| officialCode | 对阵 | HAD | HHAD | CRS | TTG | HAFU |
|---|---|---:|---:|---:|---:|---:|
| 周二001 | 江原FC vs 大阪钢巴 | YES | YES | NO | NO | NO |
| 周二002 | 阿拉木图凯拉特 vs 索菲亚列夫斯基 | YES | YES | NO | NO | NO |
| 周二003 | 博德闪耀 vs 圣吉尔联合 | YES | YES | NO | NO | NO |
| 周二004 | 萨巴赫 vs 奥胡斯 | YES | YES | NO | NO | NO |
| 周二005 | 奈梅亨 vs 奥林匹亚科斯 | YES | YES | NO | NO | NO |
| 周二006 | 采列 vs 亚拉腊 | YES | YES | NO | NO | NO |
| 周二007 | 布拉迪斯拉发 vs 米亚尔比 | YES | YES | NO | NO | NO |
| 周二008 | 格拉茨风暴 vs 费内巴切 | YES | YES | NO | NO | NO |
| 周二009 | 里昂 vs 布拉格斯巴达 | YES | YES | NO | NO | NO |
| 周二010 | 弗鲁米嫩塞 vs 里瓦达维亚独立 | YES | YES | NO | NO | NO |

## 15. 5组 Raw 逐值

周二001：HAD HOME `2.61`、DRAW `3.05`、AWAY `2.39`；HHAD HOME `6.00`、DRAW `4.30`。五组在 Raw、Adapter/Snapshot、Selection、Latest、API DTO、UI Contract 六层均完全一致。脱敏结构样本见 [phase7b-sporttery-raw-sample.json](./fixtures/phase7b-sporttery-raw-sample.json)。

## 16. Detail UI

OddsCenter 按真实返回动态显示，顺序支持 HAD、HHAD、TTG、CRS、HAFU；不存在的扩展玩法只给出无官方数据提示，不生成空赔率。

## 17. Today Card

列表卡只紧凑显示 HAD/HHAD；CRS/TTG/HAFU 不进入列表卡。

## 18. New FeatureSnapshot

对 10 场未开赛 Match 新建 MatchFeatureSnapshot；未覆盖旧快照。

## 19. New AnalysisSnapshot

对同一 10 场新建 `AI_ANALYSIS_V1` MatchAnalysisSnapshot；generatedAt 全部早于 kickoff。

## 20. Completeness before/after

真实赔率使 8 场从 0→25、2 场从 5→30 或保持 5；一场因本地 Match 绑定差异保持 0。提升来自 Sporttery 数据权重，不是人工加分。

## 21. Candidate Legs

0。完整度门槛 70、置信度门槛 60；本轮最高完整度 30、最高置信度 29，且超过 10 分钟的官方采集被标记 STALE。

## 22. Conservative Combo

0，`NO_VALID_COMBO`；未降低 1.60–2.40 目标或质量阈值。

## 23. Balanced Combo

0，`NO_VALID_COMBO`；未降低 2.40–4.50 目标或质量阈值。

## 24. Aggressive Combo

0，`NO_VALID_COMBO`；未降低 4.50–8.00 目标或质量阈值。

## 25. Mixed Combo

HAD/HHAD 数据真实存在，但没有通过数据质量门槛的 candidate，因此 0。TTG/HAFU mixed 被禁止，因为 source 不可用。

## 26. Same-match rejection

业务层继续以 `Set(matchId)` 过滤；canary 故意向同一 plan 写入同 match 的 HAD+HHAD，数据库 `unique(comboPlanId,matchId)` 返回 `REJECTED_SAME_MATCH`，事务整体回滚。

## 27. Locked Odds

Combo DTO 始终使用 ComboLeg.officialOdds；历史 lockedTotalOdds 不会被 Latest 回写。本轮没有可发布 Combo。

## 28. Current Odds

Combo 查询按 identity 额外读取当前 OddsLatestV2，并输出 currentOdds/oddsMovement；它只用于 `CURRENT_MARKET_MOVEMENT` 展示。

## 29. Theoretical Return

后端继续支持 ¥20/¥50/¥100/¥200，输出 theoreticalReturn、theoreticalProfit、ROI；本轮无合法计划可计算执行样例。

## 30. PUBLIC Challenge

PUBLIC TEN_X 保留 id=1、initial=1000、target=10000、30 天；未删除 Phase 7A Day 1 记录。

## 31. DRAFT/LOCKED semantics

旧的当日过早 `NO_ACTION` 已安全转为 `DRAFT`（API decision=`DRAFT_NO_ACTION`）。只有 LOCKED/NO_ACTION_LOCKED 后才不可修改；历史日不重写。

## 32. Publish Cutoff

集中配置为首个选中 leg kickoff 前 30 分钟；无 combo 时取下一场未开赛竞彩的 kickoff 前 30 分钟。本轮 cutoff=`2026-08-11T10:00:00Z`（北京时间 18:00）。

## 33. Challenge Main Plan

优先 BALANCED，配置允许时回退 CONSERVATIVE，绝不默认 AGGRESSIVE。本轮无合格 combo，所以保持 DRAFT_NO_ACTION。

## 34. Virtual Stake

锁定方案时取余额的 5%，并受每日 8% 上限保护；当前余额 1000，若锁定合法方案则为 50。本轮 DRAFT stake=0。

## 35. FREE paywall

FREE 仍只获取受限组合/当前挑战概要；锁定中的核心 selection 为 `LOCKED_FOR_PRO`。

## 36. PRO

PRO 可查看完整今日组合与公开挑战主方案；未接入支付。

## 37. PRO_PLUS

个人 Challenge、Trading Lab、Experiment 和高级指标合同保持不变。

## 38. Dashboard Combo

只展示真实存在的计划；当前 0，因此显示“暂无有效真实组合”，无 Mock 卡。

## 39. Challenge Dashboard

显示 Day 1/30、资产 1000、ROI 0、今日状态 DRAFT（等待重新评估），而非永久 NO ACTION。

## 40. Odds Freshness

Combo Candidate 增加 CURRENT-only 硬过滤，参考 sourceUpdatedAt；官方未提供时使用 Latest.lastSeenAt。默认 PRE_MATCH 阈值 600 秒。

## 41. Market Closed

未开赛/SCHEDULED、未过 sale/kickoff 才可进入候选；已锁定历史不删除。

## 42. Expiration

Combo expiresAt 等于最早 leg kickoff；查询/生成前将过期 PUBLISHED 计划标为 EXPIRED，不再作为今日可执行方案。

## 43. Settlement readiness

HAD/HHAD WIN/LOSS/VOID 合同保持；LOCKED 日计划可进入 settlement。TTG/HAFU 在真实 selection/规则完整前不进入可结算 Challenge。

## 44. API-Football request cost

0。

## 45. Sporttery request cost

2（一次只读 Provider audit + 一次正式 official current-day sync）；Writer、分析、Combo 与后续审计均读取已保存快照。

## 46. LLM cost

0。

## 47. Phase6 protection

`DAILY_OFFICIAL_BOOTSTRAP_ENABLED=true`；未暂停 Bootstrap、未清 Cursor、未改 10:15 slot、Matcher 或 Team Resolver。Sporttery Odds cron 未开启。

## 48. Build

Backend `npm run build` PASS；Frontend `npm run build` PASS。

## 49. TypeScript

Backend `npx tsc --noEmit` PASS；Frontend `npx tsc --noEmit` PASS；`prisma validate` PASS。

## 50. 最终结论

Sporttery → Odds V2 链路获批：真实 HAD/HHAD 已完整落库，CRS/TTG/HAFU 明确 `SOURCE_NOT_AVAILABLE`。但真实数据质量与赔率新鲜度不足以产生合法 Combo，因此不能输出 `PHASE7B_PARTIAL_MARKETS_COMBO_PASS`，也不属于 source blocked 或 writer failure。

最终状态：`PHASE7B_PARTIAL_MARKETS_NO_VALID_COMBO`

等待新的真实赔率采集及基本面完整度达到冻结门槛后，再重新评估 Combo；不继续 Paid LLM、支付、下注或 LIVE Odds。
