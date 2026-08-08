ALTER TABLE "Match" ADD COLUMN "leagueId" INTEGER,
ADD COLUMN "competitionId" INTEGER,
ADD COLUMN "competitionCategory" TEXT,
ADD COLUMN "competitionNameZh" TEXT;
ALTER TABLE "TeamTranslation" ADD COLUMN "teamId" TEXT,
ADD COLUMN "nameEn" TEXT,
ADD COLUMN "nameZh" TEXT,
ADD COLUMN "logoUrl" TEXT;
CREATE UNIQUE INDEX "TeamTranslation_teamId_key" ON "TeamTranslation"("teamId");
CREATE UNIQUE INDEX "TeamTranslation_nameEn_key" ON "TeamTranslation"("nameEn");
CREATE INDEX "Match_leagueId_matchTime_idx" ON "Match"("leagueId", "matchTime");
CREATE INDEX "Match_competitionId_matchTime_idx" ON "Match"("competitionId", "matchTime");
CREATE TABLE "translation_queue" (
  "id" SERIAL NOT NULL,
  "type" TEXT NOT NULL DEFAULT 'team',
  "teamId" TEXT NOT NULL,
  "teamName" TEXT NOT NULL,
  "logoUrl" TEXT,
  "country" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "translation_queue_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "translation_queue_type_teamId_key" ON "translation_queue"("type", "teamId");
CREATE INDEX "translation_queue_status_createdAt_idx" ON "translation_queue"("status", "createdAt");
