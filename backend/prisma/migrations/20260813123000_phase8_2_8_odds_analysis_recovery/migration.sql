CREATE TABLE "sporttery_odds_raw_snapshot" (
  "id" BIGSERIAL NOT NULL,
  "businessDate" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "endpoint" TEXT NOT NULL,
  "requestMethod" TEXT NOT NULL DEFAULT 'GET',
  "requestHeaders" JSONB NOT NULL DEFAULT '{}',
  "httpStatus" INTEGER NOT NULL,
  "contentType" TEXT,
  "responseLength" INTEGER NOT NULL,
  "rawPayload" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "fetchedAt" TIMESTAMPTZ(3) NOT NULL,
  "parseStatus" TEXT NOT NULL DEFAULT 'PENDING',
  "parseError" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "sporttery_odds_raw_snapshot_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "sporttery_odds_raw_snapshot_businessDate_payloadHash_key"
  ON "sporttery_odds_raw_snapshot"("businessDate", "payloadHash");
CREATE INDEX "sporttery_odds_raw_snapshot_businessDate_fetchedAt_idx"
  ON "sporttery_odds_raw_snapshot"("businessDate", "fetchedAt");
CREATE INDEX "sporttery_odds_raw_snapshot_parseStatus_businessDate_idx"
  ON "sporttery_odds_raw_snapshot"("parseStatus", "businessDate");

ALTER TABLE "match_analysis_detail_snapshot"
  ADD COLUMN "dataUpdatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "sourceCoverage" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "analysisDataLevel" TEXT NOT NULL DEFAULT 'BASIC';

DROP INDEX IF EXISTS "match_analysis_detail_snapshot_aggregatedMatchId_businessDate_an_key";
CREATE INDEX "match_analysis_detail_snapshot_aggregatedMatchId_businessDate_an_idx"
  ON "match_analysis_detail_snapshot"("aggregatedMatchId", "businessDate", "analysisVersion", "createdAt");
CREATE INDEX "match_analysis_detail_snapshot_businessDate_analysisDataLevel_idx"
  ON "match_analysis_detail_snapshot"("businessDate", "analysisDataLevel");
