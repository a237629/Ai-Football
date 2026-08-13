-- CreateTable
CREATE TABLE "team_data_source" (
    "id" SERIAL NOT NULL,
    "teamId" INTEGER NOT NULL,
    "providerName" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "evidenceType" TEXT NOT NULL,
    "evidence" TEXT,
    "sourceLeagueId" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "team_data_source_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "team_data_source_providerName_externalId_key" ON "team_data_source"("providerName", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "team_data_source_teamId_providerName_key" ON "team_data_source"("teamId", "providerName");

-- CreateIndex
CREATE INDEX "team_data_source_providerName_verified_idx" ON "team_data_source"("providerName", "verified");

-- CreateIndex
CREATE INDEX "team_data_source_teamId_idx" ON "team_data_source"("teamId");

-- AddForeignKey
ALTER TABLE "team_data_source" ADD CONSTRAINT "team_data_source_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
