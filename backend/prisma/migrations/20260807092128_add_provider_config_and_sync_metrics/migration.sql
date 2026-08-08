-- CreateEnum
CREATE TYPE "DataProviderType" AS ENUM ('MOCK', 'API_FOOTBALL', 'SPORTMONKS', 'CUSTOM');

-- AlterTable
ALTER TABLE "SyncLog" ADD COLUMN     "providerId" INTEGER,
ADD COLUMN     "recordCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "syncDuration" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "DataProviderConfig" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "providerType" "DataProviderType" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "apiBaseUrl" TEXT,
    "apiKey" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataProviderConfig_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DataProviderConfig_name_key" ON "DataProviderConfig"("name");

-- CreateIndex
CREATE INDEX "DataProviderConfig_enabled_priority_idx" ON "DataProviderConfig"("enabled", "priority");

-- CreateIndex
CREATE INDEX "DataProviderConfig_providerType_idx" ON "DataProviderConfig"("providerType");

-- AddForeignKey
ALTER TABLE "SyncLog" ADD CONSTRAINT "SyncLog_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "DataProviderConfig"("id") ON DELETE SET NULL ON UPDATE CASCADE;
