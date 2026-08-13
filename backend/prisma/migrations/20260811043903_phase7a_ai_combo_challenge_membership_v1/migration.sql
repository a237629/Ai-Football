-- AlterTable
ALTER TABLE "User" ADD COLUMN     "membershipExpiresAt" TIMESTAMPTZ(3),
ADD COLUMN     "membershipTier" TEXT NOT NULL DEFAULT 'FREE';

-- CreateTable
CREATE TABLE "match_feature_snapshot" (
    "id" BIGSERIAL NOT NULL,
    "matchId" INTEGER NOT NULL,
    "fixtureId" TEXT,
    "businessDate" TEXT NOT NULL,
    "generatedAt" TIMESTAMPTZ(3) NOT NULL,
    "kickoff" TIMESTAMPTZ(3) NOT NULL,
    "featureVersion" TEXT NOT NULL,
    "standingsJson" JSONB NOT NULL,
    "recentFormJson" JSONB NOT NULL,
    "h2hJson" JSONB NOT NULL,
    "availabilityJson" JSONB NOT NULL,
    "sportteryOddsJson" JSONB NOT NULL,
    "bookmakerOddsJson" JSONB NOT NULL,
    "asianOddsJson" JSONB NOT NULL,
    "totalsOddsJson" JSONB NOT NULL,
    "marketMovementJson" JSONB NOT NULL,
    "dataCompletenessScore" INTEGER NOT NULL,
    "dataCompletenessBreakdownJson" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_feature_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_analysis_snapshot" (
    "id" BIGSERIAL NOT NULL,
    "matchId" INTEGER NOT NULL,
    "featureSnapshotId" BIGINT NOT NULL,
    "analysisVersion" TEXT NOT NULL,
    "generatedAt" TIMESTAMPTZ(3) NOT NULL,
    "homeProbability" DECIMAL(8,6) NOT NULL,
    "drawProbability" DECIMAL(8,6) NOT NULL,
    "awayProbability" DECIMAL(8,6) NOT NULL,
    "predictedHomeGoals" DECIMAL(8,4) NOT NULL,
    "predictedAwayGoals" DECIMAL(8,4) NOT NULL,
    "scoreMatrixJson" JSONB NOT NULL,
    "topScoresJson" JSONB NOT NULL,
    "goalProbabilityJson" JSONB NOT NULL,
    "modelOutputsJson" JSONB NOT NULL,
    "marketProbabilityJson" JSONB NOT NULL,
    "edgeJson" JSONB NOT NULL,
    "riskFlagsJson" JSONB NOT NULL,
    "dataCompleteness" INTEGER NOT NULL,
    "confidence" INTEGER NOT NULL,
    "summaryJson" JSONB NOT NULL,
    "evaluationJson" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_analysis_snapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "combo_plan" (
    "id" BIGSERIAL NOT NULL,
    "businessDate" TEXT NOT NULL,
    "riskMode" TEXT NOT NULL,
    "comboType" TEXT NOT NULL,
    "comboVersion" TEXT NOT NULL,
    "totalOdds" DECIMAL(12,5) NOT NULL,
    "modelHitProbability" DECIMAL(8,6) NOT NULL,
    "dataCompleteness" INTEGER NOT NULL,
    "comboScore" DECIMAL(8,4) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "generatedAt" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "lockedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "combo_plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "combo_leg" (
    "id" BIGSERIAL NOT NULL,
    "comboPlanId" BIGINT NOT NULL,
    "matchId" INTEGER NOT NULL,
    "analysisSnapshotId" BIGINT NOT NULL,
    "sportterySnapshotId" BIGINT NOT NULL,
    "marketType" TEXT NOT NULL,
    "selection" TEXT NOT NULL,
    "lineKey" TEXT NOT NULL,
    "lineValue" DECIMAL(10,4),
    "officialOdds" DECIMAL(12,5) NOT NULL,
    "modelProbability" DECIMAL(8,6) NOT NULL,
    "marketProbability" DECIMAL(8,6) NOT NULL,
    "edge" DECIMAL(8,6) NOT NULL,
    "legScore" DECIMAL(8,4) NOT NULL,
    "result" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "combo_leg_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_challenge" (
    "id" BIGSERIAL NOT NULL,
    "userId" INTEGER,
    "challengeType" TEXT NOT NULL,
    "preset" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "initialBalance" DECIMAL(14,2) NOT NULL,
    "currentBalance" DECIMAL(14,2) NOT NULL,
    "targetBalance" DECIMAL(14,2) NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "riskMode" TEXT NOT NULL,
    "maxDailyExposurePercent" DECIMAL(6,3) NOT NULL,
    "maxSingleExposurePercent" DECIMAL(6,3) NOT NULL,
    "allowedMarketsJson" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_challenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challenge_daily_plan" (
    "id" BIGSERIAL NOT NULL,
    "challengeId" BIGINT NOT NULL,
    "businessDate" TEXT NOT NULL,
    "comboPlanId" BIGINT,
    "balanceBefore" DECIMAL(14,2) NOT NULL,
    "virtualStake" DECIMAL(14,2) NOT NULL,
    "lockedTotalOdds" DECIMAL(12,5),
    "theoreticalReturn" DECIMAL(14,2) NOT NULL,
    "theoreticalProfit" DECIMAL(14,2) NOT NULL,
    "status" TEXT NOT NULL,
    "profitLoss" DECIMAL(14,2),
    "balanceAfter" DECIMAL(14,2),
    "analysisVersion" TEXT,
    "dataCompleteness" INTEGER,
    "publishedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMPTZ(3),

    CONSTRAINT "challenge_daily_plan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "challenge_review" (
    "id" BIGSERIAL NOT NULL,
    "dailyPlanId" BIGINT NOT NULL,
    "reviewVersion" TEXT NOT NULL,
    "resultSummaryJson" JSONB NOT NULL,
    "marketMovementJson" JSONB NOT NULL,
    "predictionReviewJson" JSONB NOT NULL,
    "riskReviewJson" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "challenge_review_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trading_experiment" (
    "id" BIGSERIAL NOT NULL,
    "userId" INTEGER NOT NULL,
    "challengeId" BIGINT,
    "comboPlanId" BIGINT,
    "analysisSnapshotId" BIGINT,
    "matchId" INTEGER,
    "marketType" TEXT NOT NULL,
    "selection" TEXT NOT NULL,
    "lineKey" TEXT,
    "recordedOdds" DECIMAL(12,5) NOT NULL,
    "virtualStake" DECIMAL(14,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "profitLoss" DECIMAL(14,2),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" TIMESTAMPTZ(3),

    CONSTRAINT "trading_experiment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "match_feature_snapshot_businessDate_generatedAt_idx" ON "match_feature_snapshot"("businessDate", "generatedAt");

-- CreateIndex
CREATE INDEX "match_feature_snapshot_matchId_generatedAt_idx" ON "match_feature_snapshot"("matchId", "generatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "match_feature_snapshot_matchId_featureVersion_generatedAt_key" ON "match_feature_snapshot"("matchId", "featureVersion", "generatedAt");

-- CreateIndex
CREATE INDEX "match_analysis_snapshot_matchId_analysisVersion_generatedAt_idx" ON "match_analysis_snapshot"("matchId", "analysisVersion", "generatedAt");

-- CreateIndex
CREATE INDEX "match_analysis_snapshot_generatedAt_confidence_dataComplete_idx" ON "match_analysis_snapshot"("generatedAt", "confidence", "dataCompleteness");

-- CreateIndex
CREATE UNIQUE INDEX "match_analysis_snapshot_matchId_analysisVersion_generatedAt_key" ON "match_analysis_snapshot"("matchId", "analysisVersion", "generatedAt");

-- CreateIndex
CREATE INDEX "combo_plan_businessDate_riskMode_status_idx" ON "combo_plan"("businessDate", "riskMode", "status");

-- CreateIndex
CREATE INDEX "combo_plan_generatedAt_idx" ON "combo_plan"("generatedAt");

-- CreateIndex
CREATE INDEX "combo_leg_matchId_marketType_idx" ON "combo_leg"("matchId", "marketType");

-- CreateIndex
CREATE UNIQUE INDEX "combo_leg_comboPlanId_matchId_key" ON "combo_leg"("comboPlanId", "matchId");

-- CreateIndex
CREATE INDEX "ai_challenge_challengeType_status_idx" ON "ai_challenge"("challengeType", "status");

-- CreateIndex
CREATE INDEX "ai_challenge_userId_status_idx" ON "ai_challenge"("userId", "status");

-- CreateIndex
CREATE INDEX "challenge_daily_plan_businessDate_status_idx" ON "challenge_daily_plan"("businessDate", "status");

-- CreateIndex
CREATE UNIQUE INDEX "challenge_daily_plan_challengeId_businessDate_key" ON "challenge_daily_plan"("challengeId", "businessDate");

-- CreateIndex
CREATE UNIQUE INDEX "challenge_review_dailyPlanId_key" ON "challenge_review"("dailyPlanId");

-- CreateIndex
CREATE INDEX "trading_experiment_userId_status_createdAt_idx" ON "trading_experiment"("userId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "trading_experiment_matchId_marketType_idx" ON "trading_experiment"("matchId", "marketType");

-- AddForeignKey
ALTER TABLE "match_feature_snapshot" ADD CONSTRAINT "match_feature_snapshot_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_analysis_snapshot" ADD CONSTRAINT "match_analysis_snapshot_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_analysis_snapshot" ADD CONSTRAINT "match_analysis_snapshot_featureSnapshotId_fkey" FOREIGN KEY ("featureSnapshotId") REFERENCES "match_feature_snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "combo_leg" ADD CONSTRAINT "combo_leg_comboPlanId_fkey" FOREIGN KEY ("comboPlanId") REFERENCES "combo_plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "combo_leg" ADD CONSTRAINT "combo_leg_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "combo_leg" ADD CONSTRAINT "combo_leg_analysisSnapshotId_fkey" FOREIGN KEY ("analysisSnapshotId") REFERENCES "match_analysis_snapshot"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "combo_leg" ADD CONSTRAINT "combo_leg_sportterySnapshotId_fkey" FOREIGN KEY ("sportterySnapshotId") REFERENCES "OddsSnapshotV2"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_challenge" ADD CONSTRAINT "ai_challenge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_daily_plan" ADD CONSTRAINT "challenge_daily_plan_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "ai_challenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_daily_plan" ADD CONSTRAINT "challenge_daily_plan_comboPlanId_fkey" FOREIGN KEY ("comboPlanId") REFERENCES "combo_plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "challenge_review" ADD CONSTRAINT "challenge_review_dailyPlanId_fkey" FOREIGN KEY ("dailyPlanId") REFERENCES "challenge_daily_plan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_experiment" ADD CONSTRAINT "trading_experiment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_experiment" ADD CONSTRAINT "trading_experiment_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "ai_challenge"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_experiment" ADD CONSTRAINT "trading_experiment_comboPlanId_fkey" FOREIGN KEY ("comboPlanId") REFERENCES "combo_plan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_experiment" ADD CONSTRAINT "trading_experiment_analysisSnapshotId_fkey" FOREIGN KEY ("analysisSnapshotId") REFERENCES "match_analysis_snapshot"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trading_experiment" ADD CONSTRAINT "trading_experiment_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "official_league_identity_providerName_normalizedOfficialLeague_" RENAME TO "official_league_identity_providerName_normalizedOfficialLea_key";

-- RenameIndex
ALTER INDEX "official_league_identity_providerName_providerLeagueId_verified" RENAME TO "official_league_identity_providerName_providerLeagueId_veri_idx";
