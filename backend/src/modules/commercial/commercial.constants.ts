export const PLAN_ORDER = { FREE: 0, PRO: 1, PRO_PLUS: 2 } as const;
export type MembershipPlan = keyof typeof PLAN_ORDER;
export const PLAN_ENTITLEMENTS = {
  FREE: ["BASIC_MATCH_VIEW", "BASIC_ODDS_VIEW", "AI_BASIC_ANALYSIS", "LIMITED_AI_ANALYSIS", "LIMITED_AI_REVIEW"],
  PRO: ["AI_DEEP_ANALYSIS", "UNLIMITED_AI_ANALYSIS", "AI_PICKS_FULL", "AI_REVIEW_FULL", "ADVANCED_ODDS_TREND", "ADVANCED_HISTORY", "FULL_TEAM_COMPARISON", "FULL_OBSERVATION_VIEW"],
  PRO_PLUS: ["AI_CHALLENGE", "PERSONAL_CHALLENGE", "ADVANCED_COMBO", "STRATEGY_REVIEW", "EXPERIMENT_HISTORY", "ADVANCED_RISK_METRICS", "ADVANCED_HISTORICAL_METRICS", "FULL_OBSERVATION_POOL", "CHALLENGE_ASSET_CURVE"],
} as const;
export type Entitlement = typeof PLAN_ENTITLEMENTS[keyof typeof PLAN_ENTITLEMENTS][number];
export const PRODUCT_DEFINITIONS = [
  { code: "FREE", plan: "FREE", displayName: "免费版", positioning: "查看基础赛事、赔率和有限 AI 分析", amount: 0, currency: "CNY", billingPeriod: "NONE", sortOrder: 0 },
  { code: "PRO_MONTHLY", plan: "PRO", displayName: "PRO 月度", positioning: "专业赛事分析会员，适合每天查看大量赛事分析", amount: 9900, currency: "CNY", billingPeriod: "MONTH", sortOrder: 10 },
  { code: "PRO_YEARLY", plan: "PRO", displayName: "PRO 年度", positioning: "专业赛事分析会员，适合每天查看大量赛事分析", amount: 99900, currency: "CNY", billingPeriod: "YEAR", sortOrder: 11 },
  { code: "PRO_PLUS_MONTHLY", plan: "PRO_PLUS", displayName: "PRO+ 月度", positioning: "决策实验室，解锁挑战、组合、策略复盘与完整观察体系", amount: 19900, currency: "CNY", billingPeriod: "MONTH", sortOrder: 20 },
  { code: "PRO_PLUS_YEARLY", plan: "PRO_PLUS", displayName: "PRO+ 年度", positioning: "决策实验室，解锁挑战、组合、策略复盘与完整观察体系", amount: 209900, currency: "CNY", billingPeriod: "YEAR", sortOrder: 21 },
] as const;
export function entitlementsFor(plan: MembershipPlan) { return Object.entries(PLAN_ORDER).filter(([, rank]) => rank <= PLAN_ORDER[plan]).flatMap(([key]) => [...PLAN_ENTITLEMENTS[key as MembershipPlan]]); }
