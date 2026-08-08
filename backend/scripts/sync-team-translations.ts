import { PrismaClient } from "@prisma/client";
import { MANUAL_TEAM_TRANSLATIONS } from "../src/modules/translation/team-translation.library";

const prisma = new PrismaClient();
async function main() {
  for (const [nameEn, nameZh] of Object.entries(MANUAL_TEAM_TRANSLATIONS)) {
    await prisma.teamTranslation.upsert({
      where: { apiName: nameEn },
      update: { nameEn, nameZh, zhName: nameZh },
      create: { apiName: nameEn, nameEn, nameZh, zhName: nameZh },
    });
  }
  console.log(`TeamTranslation 人工中文库已同步：${Object.keys(MANUAL_TEAM_TRANSLATIONS).length} 条`);
}
void main().finally(() => prisma.$disconnect());
