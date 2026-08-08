-- CreateTable
CREATE TABLE "DataSource" (
    "id" SERIAL NOT NULL,
    "matchId" INTEGER NOT NULL,
    "providerName" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,

    CONSTRAINT "DataSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SyncLog" (
    "id" SERIAL NOT NULL,
    "provider" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SyncLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DataSource_matchId_idx" ON "DataSource"("matchId");

-- CreateIndex
CREATE UNIQUE INDEX "DataSource_providerName_externalId_key" ON "DataSource"("providerName", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "DataSource_matchId_providerName_key" ON "DataSource"("matchId", "providerName");

-- CreateIndex
CREATE INDEX "SyncLog_provider_type_createdAt_idx" ON "SyncLog"("provider", "type", "createdAt");

-- CreateIndex
CREATE INDEX "SyncLog_status_createdAt_idx" ON "SyncLog"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "DataSource" ADD CONSTRAINT "DataSource_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "Match"("id") ON DELETE CASCADE ON UPDATE CASCADE;
