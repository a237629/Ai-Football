ALTER TABLE "team_alias" ADD COLUMN "leagueId" INTEGER;

CREATE INDEX "team_alias_normalizedAlias_leagueId_verified_idx"
ON "team_alias"("normalizedAlias", "leagueId", "verified");

CREATE TABLE "official_team_asset" (
  "id" BIGSERIAL NOT NULL,
  "businessDate" TEXT NOT NULL,
  "officialName" TEXT NOT NULL,
  "normalizedOfficialName" TEXT NOT NULL,
  "leagueName" TEXT NOT NULL,
  "normalizedLeagueName" TEXT NOT NULL,
  "canonicalTeamId" INTEGER,
  "providerTeamId" TEXT,
  "logoUrl" TEXT,
  "source" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "blockingReason" TEXT,
  "verifiedAt" TIMESTAMPTZ(3),
  "lastCheckedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "retryCount" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "official_team_asset_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "official_team_asset_businessDate_normalizedOfficialName_normalizedLeagueName_key"
ON "official_team_asset"("businessDate", "normalizedOfficialName", "normalizedLeagueName");
CREATE INDEX "official_team_asset_businessDate_status_idx" ON "official_team_asset"("businessDate", "status");
CREATE INDEX "official_team_asset_canonicalTeamId_idx" ON "official_team_asset"("canonicalTeamId");
CREATE INDEX "official_team_asset_providerTeamId_idx" ON "official_team_asset"("providerTeamId");

ALTER TABLE "official_team_asset"
ADD CONSTRAINT "official_team_asset_canonicalTeamId_fkey"
FOREIGN KEY ("canonicalTeamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
