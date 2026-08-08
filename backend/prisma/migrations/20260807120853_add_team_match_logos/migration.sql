-- AlterTable
ALTER TABLE "Match" ADD COLUMN     "awayTeamLogo" TEXT,
ADD COLUMN     "homeTeamLogo" TEXT;

-- AlterTable
ALTER TABLE "Team" ADD COLUMN     "logoUrl" TEXT;
