-- CreateEnum
CREATE TYPE "PlayerAvailabilityType" AS ENUM ('INJURY', 'SUSPENSION', 'UNKNOWN');

-- CreateTable
CREATE TABLE "league_standing" (
    "id" SERIAL NOT NULL,
    "leagueId" INTEGER NOT NULL,
    "season" INTEGER NOT NULL,
    "teamId" INTEGER NOT NULL,
    "providerTeamId" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "points" INTEGER NOT NULL,
    "played" INTEGER NOT NULL,
    "won" INTEGER NOT NULL,
    "drawn" INTEGER NOT NULL,
    "lost" INTEGER NOT NULL,
    "goalsFor" INTEGER NOT NULL,
    "goalsAgainst" INTEGER NOT NULL,
    "goalDifference" INTEGER NOT NULL,
    "form" TEXT,
    "group" TEXT NOT NULL DEFAULT '',
    "sourceProvider" TEXT NOT NULL,
    "sourceUpdatedAt" TIMESTAMPTZ(3),
    "capturedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "league_standing_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "player_availability" (
    "id" SERIAL NOT NULL,
    "fixtureId" TEXT NOT NULL,
    "matchId" INTEGER NOT NULL,
    "teamId" INTEGER NOT NULL,
    "providerTeamId" TEXT NOT NULL,
    "playerId" TEXT NOT NULL,
    "playerName" TEXT NOT NULL,
    "type" "PlayerAvailabilityType" NOT NULL,
    "reason" TEXT,
    "status" TEXT,
    "sourceProvider" TEXT NOT NULL,
    "sourceUpdatedAt" TIMESTAMPTZ(3),
    "capturedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "player_availability_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "league_standing_leagueId_season_group_rank_idx" ON "league_standing"("leagueId", "season", "group", "rank");

-- CreateIndex
CREATE INDEX "league_standing_teamId_season_idx" ON "league_standing"("teamId", "season");

-- CreateIndex
CREATE INDEX "league_standing_sourceProvider_providerTeamId_idx" ON "league_standing"("sourceProvider", "providerTeamId");

-- CreateIndex
CREATE UNIQUE INDEX "league_standing_leagueId_season_teamId_group_key" ON "league_standing"("leagueId", "season", "teamId", "group");

-- CreateIndex
CREATE INDEX "player_availability_matchId_teamId_type_idx" ON "player_availability"("matchId", "teamId", "type");

-- CreateIndex
CREATE INDEX "player_availability_fixtureId_providerTeamId_idx" ON "player_availability"("fixtureId", "providerTeamId");

-- CreateIndex
CREATE INDEX "player_availability_sourceUpdatedAt_idx" ON "player_availability"("sourceUpdatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "player_availability_sourceProvider_fixtureId_playerId_key" ON "player_availability"("sourceProvider", "fixtureId", "playerId");

-- AddForeignKey
ALTER TABLE "league_standing" ADD CONSTRAINT "league_standing_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_availability" ADD CONSTRAINT "player_availability_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "player_availability" ADD CONSTRAINT "player_availability_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
