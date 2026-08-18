CREATE TABLE "match_analysis_detail_snapshot" (
  "id" BIGSERIAL NOT NULL,
  "aggregatedMatchId" INTEGER NOT NULL,
  "businessDate" TEXT NOT NULL,
  "historicalScore" DECIMAL(8,4),
  "oddsSnapshot" JSONB NOT NULL,
  "formSnapshot" JSONB NOT NULL,
  "scoreSnapshot" JSONB NOT NULL,
  "opportunitiesJson" JSONB NOT NULL,
  "observationJson" JSONB,
  "riskLevel" TEXT NOT NULL,
  "analysisVersion" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "match_analysis_detail_snapshot_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "match_analysis_detail_snapshot_aggregatedMatchId_businessDate_analysisVersion_key"
ON "match_analysis_detail_snapshot"("aggregatedMatchId", "businessDate", "analysisVersion");

CREATE INDEX "match_analysis_detail_snapshot_businessDate_riskLevel_idx"
ON "match_analysis_detail_snapshot"("businessDate", "riskLevel");
