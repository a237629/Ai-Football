# Phase 7F.5 Report

## Status

PASS

## AI Decision Layer

- 新增 `AIDecisionService`，输入统一使用 `aggregatedMatchId`。
- 只读取既有 AI Analysis v2、Historical Form v1、真实赔率趋势、Risk Result 与 Observation Status。
- 新增 `GET /api/matches/{aggregatedMatchId}/decision`。
- 返回方向、可信度、摘要、支持因素、风险因素及观察计划。
- 决策文案经过禁词验收，不包含“必赢”“稳赚”“保证盈利”。
- 巴黎圣日尔曼 vs 阿斯顿维拉：观点为“偏向主队方向”，可信度 77/100。

## Recommendation Grade

- 等级范围：A / B / C。
- A：指数、可信度及完整度较高，且风险不是高风险。
- B：存在有效信号，但仍有明显风险或缺失信息。
- C：数据支持不足，建议继续观察。
- 测试比赛结果：B。

## AI Score

- 新增 AI 综合指数，范围 0-100。
- 由可信度 40%、数据完整度 25%、既有风险等级 20%、历史样本稳定度 15% 组成。
- 该指数明确标记为决策信息完整度指数，不是预测胜率。
- 测试比赛结果：74。

## Favorite

- 沿用 `FavoriteMatch` 表并将应用层字段明确为 `aggregatedMatchId`，物理列保持 `matchId`，无破坏性数据迁移。
- 新增兼容接口：
  - `POST /api/favorite/match`
  - `GET /api/favorite/matches`
- 真实登录测试：收藏成功，列表可返回聚合比赛 3458。

## Follow

- `MatchFollow` 新增：比赛开始提醒、赔率变化提醒、AI 分析更新提醒。
- 数据库迁移已应用。
- 三类偏好均可保存；`deliveryEnabled=false`，本阶段不发送任何消息。

## AI Picks

- 新增 `GET /api/ai-picks/today`。
- 每日从聚合赛事生成并按 AI 综合指数降序返回最多 5 场。
- 首页新增 AI 精选卡片，展示比赛、AI 等级、综合指数、可信度和一句话观点。
- 验收：返回 5 场，排序正确。

## Cache

- 继续使用 `MatchAnalysisDetailSnapshot`。
- 版本：`analysis-v3`。
- Key：`aggregatedMatchId:businessDate:analysis-v3`。
- 重复请求测试命中缓存。
- `analysis-v1` 与 `analysis-v2` 保留。

## Verification

- 数据库迁移：PASS。
- 后端构建：PASS。
- 前端 TypeScript 与生产构建：PASS。
- `npm run test:phase7f5`：PASS。
- 详情页桌面端、移动端与首页视觉验收：PASS，无横向溢出。
- 截图：`docs/assets/phase7f5/detail.png`、`detail-mobile.png`、`dashboard.png`。

## AUTO_EXECUTION

- 自动下注：未实现。
- AUTO_EXECUTION：false。
- 消息提醒投递：未开启。
- 未修改预测模型、Historical Form v1、Risk Model 或 Combo Evaluation。

## Decision

PASS
