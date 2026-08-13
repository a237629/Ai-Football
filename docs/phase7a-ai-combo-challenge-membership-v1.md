# Phase 7A：AI Analysis + 今日组合 + AI 挑战 + Membership V1

验收业务日：`2026-08-11`；验收时间统一以 UTC Instant 存储、北京时间展示。Phase 7A 全链路只读 PostgreSQL，新增 API-Football 请求 `0`，LLM 请求 `0`。

## 1. Sporttery Market Audit

当前业务日真实 `OddsLatestV2` 覆盖：HAD `0`、HHAD `0`、CRS `0`、TTG `0`、HAFU `0`。因此 Combo Engine 返回 `NO_VALID_COMBO`，未复制历史赔率、未制造玩法或组合。

## 2. FeatureSnapshot

新增 `MatchFeatureSnapshot`，冻结比赛、业务日、生成/开赛时间、积分、近期状态、H2H、伤停、体彩/海外/亚盘/大小球和市场变化，并保存完整度明细。

## 3. AnalysisSnapshot

新增 `MatchAnalysisSnapshot`，版本 `AI_ANALYSIS_V1`；保存概率、预期进球、0–5 比分矩阵、Top5、模型输出、市场概率、Edge、风险、完整度、置信度与评估结果，不覆盖旧快照。

## 4. Poisson

Poisson lambda 优先使用球队近况；缺球队样本时使用比赛生成前的真实 FINISHED 数据基线。本次为 GLOBAL 500 场：主场 `1.55`、客场 `1.242`，没有固定占位概率。

## 5. Score Matrix

生成主客队各 `0..5` 的 36 格矩阵并归一化，保留完整矩阵及 Top5 Correct Scores。

## 6. Match Winner Probability

由矩阵聚合 HOME/DRAW/AWAY；10 场 Canary 的概率和均为 `1`（Decimal 展示误差最大约 `0.000001`）。

## 7. Goal Probability

输出主客 0/1/2/3/4+、Over/Under 1.5/2.5/3.5、BTTS YES/NO。

## 8. Market Model

只读取 Bet365、Pinnacle、SBO、Betfair 的真实 PRE_MATCH MATCH_WINNER Latest；无市场数据时返回 unavailable，不生成市场概率。

## 9. Overround Removal

按 `1/odds` 计算原始概率，再以总和归一化；同时保留 overround 与博彩公司 consensus/dispersion。

## 10. Form

读取 `generatedAt` 前本地 FINISHED Match 最近 5 场，计算 W/D/L/GF/GA/avgGF/avgGA；样本小于 3 时 Form 模型不参与集成。

## 11. Strength

读取同联赛 Standing 的 pointsPerGame、goalDifferencePerGame、rankPercentile；不跨联赛比较绝对名次。

## 12. Ensemble

集中配置为 Market 40%、Poisson 30%、Form 15%、Strength 15%。

## 13. Dynamic Weight

缺失的模型分量从 ensemble 移除，剩余权重重新归一化；权重与分量进入 Analysis Snapshot。

## 14. Confidence

综合 Data Completeness 45%、Model Agreement 25%、Market Coverage 20%、Stale Risk 10%，不把最大概率冒充置信度。

## 15. Data Completeness

集中权重：体彩20、海外20、积分15、状态15、H2H5、伤停10、Lineup10、赔率历史5。Lineup 未接入自动为 0。本次真实数据较少，10 场为 `0–5`，UI 明确低完整度。

## 16. Edge

计算 `AI probability - normalized market probability`；没有有效市场概率时显示 `--`，不使用“稳赚/必胜”等表述。

## 17. Risk Flags

实现 LOW_DATA_COMPLETENESS、MODEL_DISAGREEMENT、LOW_MARKET_COVERAGE、STALE_ODDS、NO_STANDINGS、NO_FORM、AVAILABILITY_UNKNOWN、HIGH_MARKET_VOLATILITY。

## 18. AI Analysis UI

新增 `/ai-analysis`、`/ai-analysis/featured`、`/ai-analysis/model`；支持 Confidence、Edge、开赛时间、完整度排序。比赛详情新增 AI Tab，展示综合概率、预期进球、Top5、AI vs 市场、基本面、市场变化、完整度与风险。

## 19. ComboPlan

新增不可回写赔率的 `ComboPlan`，保存业务日、风险、类型、版本、总赔率、模型命中率、完整度、评分、生成/过期/锁定时间。

## 20. ComboLeg

