import { http } from "@/services/http";

export type AnalysisSnapshot = {
  id: string; matchId: number; analysisVersion: string; generatedAt: string; kickoff: string;
  match: { league: string; home: { id: number; name: string; logo: string | null }; away: { id: number; name: string; logo: string | null }; status: string; kickoff: string };
  probabilities: { home: number; draw: number; away: number };
  predictedGoals: { home: number; away: number };
  topScores: Array<{ score: string; probability: number }>;
  goalProbabilities: { totals: { over25: number; under25: number }; btts: { yes: number; no: number } };
  riskFlags: string[]; dataCompleteness: number; confidence: number;
  edge: { home: number; draw: number; away: number } | null;
  market: { bookmaker?: { consensus?: { home: number; draw: number; away: number } | null }; sporttery?: { probabilities?: { home: number; draw: number; away: number } | null } };
  models: { scoringBaseline?: { scope: string; sample: number; homeGoalsPerMatch: number; awayGoalsPerMatch: number }; ensemble?: { weights?: Record<string, number> } };
  dataCompletenessBreakdown: { available?: Record<string, boolean>; values?: Record<string, number>; lineupStatus?: string };
  features: { standings?: unknown; recentForm?: { home?: { sample?: number }; away?: { sample?: number } }; availability?: { total?: number; knownInjury?: number; knownSuspension?: number; unknown?: number; items?: Array<{ teamId: number; player: string; type: "INJURY" | "SUSPENSION" | "UNKNOWN"; reason: string | null; capturedAt: string }> }; marketMovement?: { historyCount?: number; volatility?: number } };
  summary: { explanation?: string }; lookAhead: { valid: boolean }; evaluation?: unknown;
};

export type MatchAnalysisDetail = {
  matchId: number; aggregatedMatchId: number; businessDate: string; analysisVersion: string; snapshotId: string; createdAt: string;
  cache: { hit: boolean; key: string }; status: "READY" | "WAITING_FOR_DATA"; message: string | null; autoExecution: false;
  score: { home: number | null; away: number | null; overall: number | null; status: string }; historicalScore: number | null;
  historicalForm: { available: boolean; home: FormAnalysisSide; away: FormAnalysisSide };
  odds: { source: "JC" | "BD" | null; available: boolean; markets: Array<{ marketKey: string; label: string; lineValue: number | null; direction: string; opening: Array<{ selectionKey: string; odds: number | null }>; current: Array<{ selectionKey: string; odds: number | null }> }> };
  riskLevel: "LOW" | "MEDIUM" | "HIGH" | "UNKNOWN"; opportunities: Array<{ type: "ADVANTAGE" | "RISK" | "INFO"; text: string }>;
  observation: { tier: string | null; comboId: string; status: string } | null;
  advantages: string[]; risks: string[];
  oddsTrend?: { available: boolean; source: "JC" | "BD" | null; summary: string; markets: Array<{ marketKey: string; sampleCount: number; singlePoint: boolean; summary: string; selections: Array<{ selectionKey: string; initial: number | null; current: number | null; delta: number | null; direction: "UP" | "DOWN" | "STABLE" }> }> };
  teamComparison?: { home: ComparisonSide; away: ComparisonSide; difference: string };
  headToHead?: { available: boolean; sample: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; message: string | null };
  confidence: { score: number; max: 100; label: string; predictionProbability: false; breakdown: { dataCompleteness: number; historicalSample: number; oddsInformation: number; other: number; h2hSample: number } };
  access?: { permission:string;allowed:boolean;plan:"FREE"|"PRO";status:string;requiredPlan:string|null;upgradeAvailable:boolean;message:string|null };
  lockedSections?: string[];
};
export type OddsTrendMarket = NonNullable<MatchAnalysisDetail["oddsTrend"]>["markets"][number];
export type MatchDecision = { matchId:number;aggregatedMatchId:number;businessDate:string;analysisVersion:string;grade:"A"|"B"|"C";score:number;direction:string;confidence:number;summary:string;reasons:string[];risks:string[];observation:{tier:string|null;comboId:string;status:string}|null;components:{confidence:number;dataCompleteness:number;riskControl:number;historicalStability:number};probability:false;autoExecution:false;cache:{hit:boolean;key:string} };
export type AIPick = {matchId:number;league:string;home:string;away:string;kickoffTimeBeijing:string;displayCode:string;grade:"A"|"B"|"C";score:number;confidence:number;dataCompleteness?:number;riskLevel?:string;direction:string;summary:string;level?:"FORMAL"|"OBSERVATION"|"DAILY_CANDIDATE";reasons?:string[];risks?:string[];whyNotFormal?:string|null};
export type AIPicks = { businessDate:string;count:number;autoExecution:false;formalPicks?:AIPick[];observationPicks?:AIPick[];dailyCandidatePicks?:AIPick[];summary?:{officialMatches:number;analyzableMatches:number;scannedMatches?:number;failedMatches?:number;formalCount:number;observationCount:number;dailyCandidateCount?:number};nextRefreshAt?:string;data:AIPick[] };
type FormAnalysisSide = { teamId: number; name: string; windows: Array<{ windowSize: number; matches: number; won: number; drawn: number; lost: number; goalsFor: number; goalsAgainst: number; trend: string; source: string | null }> };
export type ComparisonSide = { matches: number; won: number; drawn: number; lost: number; winRate: number | null; goalsFor: number; goalsAgainst: number };

