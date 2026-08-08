CREATE TABLE "LeagueMapping" (
  "id" SERIAL NOT NULL,
  "leagueId" INTEGER NOT NULL,
  "leagueNameEn" TEXT NOT NULL,
  "leagueNameZh" TEXT NOT NULL,
  "country" TEXT,
  "jingcaiEnabled" BOOLEAN NOT NULL DEFAULT false,
  "beidanEnabled" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "LeagueMapping_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LeagueMapping_leagueId_key" ON "LeagueMapping"("leagueId");
CREATE INDEX "LeagueMapping_jingcaiEnabled_leagueId_idx" ON "LeagueMapping"("jingcaiEnabled","leagueId");
CREATE INDEX "LeagueMapping_beidanEnabled_leagueId_idx" ON "LeagueMapping"("beidanEnabled","leagueId");
