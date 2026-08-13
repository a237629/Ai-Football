ALTER TABLE "User" ADD COLUMN "username" TEXT;
ALTER TABLE "User" ADD COLUMN "gender" TEXT NOT NULL DEFAULT 'UNKNOWN';
UPDATE "User" SET "username" = 'AI用户_' || LPAD("id"::TEXT, 5, '0') WHERE "username" IS NULL;
ALTER TABLE "User" ALTER COLUMN "username" SET NOT NULL;
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
