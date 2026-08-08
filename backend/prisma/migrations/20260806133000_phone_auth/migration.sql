ALTER TABLE "User" ADD COLUMN "phone" TEXT;
ALTER TABLE "User" ADD COLUMN "phoneVerified" BOOLEAN NOT NULL DEFAULT false;

-- Preserve legacy email-based users with a unique, unverified migration placeholder.
UPDATE "User"
SET "phone" = '199' || LPAD("id"::text, 8, '0')
WHERE "phone" IS NULL;

ALTER TABLE "User" ALTER COLUMN "phone" SET NOT NULL;
DROP INDEX IF EXISTS "User_email_key";
ALTER TABLE "User" DROP COLUMN "email";
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");

