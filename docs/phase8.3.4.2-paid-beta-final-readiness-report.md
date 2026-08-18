# Phase 8.3.4.2 Paid Beta Final Readiness Report

## Final Decision

`READY_TO_ENABLE_SMALL_SCALE_PAID_BETA`

本结论表示系统已具备“小规模、人工选择 cohort、人工支付宝确认”的开启条件，不表示已上线。本次交付结束时：

- `PAYMENT_MODE=ALIPAY_MANUAL`
- `PAID_BETA_ENABLED=false`
- `AUTO_EXECUTION=false`
- Open API / 自动确认关闭

## 1. Daily AI Metric Contract

根因确认：旧 `scannedMatches=17` 使用一次 `Promise.allSettled` 的即时成功数，而 canonical 与权威 V3 均为 18；一次读取失败造成了口径漂移。现已由 `DailyPipelineMetricsService` 统一定义并供 AI Picks、AI Analysis、Featured、Daily Report 与 Admin Readiness 使用：

| 指标 | 定义 | 2026-08-17 |
| --- | --- | ---: |
| visibleMatches | Today 页面展示的去重赛事 | 31 |
| canonicalMatches | 已绑定 canonical Match | 18 |
| analyzedMatches | canonical 中存在 V2 | 18 |
| decisionReadyMatches | canonical 中存在权威 V3 tier | 18 |
| featuredMatches | Featured 最大展示数 | 5 |
| scannedMatches | 等于 decisionReadyMatches | 18 |

逐场 trace 共 18 条：V2 18/18、V3 18/18、scannedIncluded 18/18、exclusionReason 全部为空。即时请求失败另记为 `runtimeFailedMatches`，不再污染业务扫描口径。

## 2. Historical Data Health

- canonical teams：36
- 已验证 provider identity：36
- 有真实历史 raw：26；无 raw：10；覆盖率 72.22%
- canonical matches：双方有历史 11；单方 4；双方无 3
- canonical V2 analysis level：BASIC 8；PARTIAL 10；FULL 0
- Provider budget：20/20，剩余 0
- Health：`DEGRADED`
- 解释：provider budget 已耗尽，但数据库本地回放、V2/V3 决策和产品展示继续，因此不阻塞小规模 Beta。

次日采集顺序已固定为：当前 canonical 球队 → 双方缺失赛事 → 单方缺失赛事 → 本地历史样本最少球队。

## 3. Three Verified-Unresolved Identities

只保留强证据映射；本轮没有足以安全落库的 provider fixture + provider team 双重证据，因此三项均保持 `VERIFIED_UNRESOLVED`，不伪造 Logo：

| 官方球队 | 官方条目 | 联赛 / 开球 | side / 对手 | canonical/provider 候选与证据 | 结论 |
| --- | --- | --- | --- | --- | --- |
| RFC列日 | 5412 | 比乙 / 2026-08-18 01:55 CST | HOME / 布瑞恩斯 | 精确名称候选 `Liège`（team 11206），无已验证 provider ID，无同时间 provider fixture | VERIFIED_UNRESOLVED |
| 布瑞恩斯 | 5412 | 比乙 / 2026-08-18 01:55 CST | AWAY / RFC列日 | 候选 `SK Beveren`、`Beerschot VA`、`Bryne`；其中 Bryne 的已验证中文别名是“布莱尼”且属挪威证据，不能套用 | VERIFIED_UNRESOLVED |
| 帕丘卡 | 5427 | 墨超 / 2026-08-18 06:00 CST | HOME / 普埃布拉 | 精确名称候选 `CF Pachuca`（team 7804），无已验证 provider ID，无同时间 provider fixture | VERIFIED_UNRESOLVED |

## 4. Logo Health

- slots：72
- REAL：69
- fallback：3
- coverage：95.83%
- wrong logo：0
- 回归基线：51 REAL / 21 fallback → 69 REAL / 3 fallback
- 未发生无依据 REAL 降级或错误映射；三项 fallback 原因均为 `TEAM_IDENTITY_UNRESOLVED`。

## 5. Tier and Challenge Integrity

- 权威决策：FORMAL 0、OBSERVATION 9、DAILY_CANDIDATE 9
- 组合 15–21：全部 `RESEARCH`，0 个 tier invariant violation
- Challenge daily plan 6：`RESEARCH`，与 combo 17 一致；选项未改；虚拟 stake 25；赔率 3.7446
- 正式级冻结阈值未改变；会员层级不能提升内容层级；content gate 通过。

## 6. Payment, Cohort and QR Safety

- cohort 模型：NORMAL / PAID_BETA / INTERNAL_TEST；不自动选人
- 当前数量：NORMAL 24、PAID_BETA 0、INTERNAL_TEST 7
- 总开关为 false 时，NORMAL 与 PAID_BETA 的真实下单均被拦截；INTERNAL_TEST 只取测试码
- 开关为 true 的代码路径已由 Beta gate canary 验证，但最终未修改真实环境开关
- 正常用户 Admin API 403；Admin 操作受数据库角色校验
- 金额篡改失败；Sandbox 支付在 ALIPAY_MANUAL 模式禁用；Open API/自动确认关闭
- 生产二维码前后快照完全一致：PRO 月付唯一 ACTIVE 为 id 24（9900 分），PRO+ 月付唯一 ACTIVE 为 id 23（19900 分）；图片 URL 非空
- Phase 8.3.3 canary A–J 全部通过，包括 PENDING/WAITING 复用、过期、无提前权益、金额不符阻塞、确认幂等、生产 QR 保护。

## 7. Admin Readiness

Dashboard 与 `/admin/analytics` 已展示：支付模式、Beta 开关、cohort 数量、QR、Daily AI、Historical、Logo、Tier、Challenge。

最终 Readiness：`READY`。

Advisories：

- `HISTORICAL_COVERAGE_DEGRADED_LOCAL_REPLAY_CONTINUES`
- `3_VERIFIED_LOGO_FALLBACKS`
- `PAID_BETA_SWITCH_SAFELY_DISABLED`

Blockers：0。

## 8. Browser Regression

真实 Chrome 共验证 25 个页面：主页、Today、AI Analysis、Featured、Combos、Challenges、Experiments、Reviews、Membership、Profile、Admin、Admin Users、Pending Payments、QR Codes、Admin Analytics，以及 10 个真实 canonical 比赛详情。

- HTTP 200：25/25
- blocking console error：0
- hydration crash：0
- NaN / undefined：0
- favicon 404：0
- ECharts `<circle r=undefined>`：0（通过补齐等长 null 序列消除）
- Sandbox 支付文案泄漏：0
- entitlement gate 的预期 403：2（Experiments / Reviews，UI 正常降级，不是阻塞错误）
- 截图：`screenshots/phase8.3.4.2/`

## 9. Build and Regression Matrix

- Prisma Client generate：PASS（停止占用 DLL 的旧后端后成功）
- Backend build / TypeScript：PASS
- Frontend production build / TypeScript：PASS，包含 `/admin/analytics` 与 `/icon.svg`
- Phase 8.3.3 Beta Hardening：PASS
- Phase 8.3.4 Daily AI：PASS
- Phase 8.3.4.1 consistency：PASS
- Phase 8.3.4.2 readiness canary：PASS
- Phase 8.3.4.2 Chrome：PASS

操作手册见 `docs/paid-beta-operator-runbook.md`。后端已用新构建重新启动，最终仍处于安全关闭状态。
