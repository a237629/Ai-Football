CREATE TABLE "official_market_entry" (
  "id" SERIAL NOT NULL,
  "marketType" TEXT NOT NULL,
  "businessDate" TEXT NOT NULL,
  "officialCode" TEXT NOT NULL,
  "leagueName" TEXT NOT NULL,
  "homeTeamName" TEXT NOT NULL,
  "awayTeamName" TEXT NOT NULL,
  "kickoffTime" TIMESTAMP(3) NOT NULL,
  "saleStopTime" TIMESTAMP(3),
  "playTypes" TEXT[] NOT NULL,
  "source" TEXT NOT NULL,
  "externalFixtureId" TEXT,
  "matchId" INTEGER,
  "matchStatus" TEXT NOT NULL DEFAULT 'UNMATCHED',
  "matchReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "official_market_entry_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "official_market_entry_marketType_businessDate_officialCode_key" ON "official_market_entry"("marketType", "businessDate", "officialCode");
CREATE INDEX "official_market_entry_businessDate_marketType_matchStatus_idx" ON "official_market_entry"("businessDate", "marketType", "matchStatus");
CREATE INDEX "official_market_entry_matchId_idx" ON "official_market_entry"("matchId");
