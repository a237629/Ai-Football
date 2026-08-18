# Phase 8.3.4 Daily AI Production + Logo Completion + Challenge Integrity

执行日期：2026-08-14（Asia/Shanghai）  
业务日：2026-08-14（北京时间 10:00 至次日 10:00）  
最终结论：`READY_FOR_PAID_BETA_PRODUCT_CONTENT`

## Root Cause

1. 官方赛事列表已经存在 71 条市场记录、59 个合并展示赛事和 35 个 canonical Match，但列表的稳定 `detailMatchId`（负数合并展示 ID）被分析链误当作数据库 Match ID，59 场全部触发 `AGGREGATED_MATCH_NOT_FOUND`，因此 V2/V3、日报和精选为 0。
2. 历史状态账本当日已使用 21 次、旧上限为 20，旧逻辑计算出 `remaining=-1` 并全局终止历史管线。一个预算状态异常阻断了所有本地重放。
3. AI 精选接口逐场重复构建整天官方赛事聚合，即使 V3 已缓存仍产生 N 次重查询，生产接口超过 30 秒。
4. 公开挑战只接受正式组合；没有正式组合时生成 0 投入 DRAFT。前端曲线又按固定 30 天强行对齐不完整资产数组，存在 `NaN` 风险。
5. Logo 数据已经有真实 provider 资产，但未统一验证、持久化和复用；恢复前真实展示槽为 94/142。

## Implemented

- 分析链统一使用 `aggregatedMatchId`；未匹配赛事使用 `-officialEntryId` 建立 BASIC 快照。
- `AnalysisCoverageBackfillService` 按场次独立捕获失败；单场失败不会让整天归零。
- V2 覆盖全部 59 个官方展示赛事，匹配的 34 场生成 V3 决策；scanned 定义为成功完成决策的赛事数，不等同于正式推荐数。
- 正式 A 级阈值保持：`FULL && score >= 75 && confidence >= 70 && completeness >= 75 && risk != HIGH`。
- 新增 `FORMAL / OBSERVATION / DAILY_CANDIDATE` 日榜层级；正式为 0 时按真实决策降级展示 3–5 场，不伪造正式结论。
- 组合新增 `FORMAL / OBSERVATION / RESEARCH` 资格；所有组合腿必须来自真实、赛前、体彩赔率快照。已有组合返回幂等结果。
- 公开挑战按 `FORMAL > OBSERVATION > RESEARCH` 选择当天最高可用层级；每天唯一计划、锁定快照、真实赔率、正数虚拟投入，且公开挑战完整展示选项。
- 挑战结算仍只接受真实已完赛/取消/延期结果；没有真实结果时保持待结算。
- 资产曲线只输出实际记录点；目标曲线保持完整；后端与前端 formatter 均拒绝非有限数，tooltip 以 `--` 代替非法值。
- 日历详情新增计划层级、虚拟投入、锁定赔率、结果、盈亏与余额。
- Logo resolver 只接受维护别名、已验证 alias、精确翻译、canonical 精确名或真实 provider ID；不使用模糊匹配，不生成假 Logo。真实 URL 经 HTTP/图片类型验证，确定坏链标记 `STALE`，临时网络错误保留未验证状态。
- 历史预算下限改为 0。预算耗尽时停止外部请求但继续数据库本地重放；身份/组合样本不足不再全局阻断。
- 日常 scheduler 默认复用分析快照；显式生产补全才强制刷新。AI 精选改为一次批量读取当天 V3，仅补算缺失赛事。

## Daily AI Funnel

| Stage | Count |
|---|---:|
| official entries | 71 |
| merged visible matches | 59 |
| canonical matches | 35 |
| real Sporttery market matches usable by combo engine | 12 |
| historical raw fixtures available | 68 |
| historical form snapshots generated | 138 |
| V1 | 12 |
| V2 | 59 |
| V3 / decisions | 34 |
| scannedMatches | 34 |
| FORMAL picks | 0 |
| OBSERVATION picks | 0 |
| DAILY_CANDIDATE displayed | 3 |

