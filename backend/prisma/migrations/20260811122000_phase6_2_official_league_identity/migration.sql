CREATE TABLE "official_league_identity" (
    "id" SERIAL NOT NULL,
    "officialLeagueName" TEXT NOT NULL,
    "normalizedOfficialLeague" TEXT NOT NULL,
    "providerName" TEXT NOT NULL,
    "providerLeagueId" INTEGER NOT NULL,
    "canonicalLeagueId" INTEGER,
    "competitionStage" TEXT,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "evidenceType" TEXT NOT NULL,
    "evidence" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "official_league_identity_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "official_league_identity_providerName_normalizedOfficialLeague_key"
ON "official_league_identity"("providerName", "normalizedOfficialLeague");

CREATE INDEX "official_league_identity_providerName_providerLeagueId_verified_idx"
ON "official_league_identity"("providerName", "providerLeagueId", "verified");
