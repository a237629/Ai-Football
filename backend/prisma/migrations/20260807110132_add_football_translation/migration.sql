-- CreateTable
CREATE TABLE "football_translation" (
    "id" SERIAL NOT NULL,
    "type" TEXT NOT NULL,
    "original_name" TEXT NOT NULL,
    "zh_name" TEXT NOT NULL,
    "country" TEXT,

    CONSTRAINT "football_translation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "football_translation_type_idx" ON "football_translation"("type");

-- CreateIndex
CREATE INDEX "football_translation_country_idx" ON "football_translation"("country");

-- CreateIndex
CREATE UNIQUE INDEX "football_translation_type_original_name_key" ON "football_translation"("type", "original_name");
