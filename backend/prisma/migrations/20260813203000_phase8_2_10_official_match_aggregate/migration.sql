CREATE TABLE "official_match_aggregate" (
    "id" BIGSERIAL NOT NULL,
    "businessDate" TEXT NOT NULL,
    "identityKey" TEXT NOT NULL,
    "identityVersion" TEXT NOT NULL DEFAULT 'official-overlap-v1',
    "canonicalHomeTeamId" INTEGER,
    "canonicalAwayTeamId" INTEGER,
    "canonicalLeagueId" INTEGER,
    "competitionStage" TEXT,
    "kickoffAnchor" TIMESTAMPTZ(3) NOT NULL,
    "primaryMatchId" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "official_match_aggregate_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "official_market_entry" ADD COLUMN "aggregateId" BIGINT;

CREATE UNIQUE INDEX "official_match_aggregate_identityKey_key" ON "official_match_aggregate"("identityKey");
CREATE INDEX "official_match_aggregate_businessDate_kickoffAnchor_idx" ON "official_match_aggregate"("businessDate", "kickoffAnchor");
CREATE INDEX "official_match_aggregate_primaryMatchId_idx" ON "official_match_aggregate"("primaryMatchId");
CREATE INDEX "official_match_aggregate_canonicalHomeTeamId_canonicalAwayTeamId_businessDate_idx" ON "official_match_aggregate"("canonicalHomeTeamId", "canonicalAwayTeamId", "businessDate");
CREATE INDEX "official_market_entry_aggregateId_idx" ON "official_market_entry"("aggregateId");

ALTER TABLE "official_market_entry" ADD CONSTRAINT "official_market_entry_aggregateId_fkey" FOREIGN KEY ("aggregateId") REFERENCES "official_match_aggregate"("id") ON DELETE SET NULL ON UPDATE CASCADE;
