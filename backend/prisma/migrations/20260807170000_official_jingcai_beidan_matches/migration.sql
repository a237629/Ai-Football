DROP INDEX IF EXISTS "LeagueMapping_jingcaiEnabled_leagueId_idx";
DROP INDEX IF EXISTS "LeagueMapping_beidanEnabled_leagueId_idx";
ALTER TABLE "LeagueMapping" DROP COLUMN IF EXISTS "jingcaiEnabled", DROP COLUMN IF EXISTS "beidanEnabled";

CREATE TABLE "JingcaiMatch" (
  "matchId" INTEGER NOT NULL,
  "jingcaiCode" TEXT NOT NULL,
  "leagueName" TEXT NOT NULL,
  "homeTeam" TEXT NOT NULL,
  "awayTeam" TEXT NOT NULL,
  "saleTime" TIMESTAMP(3) NOT NULL,
  "stopTime" TIMESTAMP(3),
  "playTypes" TEXT[],
  "status" TEXT NOT NULL DEFAULT 'ON_SALE',
  CONSTRAINT "JingcaiMatch_pkey" PRIMARY KEY ("matchId")
);
CREATE UNIQUE INDEX "JingcaiMatch_jingcaiCode_key" ON "JingcaiMatch"("jingcaiCode");
CREATE INDEX "JingcaiMatch_saleTime_status_idx" ON "JingcaiMatch"("saleTime", "status");
ALTER TABLE "JingcaiMatch" ADD CONSTRAINT "JingcaiMatch_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "BeidanMatch" (
  "matchId" INTEGER NOT NULL,
  "beidanCode" TEXT NOT NULL,
  "leagueName" TEXT NOT NULL,
  "homeTeam" TEXT NOT NULL,
  "awayTeam" TEXT NOT NULL,
  "saleTime" TIMESTAMP(3) NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'ON_SALE',
  CONSTRAINT "BeidanMatch_pkey" PRIMARY KEY ("matchId")
);
CREATE UNIQUE INDEX "BeidanMatch_beidanCode_key" ON "BeidanMatch"("beidanCode");
CREATE INDEX "BeidanMatch_saleTime_status_idx" ON "BeidanMatch"("saleTime", "status");
ALTER TABLE "BeidanMatch" ADD CONSTRAINT "BeidanMatch_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
