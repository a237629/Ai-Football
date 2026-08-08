DROP INDEX IF EXISTS "Match_isJczq_matchTimeUTC_idx";
DROP INDEX IF EXISTS "Match_isBjd_matchTimeUTC_idx";

ALTER TABLE "Match"
  DROP COLUMN IF EXISTS "isJczq",
  DROP COLUMN IF EXISTS "isBjd",
  DROP COLUMN IF EXISTS "jczqType";
