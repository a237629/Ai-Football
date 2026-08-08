-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "isBjd" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Match_isBjd_matchTime_idx" ON "Match"("isBjd", "matchTime");