每腿持有 Match、Analysis Snapshot、Sporttery Snapshot、市场、选择、line、官方赔率、模型/市场概率、Edge 与评分。

## 21. Risk Modes

支持 CONSERVATIVE `1.60–2.40`（最多2）、BALANCED `2.40–4.50`（最多3）、AGGRESSIVE `4.50–8.00`（最多2），页面为稳健/平衡/激进 Tab。

## 22. Combo Types

支持 TWO_LEG_STANDARD、TWO_LEG_MIXED、THREE_LEG_STANDARD；CRS 不参与 V1 自动组合。

## 23. Same-match Protection

候选组合检查 `Set(matchId)`；数据库另有 `@@unique([comboPlanId, matchId])` 双重保护。

## 24. Combo Score

按风险模式集中配置，综合概率、Edge、置信度/完整度/新鲜度质量及目标赔率适配；低质量冷门不能只为凑赔率入选。

## 25. Locked Sporttery Odds

生成时保存 `sportterySnapshotId`、`officialOdds`、`lockedAt`；当前赔率仅作为额外展示，不能回写发布赔率。

## 26. Theoretical Return

后端统一返回 totalOdds、`amount × totalOdds`、理论盈利和 `(totalOdds - 1) × 100%`。前端 ¥20/50/100/200 仅改变展示请求参数，不创建订单。

## 27. PUBLIC Challenge

已建立 PUBLIC/TEN_X：虚拟本金 `1000`、目标 `10000`、30天、高风险模拟标记，无收益承诺。

## 28. Personal Challenge

Pro+ 后端门禁与页面创建器已接入；支持本金 500/1000/3000/5000、7/14/30/60天、自定义目标倍数与三类风险。允许市场会与当前真实 Sporttery 覆盖求交集。

## 29. ChallengeDailyPlan

每日按 `[challengeId,businessDate]` 唯一；保存发布前资产、固定百分比虚拟仓位、锁定赔率、理论返还/盈利、版本、完整度和结算结果。

## 30. No Action

当前没有合法真实组合，公开挑战 Day 1 正确写入 `NO_ACTION`，virtualStake/return/profit 均为 `0`，资产保持 `1000`。

## 31. Virtual Bankroll

V1 仅 FIXED_PERCENT；公开挑战单方案 5%、每日最大 8%，没有 Martingale、追损、All In 或按目标距离加仓。

## 32. Settlement

HAD/HHAD 按 FINISHED Match 结算；TTG/HAFU Contract 未完整时返回 UNSUPPORTED_SETTLEMENT；POSTPONED/CANCELLED 为 VOID。

## 33. Review

结算生成 `ChallengeReview`，冻结结果、市场变化、预测与风险复盘，并记录 `noAutomaticModelAdjustment=true`。

## 34. Balance Curve

挑战页展示当前虚拟资产曲线与目标曲线；当前 Day 1 为 1000 的水平资产线。

## 35. Challenge Calendar

展示 30 日 WIN/LOSS/NO_ACTION/VOID/PENDING/UPCOMING 状态网格；当前第 1 日为 NO_ACTION。

## 36. Experiment

新增 `TradingExperiment` 与 Pro+ 门禁，记录用户、挑战/组合/分析/比赛、市场、选择、line、冻结赔率、虚拟仓位、状态和 P/L。

## 37. ROI

Summary 使用已结算实验的累计 P/L 除以累计虚拟投入；无样本时为 0，不伪造绩效。

## 38. Max Drawdown

按结算序列的运行峰值到当前资产差计算；挑战和实验 Summary 均返回。

## 39. Brier

仅在 FINISHED 且 `analysis.generatedAt < kickoff` 时计算三分类 Brier，并写入 evaluationJson。

## 40. LogLoss

同一合规结果快照计算 `-log(p_actual)`，使用下限防止 log(0)。

## 41. CLV

没有合规 FINAL_15M 时明确 `CLV_UNAVAILABLE_WITHOUT_FINAL_15M`，绝不使用赛后赔率。

## 42. FREE

公开接口后端限制为每天最多 1 场完整分析、最多 1 个稳健组合、公开挑战历史可见；当前挑战选择返回付费墙结构。

## 43. PRO

会员态接口开放全部分析、全部风险组合、公开挑战今日选择、赔率历史/市场变化。

## 44. PRO_PLUS

在 PRO 基础上开放个人挑战、Trading Lab、实验、复盘及 Brier/LogLoss/CLV 高级指标。

## 45. Paywall

