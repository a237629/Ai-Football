CREATE TABLE "team_alias" (
    "id" SERIAL NOT NULL,
    "teamId" INTEGER NOT NULL,
    "apiTeamId" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "normalizedAlias" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "confidence" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "team_alias_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "official_market_entry"
ADD COLUMN "matchConfidence" INTEGER,
ADD COLUMN "matchedFixtureId" TEXT,
ADD COLUMN "matchedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "team_alias_teamId_normalizedAlias_key" ON "team_alias"("teamId", "normalizedAlias");
CREATE INDEX "team_alias_normalizedAlias_verified_idx" ON "team_alias"("normalizedAlias", "verified");
CREATE INDEX "team_alias_apiTeamId_idx" ON "team_alias"("apiTeamId");

ALTER TABLE "team_alias"
ADD CONSTRAINT "team_alias_teamId_fkey"
FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