当前 35 个 canonical Match 的球队 ID 与历史原始数据 ID 没有形成双边交集，因此当天 59 场仍为 BASIC；系统如实降级展示，没有降低 FORMAL 阈值。

## Combo and Challenge

- 真实市场比赛：12
- 已发布组合：7
- 组合等级：7 `FORMAL`、0 `OBSERVATION`、0 `RESEARCH`
- 当天公开挑战计划：1（唯一约束与重复执行验证通过）
- 状态：`LOCKED`
- 计划层级：`FORMAL`
- 虚拟投入：25.00
- 组合腿：2
- 锁定组合赔率：2.9304
- 理论返还：73.26
- 真实资金：未使用
- `AUTO_EXECUTION`：`OFF`

## Team Logo

- visible matches：59
- team slots：142
- real logo slots：103
- fallback/pending slots：39
- coverage：72.54%（恢复前 66.20%，增加 9 个真实展示槽）
- `FAILED/STALE`：0
- missing teams：39 个槽均为 `TEAM_IDENTITY_UNRESOLVED`，没有 canonical team/provider team ID；没有“身份可解析但继续使用通用图标”的记录。

未解析球队保持 PENDING 是刻意的真实性边界。后续只有获得精确 provider 身份、维护别名或验证翻译后才会自动恢复真实 Logo。

## Pipeline

- businessDateUnified：PASS，所有生产步骤使用 2026-08-14 北京业务日。
- perMatchEligibility：PASS，59 场逐场推进，34 场进入 V3，其余保留 BASIC 与阻塞原因。
- historical scheduler：PASS，本地重放成功，0 次新增 provider 请求，138 个状态快照，2 个历史观察组合，自动执行 0。
- incrementalRefresh：PASS，调度默认读缓存，批量 V3 查询；生产脚本可显式强制刷新。
- AI picks live endpoint：HTTP 200，3.762 秒；`count=3`、`scannedMatches=34`。

## Canary Results

1. 真实赛事很多时 `scannedMatches > 0`：PASS（34）
2. FORMAL=0 时精选仍展示 3–5 场：PASS（3 DAILY_CANDIDATE）
3. 至少两场真实市场时组合不少于 1：PASS（12 场，7 组）
4. 每日挑战唯一锁定且虚拟投入大于 0：PASS
5. 挑战包含层级、比赛、玩法、选项、锁定赔率、组合赔率、投入和理论返还：PASS
6. 曲线与 tooltip 非有限数防护：PASS
7. 可解析 Logo 使用真实资产，未解析项明确阻塞：PASS
8. FORMAL 阈值未降低：PASS
9. 真实执行与自动支付开关关闭：PASS

构建：backend PASS；frontend Next.js production build PASS。  
数据库迁移：`20260814030000_phase8_3_4_daily_intelligence` PASS。  
Phase 8.3.4 canary：PASS。  
Phase 8.3.3 payment regression A–J：PASS。

## Payment Regression

- `PAYMENT_MODE=ALIPAY_MANUAL`
- `PAID_BETA_ENABLED=false`
- PRO_MONTHLY production QR：ACTIVE
- PRO_PLUS_MONTHLY production QR：ACTIVE
- Admin/manual confirmation/idempotency/issue blocking：PASS
- production QR protected：PASS
- `PAYMENT_API_ENABLED=false`
- `AUTO_PAYMENT_CONFIRM=false`
- `AUTO_EXECUTION=false`

## Decision

所有准入检查满足：日报有真实扫描与降级内容；正式阈值未改变；真实市场组合和唯一虚拟挑战计划已生成；挑战完整展示且不使用真实资金；图表无 NaN；真实 Logo 覆盖明显恢复且所有可解析身份均使用真实资产；业务日与调度链统一；支付无回归；自动执行关闭。

`READY_FOR_PAID_BETA_PRODUCT_CONTENT`