export type ComboPlan = {
  id: string; qualification: "FORMAL" | "OBSERVATION" | "RESEARCH"; riskMode: string; comboType: string; comboVersion: string; generatedAt: string; expiresAt: string; lockedAt: string | null; status: string;
  totalOdds: number; modelHitProbability: number; dataCompleteness: number; confidence: number; comboScore: number;
  legs: Array<{ id: string; officialCode?: string | null; lotteryCode?:string|null; matchId: number; aggregatedMatchId?:string|null;officialEntryId?:number|null;homeTeamNameZh?:string|null;awayTeamNameZh?:string|null;displayMatchName?:string|null;leagueNameZh?:string|null;kickoffTime?:string|null;marketLabel?:string;selectionLabel?:string;odds?:number;tier?:string;homeTeamLogo?:string|null;awayTeamLogo?:string|null; match?: { league: string; home: string; away: string; kickoff: string }; marketType: string; selection: string; lineKey: string | null; lineValue: number | null; officialOdds: number; currentOdds?: number | null; oddsMovement?: number | null; modelProbability: number | null; marketProbability: number | null; edge: number | null; result: string | null }>;
  virtualExample: { amount: number; theoreticalReturn: number; theoreticalProfit: number; theoreticalRoiPercent: number };
  publicChallengeEligible: boolean; notice?: string; paywall?: { requiredTier: string; cta: string } | null;
};

export type TodayCombos = { status: "FORMAL_AVAILABLE" | "OBSERVATION_ONLY" | "RESEARCH_ONLY" | "NO_PLAN"; count: number; totalAvailable: number; access: "FREE" | "ALL"; marketAvailability: Record<string, number>; officialPlans: ComboPlan[]; formalPlans?: ComboPlan[]; observationPlans: ComboPlan[]; researchPlans?: ComboPlan[]; data: ComboPlan[]; disclaimer: string };

export type Challenge = {
  status?: string; id?: string; name?: string; highRiskSimulation?: boolean; virtualOnly?: boolean; day?: number; durationDays?: number;
  businessDate?: string; startBusinessDate?: string; noFormalPlanReason?: string | null; observationPlan?: ComboPlan | null;
  initialBalance?: number; currentBalance?: number; targetBalance?: number; progress?: number; cumulativeProfitLoss?: number; roi?: number; maxDrawdown?: number; winRate?: number;
  today?: { status: string; planLevel?: "FORMAL"|"OBSERVATION"|"RESEARCH"|"NONE"; virtualOnly?: boolean; virtualStake: number; lockedTotalOdds: number | null; theoreticalReturn: number; theoreticalProfit?:number; combo: ComboPlan | null } | null;
  yesterday?: { status: string; profitLoss: number | null } | null;
  calendar?: Array<{ day?: number; date: string; status: string;planLevel?:string;virtualStake?:number;lockedTotalOdds?:number|null;theoreticalReturn?:number;result?:string|null;profitLoss?:number|null;balanceAfter?:number|null;detail?:{combo:ComboPlan|null}|null }>; balanceCurve?: Array<{ date: string; balance: number }>; targetCurve?: Array<{ day: number; balance: number }>; disclaimer?: string;
};

export type MembershipTier = { plan:"FREE"|"PRO"|"PRO_PLUS";displayName:string;positioning:string;monthly:number;yearly:number;monthlyProductCode:string;yearlyProductCode:string;yearlySavings:number;features:readonly string[] };
export type MembershipCatalog = { products:Array<{code:string;plan:string;displayName:string;amount:number;price:number;currency:string;billingPeriod:string;savings:number;purchaseEnabled:boolean}>;tiers:Record<"FREE"|"PRO"|"PRO_PLUS",MembershipTier>;paymentEnabled:boolean;sandboxPaymentEnabled:boolean;paymentMode:"SANDBOX"|"ALIPAY_MANUAL";disclaimer:string };
export type PersonalChallengeSummary = { id: string; name: string; initialBalance: number; currentBalance: number; cumulativeProfitLoss: number; roi: number; day: number; durationDays: number; todayStatus: string };
export type MembershipOverview = { tier: "FREE" | "PRO" | "PRO_PLUS"; startedAt: string | null; expiresAt: string | null; daysRemaining: number | null; entitlements: Record<string, boolean>; personalChallenge: PersonalChallengeSummary | null };
export type CommercialSubscription = { id:string;plan:"PRO"|"PRO_PLUS";status:string;productCode:string|null;currentPeriodStart:string;currentPeriodEnd:string;cancelAtPeriodEnd:boolean;cancelledAt:string|null;sourcePaymentProvider:string };
export type CommercialOrder = { orderNo:string;productCode:string;amount:number;price:number;currency:string;status:string;commercialAction:string;createdAt:string;paidAt:string|null;refundedAt:string|null };
export type CommercialOverview = { plan:"FREE"|"PRO"|"PRO_PLUS";entitlements:Record<string,boolean>;subscription:CommercialSubscription|null;paymentMode:string };
export type ProductSummary = { combo: TodayCombos; publicChallenge: Challenge; userChallenge: PersonalChallengeSummary | null; membership: MembershipOverview };

