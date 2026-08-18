export const PHASE7A = {
  featureVersion: "MATCH_FEATURE_V2",
  previousFeatureVersion: "MATCH_FEATURE_V1",
  analysisVersion: "AI_ANALYSIS_V1",
  comboVersion: "COMBO_ENGINE_V1",
  reviewVersion: "CHALLENGE_REVIEW_V1",
  ensembleWeights: { market: 0.4, poisson: 0.3, form: 0.15, strength: 0.15 },
  completenessWeights: { sporttery: 20, bookmaker: 20, standings: 15, form: 15, h2h: 5, availability: 10, lineup: 10, oddsHistory: 5 },
  featured: { minimumCompleteness: 70, minimumConfidence: 60 },
  combo: {
    minimumCompleteness: 70,
    minimumConfidence: 60,
    riskModes: {
      CONSERVATIVE: { minOdds: 1.6, maxOdds: 2.4, maxPlans: 2, probabilityWeight: 0.35, edgeWeight: 0.1, qualityWeight: 0.35, fitWeight: 0.2 },
      BALANCED: { minOdds: 2.4, maxOdds: 4.5, maxPlans: 3, probabilityWeight: 0.25, edgeWeight: 0.25, qualityWeight: 0.25, fitWeight: 0.25 },
      AGGRESSIVE: { minOdds: 4.5, maxOdds: 8, maxPlans: 2, probabilityWeight: 0.15, edgeWeight: 0.3, qualityWeight: 0.2, fitWeight: 0.35 },
    },
  },
  challenge: { publishCutoffMinutes: 30, balancedFallbackToConservative: true },
  supportedSportteryMarkets: ["SPORTTERY_HAD", "SPORTTERY_HHAD", "SPORTTERY_TTG", "SPORTTERY_HAFU"],
  bookmakerNames: ["Bet365", "Pinnacle", "SBO", "Betfair"],
} as const;

export const DISCLAIMER = "AI分析与模拟实验仅用于数据研究和娱乐参考，虚拟金额不代表真实收益，不提供投注平台或代购服务。";
