import { BadRequestException, Body, Controller, ForbiddenException, Get, Param, ParseIntPipe, Post, Query, Req, UseGuards } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";
import { AnalysisV1Service } from "./analysis-v1.service";
import { ComboEngineV1Service } from "./combo-engine-v1.service";
import { MembershipFeatureGateService } from "./membership-feature-gate.service";
import { TradingLabV1Service } from "./trading-lab-v1.service";
import { Phase7ReadinessService } from "./phase7-readiness.service";
import { HistoricalFormBackfillService } from "./historical-form-backfill.service";
import { MatchAnalysisDetailService } from "./match-analysis-detail.service";
import { AIDecisionService } from "./ai-decision.service";
import { OptionalJwtGuard } from "../../auth/optional-jwt.guard";
import { PermissionService } from "../user-growth/permission.service";
import { RetentionService } from "../user-growth/retention.service";
import { DailyAIReportService } from "./daily-ai-report.service";
import { AIReviewService } from "./ai-review.service";
import { SubscriptionProductService } from "../commercial/subscription-product.service";

type AuthenticatedRequest = { user: { userId: number; role: string } };

@Controller("api/matches")
export class MatchAnalysisDetailController {
  constructor(private readonly detail: MatchAnalysisDetailService, private readonly decision: AIDecisionService, private readonly permissions:PermissionService, private readonly retention:RetentionService) {}
  @Get(":aggregatedMatchId/analysis") @UseGuards(OptionalJwtGuard) async analysis(@Req()req:{user?:{userId:number}|null},@Param("aggregatedMatchId", ParseIntPipe) aggregatedMatchId: number,@Query("consume")consume?:string) { const data=await this.detail.get(aggregatedMatchId),userId=req.user?.userId,permission=await this.permissions.checkPermission(userId,"AI_ADVANCED_ANALYSIS");let quota=null,allowed=permission.allowed;if(userId&&consume==="true"&&!allowed){quota=await this.retention.consume(userId,"ANALYSIS");allowed=quota.allowed;}if(userId&&consume==="true"&&allowed){await this.retention.recordHistory(userId,aggregatedMatchId,"VIEW_ANALYSIS");await this.retention.completeTask(userId,"VIEW_ANALYSIS");}const access={...permission,allowed,quota};if(allowed)return{...data,access};return{matchId:data.matchId,aggregatedMatchId:data.aggregatedMatchId,businessDate:data.businessDate,score:data.score,riskLevel:data.riskLevel,confidence:data.confidence,advantages:data.advantages.slice(0,2),risks:data.risks.slice(0,2),observation:data.observation,status:data.status,message:data.message,autoExecution:false,access,lockedSections:["完整盘口趋势","高级历史分析","完整球队对比"]}; }
  @Get(":aggregatedMatchId/decision") getDecision(@Param("aggregatedMatchId", ParseIntPipe) aggregatedMatchId: number) { return this.decision.get(aggregatedMatchId); }
}

@Controller("api/ai-report")
export class DailyAIReportController {
  constructor(private readonly reports: DailyAIReportService) {}
  @Get("today") today(@Query("date") date?: string) { return this.reports.today(date); }
}

@Controller("api/ai-reviews")
@UseGuards(AuthGuard("jwt"))
export class AIReviewController {
  constructor(private readonly reviews: AIReviewService, private readonly retention: RetentionService) {}
  @Get(":aggregatedMatchId") async get(@Req() req: AuthenticatedRequest, @Param("aggregatedMatchId", ParseIntPipe) aggregatedMatchId: number) { const quota=await this.retention.consume(req.user.userId,"REVIEW");if(!quota.allowed)return{access:false,quota,message:"今日免费 AI 复盘额度已用完"};const data=await this.reviews.get(aggregatedMatchId);await this.retention.recordHistory(req.user.userId,aggregatedMatchId,"VIEW_REVIEW");return{access:true,quota,...data}; }
}

@Controller("api/ai-picks")
export class AIPicksController {
  constructor(private readonly decision: AIDecisionService, private readonly membership: MembershipFeatureGateService) {}
  @Get("today") @UseGuards(OptionalJwtGuard) async today(@Req() req: AuthenticatedRequest, @Query("date") date?: string) { const tier = req.user?.userId ? await this.membership.tier(req.user.userId) : "FREE"; return this.decision.picks(date, tier === "FREE" ? "FREE" : "ALL"); }
}

@Controller("admin")
@UseGuards(AuthGuard("jwt"))
export class Phase7AAdminController {
  constructor(private readonly analysis: AnalysisV1Service, private readonly combos: ComboEngineV1Service, private readonly trading: TradingLabV1Service, private readonly readiness: Phase7ReadinessService, private readonly historicalForm: HistoricalFormBackfillService) {}

