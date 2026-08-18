require("dotenv").config({ path: "backend/.env" });
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

function explicitType(status) {
  const value = String(status ?? "");
  if (/suspension|suspended/i.test(value)) return "SUSPENSION";
  if (/injury|injured/i.test(value)) return "INJURY";
  return "UNKNOWN";
}

async function main() {
  const rows = await prisma.playerAvailability.findMany({ select: { id: true, status: true, type: true } });
  let updated = 0;
  for (const row of rows) {
    const type = explicitType(row.status);
    if (type !== row.type) {
      await prisma.playerAvailability.update({ where: { id: row.id }, data: { type } });
      updated += 1;
    }
  }
  const counts = await prisma.playerAvailability.groupBy({ by: ["type"], _count: { _all: true } });
  console.log(JSON.stringify({ externalRequests: 0, checked: rows.length, updated, counts: counts.map((item) => ({ type: item.type, count: item._count._all })) }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
