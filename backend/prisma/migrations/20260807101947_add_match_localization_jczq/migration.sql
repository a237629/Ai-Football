-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "awayTeamNameZh" TEXT,
ADD COLUMN     "homeTeamNameZh" TEXT,
ADD COLUMN     "isJczq" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "jczqType" TEXT,
ADD COLUMN     "leagueNameZh" TEXT;

-- CreateTable
CREATE TABLE "LeagueTranslation" (
    "id" SERIAL NOT NULL,
    "apiName" TEXT NOT NULL,
    "zhName" TEXT NOT NULL,
    "country" TEXT,

    CONSTRAINT "LeagueTranslation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamTranslation" (
    "id" SERIAL NOT NULL,
    "apiName" TEXT NOT NULL,
    "zhName" TEXT NOT NULL,
    "country" TEXT,

    CONSTRAINT "TeamTranslation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "LeagueTranslation_apiName_key" ON "LeagueTranslation"("apiName");

-- CreateIndex
CREATE INDEX "LeagueTranslation_country_idx" ON "LeagueTranslation"("country");

-- CreateIndex
CREATE UNIQUE INDEX "TeamTranslation_apiName_key" ON "TeamTranslation"("apiName");

-- CreateIndex
CREATE INDEX "TeamTranslation_country_idx" ON "TeamTranslation"("country");

-- CreateIndex
CREATE INDEX "Match_isJczq_matchTime_idx" ON "Match"("isJczq", "matchTime");