  @Get("phase7/readiness")
  getReadiness(@Req() req: AuthenticatedRequest, @Query("businessDate") businessDate?: string) { this.assertAdmin(req); this.validateDate(businessDate); return this.readiness.get(businessDate); }

  @Get("phase7/form-backfill/plan")
  getFormBackfillPlan(@Req() req: AuthenticatedRequest, @Query("businessDate") businessDate?: string) { this.assertAdmin(req); this.validateDate(businessDate); return this.historicalForm.plan(businessDate); }

  @Post("phase7/form-backfill/run")
  runFormBackfill(@Req() req: AuthenticatedRequest, @Body() body: { businessDate?: string }) { this.assertAdmin(req); this.validateDate(body.businessDate); return this.historicalForm.run(body.businessDate); }

  @Get("phase7/form-backfill/raw-replay")
  getRawReplayAvailability(@Req() req: AuthenticatedRequest, @Query("businessDate") businessDate?: string) { this.assertAdmin(req); this.validateDate(businessDate); return this.historicalForm.rawReplayAvailability(businessDate); }

  @Post("analysis/generate")
  generateAnalysis(@Req() req: AuthenticatedRequest, @Body() body: { businessDate?: string; matchIds?: number[]; limit?: number }) {
    this.assertAdmin(req); this.validateDate(body.businessDate); return this.analysis.generate(body);
  }

  @Post("combos/generate")
  async generateCombos(@Req() req: AuthenticatedRequest, @Body() body: { businessDate?: string; force?: boolean }) {
    this.assertAdmin(req); this.validateDate(body.businessDate);
    const result = await this.combos.generate(body);
    const publicChallenge = await this.trading.ensurePublicDailyPlan(body.businessDate);
    return { ...result, publicChallenge };
  }

  @Post("trading-lab/settle")
  settle(@Req() req: AuthenticatedRequest) { this.assertAdmin(req); return this.trading.settle(); }

