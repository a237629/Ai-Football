-- CreateEnum
CREATE TYPE "OddsMarketType" AS ENUM ('EUROPEAN_ODDS', 'ASIAN_HANDICAP', 'OVER_UNDER', 'RESULT');

-- CreateTable
CREATE TABLE "OddsHistory" (
    "id" SERIAL NOT NULL,
    "matchId" INTEGER NOT NULL,
    "marketType" "OddsMarketType" NOT NULL,
    "company" TEXT NOT NULL,
    "homeOdds" DECIMAL(10,4) NOT NULL,
    "drawOdds" DECIMAL(10,4),
    "awayOdds" DECIMAL(10,4) NOT NULL,
    "line" DECIMAL(8,2),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OddsHistory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OddsHistory_matchId_marketType_createdAt_idx" ON "OddsHistory"("matchId", "marketType", "createdAt");

-- CreateIndex
CREATE INDEX "OddsHistory_company_idx" ON "OddsHistory"("company");

-- AddForeignKey
ALTER TABLE "OddsHistory" ADD CONSTRAINT "OddsHistory_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
