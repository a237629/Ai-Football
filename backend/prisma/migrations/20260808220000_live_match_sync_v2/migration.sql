CREATE TYPE "DataFreshness" AS ENUM ('LIVE', 'STALE', 'CACHE', 'UNKNOWN');

ALTER TABLE "Match"
  ADD COLUMN "halftimeHomeScore" INTEGER,
  ADD COLUMN "halftimeAwayScore" INTEGER,
  ADD COLUMN "extraTimeHomeScore" INTEGER,
  ADD COLUMN "extraTimeAwayScore" INTEGER,
  ADD COLUMN "penaltyHomeScore" INTEGER,
  ADD COLUMN "penaltyAwayScore" INTEGER,
  ADD COLUMN "lastLiveSyncAt" TIMESTAMP(3),
  ADD COLUMN "dataFreshness" "DataFreshness" NOT NULL DEFAULT 'UNKNOWN';

CREATE INDEX "Match_status_lastLiveSyncAt_idx" ON "Match"("status", "lastLiveSyncAt");