function authenticated() { return typeof window !== "undefined" && Boolean(window.localStorage.getItem("football-lab-token")); }
export async function getTodayAnalysis(featured = false) { const base = authenticated() ? "/ai-analysis/me" : "/ai-analysis"; const { data } = await http.get<{ status: string; count: number; totalAvailable?: number; data: AnalysisSnapshot[] }>(`${base}/${featured ? "featured" : "today"}`); return data; }
export async function getMatchAnalysis(matchId: string) { const suffix = authenticated() ? "member/latest" : "latest"; const { data } = await http.get<AnalysisSnapshot>(`/matches/${matchId}/analysis/${suffix}`); return data; }
export async function getMatchAnalysisDetail(aggregatedMatchId: string | number, consume = false) { const { data } = await http.get<MatchAnalysisDetail>(`/api/matches/${aggregatedMatchId}/analysis`, { params: consume ? { consume: "true" } : undefined }); return data; }
export async function getMatchDecision(aggregatedMatchId:string|number){const{data}=await http.get<MatchDecision>(`/api/matches/${aggregatedMatchId}/decision`);return data;}
export async function getAIPicks(){const{data}=await http.get<AIPicks>("/api/ai-picks/today");return data;}
export async function getTodayCombos(amount = 100) { const endpoint = authenticated() ? "/trading-lab/me/combos/today" : "/trading-lab/combos/today"; const { data } = await http.get<TodayCombos>(endpoint, { params: { amount } }); return data; }
export async function getPublicChallenge() { const endpoint = authenticated() ? "/trading-lab/me/challenges/public" : "/trading-lab/challenges/public"; const { data } = await http.get<Challenge>(endpoint); return data; }
export async function getTradingSummary() { const { data } = await http.get<Record<string, number | string | object>>("/trading-lab/summary"); return data; }
export async function getExperiments() { const { data } = await http.get<{ count: number; data: Array<Record<string, unknown>> }>("/trading-lab/me/experiments"); return data; }
export async function getMembership() { const { data } = await http.get<MembershipCatalog>("/membership"); return data; }
export async function createSubscriptionOrder(productCode:string){const{data}=await http.post<{orderNo:string;amount:number;price:number;status:string}>("/api/subscriptions/orders",{productCode});return data;}
export async function sandboxPaySubscription(orderNo:string){const{data}=await http.post<{membership:{plan:"FREE"|"PRO"|"PRO_PLUS"};upgrade:{previousPlan:string;newPlan:string}}>(`/api/subscriptions/orders/${orderNo}/sandbox-pay`,{});return data;}
export async function getCommercialOverview(){const{data}=await http.get<CommercialOverview>("/api/subscription/me");return data;}
export async function getSubscriptionOrders(){const{data}=await http.get<CommercialOrder[]>("/api/subscription/orders");return data;}
export async function cancelSubscription(){const{data}=await http.post<CommercialSubscription>("/api/subscription/cancel",{});return data;}
export async function resumeSubscription(){const{data}=await http.post<CommercialSubscription>("/api/subscription/resume",{});return data;}
export async function getMembershipOverview() { if (!authenticated()) return { tier: "FREE", startedAt: null, expiresAt: null, daysRemaining: null, entitlements: { TODAY_MATCHES: true, BASIC_ODDS: true, ONE_DAILY_FULL_ANALYSIS: true, ONE_CONSERVATIVE_COMBO: true, PUBLIC_CHALLENGE_HISTORY: true }, personalChallenge: null } satisfies MembershipOverview; const { data } = await http.get<MembershipOverview>("/membership/overview"); return data; }
export async function getProductSummary() { const endpoint = authenticated() ? "/dashboard/me/product-summary" : "/dashboard/product-summary"; const { data } = await http.get<ProductSummary>(endpoint); return data; }
export async function createPersonalChallenge(input: { initialBalance: number; durationDays: number; targetMultiple: number; riskMode: string; allowedMarkets: string[] }) { const { data } = await http.post<{ status: string; challengeId: string }>("/trading-lab/me/challenges", input); return data; }
