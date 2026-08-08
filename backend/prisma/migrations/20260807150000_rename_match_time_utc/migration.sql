ALTER TABLE "Match" RENAME COLUMN "matchTime" TO "matchTimeUTC";

ALTER INDEX "Match_matchTime_idx" RENAME TO "Match_matchTimeUTC_idx";
ALTER INDEX "Match_leagueId_matchTime_idx" RENAME TO "Match_leagueId_matchTimeUTC_idx";
ALTER INDEX "Match_competitionId_matchTime_idx" RENAME TO "Match_competitionId_matchTimeUTC_idx";
ALTER INDEX "Match_isJczq_matchTime_idx" RENAME TO "Match_isJczq_matchTimeUTC_idx";
ALTER INDEX "Match_isBjd_matchTime_idx" RENAME TO "Match_isBjd_matchTimeUTC_idx";
