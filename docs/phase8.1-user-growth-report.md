# Phase 8.1 Report

## Status

PASS

## Home

- 首页保留今日 AI 精选 Top 5，并新增热门赛事、登录用户收藏与关注、AI 观察计划、历史观察统计入口。
- `MatchPopularityService` 按浏览量 + 收藏量×3 + 关注量×4 排序，返回最多 5 场。
- 热门接口：`GET /api/popular-matches`。
- 我的关注直接读取兼容的 FavoriteMatch 与 MatchFollow 数据。
- 历史表现只展示观察总数、完成数和 AI 浏览统计，不展示收益承诺。

## Membership

- 新增一对一 `Membership`：id、userId、plan、status、expireAt、createdAt、updatedAt。
- plan：FREE / PRO；status：ACTIVE / EXPIRED。
- 迁移时将旧 User 会员字段写入新表，旧字段继续作为兼容回退。
- 会员中心展示当前状态和权益；支付按钮保持禁用并明确“支付尚未开放”。

## Permission

- 新增统一 `PermissionService.checkPermission`。
- FREE：赛事列表、基础赔率、基础 AI 摘要、AI 精选。
- PRO：完整 AI 分析、完整盘口趋势和高级历史分析。
- FREE 请求分析接口时返回基础摘要和锁定区块说明，不出现空白页。
- PRO 实测可返回完整 oddsTrend 和 teamComparison。
- 升级入口状态：暂未开放。

## User Events

- 新增 `UserEvent`：userId、eventType、targetId、createdAt。
- 支持 VIEW_MATCH、VIEW_AI_ANALYSIS、VIEW_AI_PICK、ADD_FAVORITE、FOLLOW_MATCH、VIEW_ODDS。
- 收藏和关注成功后自动记录对应事件；详情页记录 VIEW_MATCH。
- 写入接口：`POST /api/user/events`。

## Statistics

- 新增 `GET /api/user/events/statistics`。
- 返回 views、favorites、aiViews、oddsViews 与 topMatches。
- 真实登录测试：VIEW_MATCH 与 VIEW_AI_ANALYSIS 成功入库，3458 成为用户 Top Match。

## Verification

- Prisma 迁移：PASS。
- 后端构建：PASS。
- 前端 TypeScript 与生产构建：PASS。
- `npm run test:phase8.1`：PASS。
- FREE 权限限制：PASS。
- PRO 完整权限：PASS，测试后已恢复 FREE。
- 首页 AI 精选、热门、收藏关注、观察计划：PASS。
- 桌面端、移动端及会员中心视觉验收：PASS，无横向溢出。

## AUTO_EXECUTION

- 支付系统：未接入。
- 自动执行：未启用。
- 自动投注：未实现。
- 预测模型：未修改。

## Decision

PASS

## Post-release Fix

- 修复 FREE 基础分析响应缺少 `teamComparison` 时，详情页直接读取 `.home` 导致的运行时异常。
- 完整分析字段调整为可选类型，球队对比、盘口趋势、历史交锋均采用权限感知条件渲染。
- FREE 用户现在可正常看到基础评分、优势和风险，并看到“高级分析为 PRO 会员权益 / 升级暂未开放”提示。
- 回归脚本 `node scripts/verify-free-analysis-guard.mjs`：PASS，页面运行时错误为 0。