`MembershipFeatureGateService` 统一判定，不由 React 自行授权。FREE 今日公开挑战 Selection 返回 `LOCKED_FOR_PRO`；昨天和历史具体方案保持公开。

## 46. Homepage Marketing

Dashboard 新增真实快照来源的 AI 精选、最佳真实 Combo 摘要、公开 30 日挑战；没有数据时使用诚实空态，不随机挑比赛。

## 47. Look-ahead Protection

10/10 样本通过 `capturedAt <= generatedAt < kickoff`。示例 Match 3015：feature.generatedAt `2026-08-11T05:25:08.427Z`，kickoff `2026-08-11T10:30:00.000Z`。历史结算样本赔率 capturedAt `2026-08-08T11:47:28.063Z`，kickoff `2026-08-08T12:00:00.000Z`。

## 48. API-Football Request Cost

分析、组合、挑战、页面与 Canary 新增 API-Football 请求均为 `0`；浏览器 Network 审计也为 `0`。

## 49. LLM Request Cost

LLM 请求 `0`；解释使用 deterministic template。

## 50. Phase 6 Protection

`DAILY_OFFICIAL_BOOTSTRAP_ENABLED=true` 保持；未修改 10:15，未清理 Bootstrap Cursor，未启用 AI Scheduler。后端最终已恢复 3001。

## 51. Desktop

1440×1000 实测 AI Analysis、Today Combo、AI Challenge、Experiment List、Membership 均通过，无运行时错误。截图：`docs/assets/phase7a-*-desktop.png`。

## 52. Mobile

390×844 同五页通过，`documentElement.scrollWidth <= innerWidth`；Combo Card、Challenge Header/曲线/日计划、AI Probability 无横向爆版。截图：`docs/assets/phase7a-*-mobile.png`。

## 53. Build

NestJS build PASS；Next.js 16 production build PASS（35/35 静态页生成）；Prisma migration 已 deploy，schema validate PASS。

## 54. TypeScript

Backend `tsc --noEmit` PASS；Frontend `tsc --noEmit` PASS。

## 55. 最终结论

10 场真实本地分析可运行且无 Mock/LLM；Snapshot、Look-ahead、同场保护、赔率锁定、NO_ACTION、虚拟资金、幂等结算、会员门禁、首页模块、成本和 Phase 6 保护均通过。当前业务日没有真实 Sporttery Latest，因此“0 组合”是唯一合规结果，不能作为失败而强造组合。

最终状态：`PHASE7A_AI_COMBO_CHALLENGE_PASS`

## Canary 证据

- Analysis：10 requested / 10 eligible / 10 created；概率和≈1；Look-ahead 10/10。
- Combo：candidateLegs 0，三种模式均 0，status `NO_VALID_COMBO`。
- Challenge：PUBLIC TEN_X id=1；Day 1 `NO_ACTION`；资产 1000。
- Settlement：真实历史 SPORTTERY_HAD experiment id=2；第一次 LOSS/P&L -20；第二次 settled=0；资产结果不变，幂等。
- UI Network：`/ai-analysis/me/today`、`/trading-lab/me/combos/today`、`/trading-lab/me/challenges/public`、`/trading-lab/me/experiments`、`/membership`；external API-Football=0；runtimeErrors=[]。

## 主要修改文件

- `backend/prisma/schema.prisma`
- `backend/prisma/migrations/20260811043903_phase7a_ai_combo_challenge_membership_v1/migration.sql`
- `backend/src/modules/phase7a/*`
- `backend/src/app.module.ts`
- `backend/src/auth/auth.service.ts`
- `backend/scripts/audit-phase7a-market-coverage.cjs`
- `backend/scripts/verify-phase7a-v1.ts`
- `frontend/src/services/phase7a.ts`
- `frontend/src/components/phase7a/Phase7aPages.tsx`
- `frontend/src/components/match-detail/MatchAIAnalysis.tsx`
- `frontend/src/components/match-detail/DetailTabs.tsx`
- `frontend/src/components/match-detail/MatchDetailPage.tsx`
- `frontend/src/components/dashboard/Phase7aDashboard.tsx`
- `frontend/src/components/dashboard/Dashboard.tsx`
- `frontend/src/config/menu.ts`
- `frontend/src/app/(system)/ai-analysis/*`
- `frontend/src/app/(system)/trading-lab/*`
- `frontend/src/app/(system)/membership/page.tsx`
- `scripts/verify-phase7a-ui.cjs`