  private assertAdmin(req: AuthenticatedRequest) { if (req.user.role !== "ADMIN") throw new ForbiddenException("ADMIN_REQUIRED"); }
  private validateDate(value?: string) { if (value && !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new BadRequestException("businessDate must be YYYY-MM-DD"); }
}

@Controller("matches")
export class MatchAnalysisController {
  constructor(private readonly analysis: AnalysisV1Service) {}
  @Get(":matchId/analysis/latest") latest(@Param("matchId", ParseIntPipe) matchId: number) { return this.analysis.latestForTier(matchId, "FREE"); }
  @Get(":matchId/analysis/history") history(@Param("matchId", ParseIntPipe) matchId: number) { return this.analysis.historyForTier(matchId, "FREE"); }
}

@Controller("matches")
@UseGuards(AuthGuard("jwt"))
export class MemberMatchAnalysisController {
  constructor(private readonly analysis: AnalysisV1Service, private readonly membership: MembershipFeatureGateService) {}
  @Get(":matchId/analysis/member/latest") async latest(@Req() req: AuthenticatedRequest, @Param("matchId", ParseIntPipe) matchId: number) { return this.analysis.latestForTier(matchId, await this.membership.tier(req.user.userId)); }
  @Get(":matchId/analysis/member/history") async history(@Req() req: AuthenticatedRequest, @Param("matchId", ParseIntPipe) matchId: number) { return this.analysis.historyForTier(matchId, await this.membership.tier(req.user.userId)); }
}

@Controller("ai-analysis")
export class AIAnalysisController {
  constructor(private readonly analysis: AnalysisV1Service) {}
  @Get("today") today(@Query("date") date?: string) { return this.analysis.today(date, false, 1); }
  @Get("featured") featured(@Query("date") date?: string) { return this.analysis.today(date, true, 1); }
  @Get("model") model() { return { version: "AI_ANALYSIS_V1", deterministic: true, externalApiRequests: 0, llmRequests: 0, description: "Poisson 0-5 比分矩阵与市场、近期状态、实力模型的固定权重集成；缺失分量会重新归一化。", lookAheadProtection: "capturedAt <= generatedAt < kickoff" }; }
}

@Controller("ai-analysis/me")
@UseGuards(AuthGuard("jwt"))
export class MemberAIAnalysisController {
  constructor(private readonly analysis: AnalysisV1Service, private readonly membership: MembershipFeatureGateService) {}
  @Get("today") async today(@Req() req: AuthenticatedRequest, @Query("date") date?: string) { const tier = await this.membership.tier(req.user.userId); return this.analysis.today(date, false, tier === "FREE" ? 1 : undefined); }
  @Get("featured") async featured(@Req() req: AuthenticatedRequest, @Query("date") date?: string) { const tier = await this.membership.tier(req.user.userId); return this.analysis.today(date, true, tier === "FREE" ? 1 : undefined); }
}

@Controller("trading-lab")
export class TradingLabController {
  constructor(private readonly combos: ComboEngineV1Service, private readonly trading: TradingLabV1Service) {}
  @Get("combos/today") todayCombos(@Query("date") date?: string, @Query("amount") amount?: string) { return this.combos.today(date, amount ? Number(amount) : 100); }
  @Get("challenges/public") publicChallenge() { return this.trading.publicChallenge(); }
  @Get("challenges/:id") publicChallengeDetail(@Param("id") id: string) { return this.trading.challenge(id); }
  @Get("challenges/:id/days") publicChallengeDays(@Param("id") id: string) { return this.trading.days(id); }
  @Get("summary") summary() { return this.trading.summary(); }
}

@Controller("trading-lab/me")
@UseGuards(AuthGuard("jwt"))
export class PersonalTradingLabController {
  constructor(private readonly trading: TradingLabV1Service, private readonly combos: ComboEngineV1Service, private readonly membership: MembershipFeatureGateService) {}
  @Get("combos/today") async todayCombos(@Req() req: AuthenticatedRequest, @Query("date") date?: string, @Query("amount") amount?: string) { const tier = await this.membership.tier(req.user.userId); return this.combos.today(date, amount ? Number(amount) : 100, tier === "FREE" ? "FREE" : "ALL"); }
  @Get("challenges/public") publicChallenge(@Req() req: AuthenticatedRequest) { return this.trading.publicChallenge(req.user.userId); }
  @Post("challenges") createChallenge(@Req() req: AuthenticatedRequest, @Body() body: { initialBalance: number; durationDays: number; targetMultiple: number; riskMode: string; allowedMarkets: string[]; name?: string }) { return this.trading.createPersonal(req.user.userId, body); }
  @Get("challenges/:id") challenge(@Req() req: AuthenticatedRequest, @Param("id") id: string) { return this.trading.challenge(id, req.user.userId); }
  @Get("challenges/:id/days") challengeDays(@Req() req: AuthenticatedRequest, @Param("id") id: string) { return this.trading.days(id, req.user.userId); }
  @Post("experiments") createExperiment(@Req() req: AuthenticatedRequest, @Body() body: { comboPlanId?: string; analysisSnapshotId?: string; matchId?: number; marketType: string; selection: string; lineKey?: string; recordedOdds: number; virtualStake: number; challengeId?: string }) { return this.trading.createExperiment(req.user.userId, body); }
  @Get("experiments") experiments(@Req() req: AuthenticatedRequest) { return this.trading.experiments(req.user.userId); }
  @Get("summary") summary(@Req() req: AuthenticatedRequest) { return this.trading.summary(req.user.userId); }
}

@Controller("membership")
export class MembershipController {
  constructor(private readonly membership: MembershipFeatureGateService, private readonly products: SubscriptionProductService) {}
  @Get() catalog() { return this.products.catalog(); }
  @Get("me") @UseGuards(AuthGuard("jwt")) async me(@Req() req: AuthenticatedRequest) { return { tier: await this.membership.tier(req.user.userId), catalog: this.membership.catalog() }; }
  @Get("overview") @UseGuards(AuthGuard("jwt")) overview(@Req() req: AuthenticatedRequest) { return this.membership.overview(req.user.userId); }
}

@Controller("dashboard")
export class ProductDashboardController {
  constructor(private readonly combos: ComboEngineV1Service, private readonly trading: TradingLabV1Service, private readonly membership: MembershipFeatureGateService) {}
  @Get("product-summary") async summary() {
    const [combo, publicChallenge, membership] = await Promise.all([this.combos.today(undefined, 100, "FREE"), this.trading.publicChallenge(), this.membership.overview()]);
    return { combo, publicChallenge, userChallenge: null, membership };
  }
}

@Controller("dashboard/me")
@UseGuards(AuthGuard("jwt"))
export class MemberProductDashboardController {
  constructor(private readonly combos: ComboEngineV1Service, private readonly trading: TradingLabV1Service, private readonly membership: MembershipFeatureGateService) {}
  @Get("product-summary") async summary(@Req() req: AuthenticatedRequest) {
    const tier = await this.membership.tier(req.user.userId);
    const [combo, publicChallenge, membership] = await Promise.all([this.combos.today(undefined, 100, tier === "FREE" ? "FREE" : "ALL"), this.trading.publicChallenge(req.user.userId), this.membership.overview(req.user.userId)]);
    return { combo, publicChallenge, userChallenge: membership.personalChallenge, membership };
  }
}
