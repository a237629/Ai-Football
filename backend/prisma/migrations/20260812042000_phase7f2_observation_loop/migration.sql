CREATE TABLE "observation_result" (
  "id" BIGSERIAL NOT NULL,
  "comboId" TEXT NOT NULL,
  "businessDate" TEXT NOT NULL,
  "fixtureId" TEXT NOT NULL,
  "prediction" TEXT NOT NULL,
  "actualResult" TEXT,
  "resultStatus" TEXT NOT NULL DEFAULT 'PENDING',
  "settledAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "observation_result_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "observation_result_comboId_businessDate_fixtureId_key" ON "observation_result"("comboId","businessDate","fixtureId");
CREATE INDEX "observation_result_businessDate_resultStatus_idx" ON "observation_result"("businessDate","resultStatus");

CREATE TABLE "daily_observation_metric" (
  "id" BIGSERIAL NOT NULL,
  "businessDate" TEXT NOT NULL,
  "tier" TEXT NOT NULL,
  "totalCombos" INTEGER NOT NULL,
  "settledCombos" INTEGER NOT NULL,
  "winCount" INTEGER NOT NULL,
  "lossCount" INTEGER NOT NULL,
  "pendingCount" INTEGER NOT NULL,
  "winRate" DECIMAL(8,6) NOT NULL,
  "roiEstimate" DECIMAL(10,6) NOT NULL,
  "averageConfidence" DECIMAL(8,4) NOT NULL,
  "averageRisk" DECIMAL(8,4) NOT NULL,
  "averageScore" DECIMAL(8,4) NOT NULL,
  "calibrationError" DECIMAL(8,6) NOT NULL,
  "scoreAccuracy" DECIMAL(8,6) NOT NULL,
  "rankingStability" DECIMAL(8,6) NOT NULL,
  "actualResultsJson" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "daily_observation_metric_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "daily_observation_metric_businessDate_tier_key" ON "daily_observation_metric"("businessDate","tier");
CREATE INDEX "daily_observation_metric_businessDate_idx" ON "daily_observation_metric"("businessDate");

CREATE TABLE "observation_cycle" (
  "id" BIGSERIAL NOT NULL,
  "startDate" TEXT NOT NULL,
  "endDate" TEXT NOT NULL,
  "days" INTEGER NOT NULL DEFAULT 7,
  "status" TEXT NOT NULL DEFAULT 'RUNNING',
  "startedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMPTZ(3),
  CONSTRAINT "observation_cycle_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "observation_cycle_status_startDate_idx" ON "observation_cycle"("status","startDate");

CREATE TABLE "observation_drift_status" (
  "id" BIGSERIAL NOT NULL,
  "businessDate" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "scoreDistributionChange" DECIMAL(8,6) NOT NULL,
  "highScoreFailureRate" DECIMAL(8,6) NOT NULL,
  "lowScoreSuccessRate" DECIMAL(8,6) NOT NULL,
  "consecutiveFailures" INTEGER NOT NULL,
  "detailsJson" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "observation_drift_status_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "observation_drift_status_businessDate_key" ON "observation_drift_status"("businessDate");
CREATE INDEX "observation_drift_status_status_createdAt_idx" ON "observation_drift_status"("status","createdAt");

CREATE TABLE "observation_error" (
  "id" BIGSERIAL NOT NULL,
  "businessDate" TEXT,
  "step" TEXT NOT NULL,
  "error" TEXT NOT NULL,
  "timestamp" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "observation_error_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "observation_error_businessDate_timestamp_idx" ON "observation_error"("businessDate","timestamp");
