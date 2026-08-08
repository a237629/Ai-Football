import { PrismaClient } from "@prisma/client";
import { apiTeamIdFromLogo, detectTeamNameLanguage, normalizeTeamName } from "../src/modules/team-identity/team-name-normalizer";

const BUSINESS_DATE = process.argv[2] ?? "2026-08-08";
const prisma = new PrismaClient();

/**
 * 逐场人工核对过的官方北单 -> API-Football fixture。
 * 只收录主客队语义明确、方向一致且时间差不超过30分钟的对阵。
 */
const VERIFIED_FIXTURES: Record<string, string> = {
  "26083-0052-B100173": "1606596", "26083-0053-B100174": "1606598", "26083-0054-B100179": "1606597",
  "26083-0055-A100184": "1554004", "26083-0056-A100185": "1554002", "26083-0057-A100187": "1554005",
  "26083-0058-A100189": "1554001", "26083-0059-A100191": "1554000", "26083-0060-B100177": "1606601",
  "26083-0061-B100178": "1606602", "26083-0062-B100181": "1606599", "26083-0063-B100182": "1606600",
  "26083-0064-B108039": "1576442", "26083-0065-A100190": "1554006", "26083-0066-B100180": "1606603",
  "26083-0067-A54061": "1507022", "26083-0068-A54062": "1507023", "26083-0069-A54064": "1507025",
  "26083-0070-A54065": "1507026", "26083-0071-A54066": "1507027", "26083-0072-B54372": "1510409",
  "26083-0073-B54373": "1510410", "26083-0074-B107103": "1576137", "26083-0075-B107104": "1576136",
  "26083-0076-B107106": "1576138", "26083-0077-B107107": "1576139", "26083-0078-B52501": "1497651",
  "26083-0079-B52505": "1497649", "26083-0080-B102761": "1567395", "26083-0081-B51567": "1494730",
  "26083-0082-B98395": "1551305", "26083-0083-B99556": "1553124", "26083-0084-B102754": "1567411",
  "26083-0085-B52708": "1494238", "26083-0086-B108043": "1576445", "26083-0087-B52500": "1497654",
  "26083-0088-B105380": "1567873", "26083-0089-B102769": "1567388", "26083-0090-B102740": "1567389",
  "26083-0091-B110801": "1610582", "26083-0092-B102760": "1567391", "26083-0093-B102766": "1567392",
  "26083-0094-B102748": "1567393", "26083-0095-B102750": "1567394", "26083-0096-B102757": "1567396",
  "26083-0097-B102745": "1567399", "26083-0098-B102749": "1567400", "26083-0099-B102744": "1567401",
  "26083-0100-B102756": "1567402", "26083-0101-B102752": "1567403", "26083-0102-B102770": "1567404",
  "26083-0103-B102764": "1567405", "26083-0104-B102762": "1567408", "26083-0105-B102753": "1567410",
  "26083-0106-B102751": "1567413", "26083-0107-B102742": "1567415", "26083-0108-B102746": "1567416",
  "26083-0109-B102767": "1567417", "26083-0110-B111308": "1610960", "26083-0111-B102768": "1567418",
  "26083-0112-B102039": "1556634", "26083-0113-B102042": "1556637", "26083-0114-B51566": "1494731",
  "26083-0115-B102237": "1556832", "26083-0116-B102238": "1556833", "26083-0117-B102239": "1556834",
  "26083-0118-B102240": "1556835", "26083-0119-B51804": "1495908", "26083-0120-B98396": "1551306",
  "26083-0121-B107409": "1575451", "26083-0122-B98834": "1552118", "26083-0123-B99144": "1551742",
  "26083-0124-B104202": "1561901", "26083-0125-B108465": "1559984", "26083-0126-B108464": "1559983",
  "26083-0127-B52499": "1497653", "26083-0128-B53038": "1504279", "26083-0129-B53039": "1504280",
  "26083-0130-B52709": "1494237", "26083-0131-B105153": "1565209", "26083-0132-B99557": "1553123",
  "26083-0133-B105379": "1567869", "26083-0134-B105381": "1567875", "26083-0135-B105382": "1567870",
  "26083-0136-B101037": "1555360", "26083-0137-B51565": "1494729", "26083-0138-B52079": "1495756",
  "26083-0139-B101592": "1558583", "26083-0140-B102755": "1567397", "26083-0141-B102763": "1567398",
  "26083-0142-B102739": "1567412", "26083-0143-B98835": "1552119", "26083-0144-B107414": "1575454",
  "26083-0145-B108044": "1576447", "26083-0146-B104203": "1561902", "26083-0147-B110538": "1493052",
  "26083-0148-B110539": "1493048", "26083-0149-B98836": "1552120", "26083-0150-B108462": "1559981",
  "26083-0151-B99554": "1553121", "26083-0152-B107101": "1576142", "26083-0153-B101039": "1555361",
  "26083-0154-B105151": "1565208", "26083-0155-B98527": "1552423", "26083-0156-B98528": "1552424",
  "26083-0157-B98529": "1552425", "26083-0158-B98530": "1552426", "26083-0159-B98531": "1552427",
  "26083-0160-B98532": "1552428", "26083-0161-B98533": "1552429", "26083-0162-B98534": "1552430",
  "26083-0163-B98535": "1552431", "26083-0164-B101593": "1558585", "26083-0165-B101594": "1558584",
  "26083-0166-B98837": "1552121", "26083-0167-B51170": "1492326", "26083-0168-B53716": "1505486",
  "26083-0169-B55051": "1520809", "26083-0170-B107406": "1575448", "26083-0171-B110543": "1493060",
  "26083-0172-B55990": "1490136", "26083-0173-B51173": "1492328", "26083-0174-B53712": "1505484",
  "26083-0175-B55042": "1520802", "26083-0176-B110536": "1493050",
};

const VERIFIED_VARIANTS: Record<string, string[]> = {
  "120": ["博塔弗戈"], "124": ["弗鲁米嫩塞"], "313": ["大宫松鼠RB"], "2750": ["大田市民"], "2748": ["安养FC"],
  "311": ["新潟天鹅"], "1355": ["朴次茅斯"], "1297": ["波城FC"], "205": ["福图纳锡塔德"], "228": ["里斯本竞技"],
  "3012": ["阿纳西"], "15130": ["阿马多拉"], "2075": ["雅罗"], "2766": ["首尔FC"],
  "147": ["科里蒂巴"], "132": ["沙佩科恩斯"], "478": ["科尔多瓦学院"], "1066": ["门多萨体操"],
  "453": ["阿根廷独立"], "1064": ["普拉腾斯"],
};

async function upsertAlias(teamId: number, apiTeamId: string, alias: string, source: string, confidence: number) {
  await prisma.teamAlias.upsert({
    where: { teamId_normalizedAlias: { teamId, normalizedAlias: normalizeTeamName(alias) } },
    update: { alias, apiTeamId, language: detectTeamNameLanguage(alias), source, verified: true, confidence },
    create: { teamId, apiTeamId, alias, normalizedAlias: normalizeTeamName(alias), language: detectTeamNameLanguage(alias), source, verified: true, confidence },
  });
}

async function main() {
  let reviewedMatches = 0;
  const reviewedOfficialTeams = new Set<string>();
  for (const [officialCode, fixtureId] of Object.entries(VERIFIED_FIXTURES)) {
    const entry = await prisma.officialMarketEntry.findFirstOrThrow({ where: { businessDate: BUSINESS_DATE, marketType: "BEIDAN", officialCode } });
    const source = await prisma.dataSource.findUniqueOrThrow({ where: { providerName_externalId: { providerName: "API Football", externalId: fixtureId } }, include: { match: { include: { homeTeam: true, awayTeam: true } } } });
    const deltaMinutes = Math.abs(source.match.matchTimeUTC.getTime() - entry.kickoffTime.getTime()) / 60_000;
    if (deltaMinutes > 30) throw new Error(`${officialCode} -> ${fixtureId} 时间差${deltaMinutes}分钟，拒绝写入verified alias`);
    const homeApiTeamId = apiTeamIdFromLogo(source.match.homeTeam.logoUrl ?? source.match.homeTeam.logo);
    const awayApiTeamId = apiTeamIdFromLogo(source.match.awayTeam.logoUrl ?? source.match.awayTeam.logo);
    if (!homeApiTeamId || !awayApiTeamId) throw new Error(`${fixtureId} 缺少API teamId`);
    const officialSource = entry.marketType === "JINGCAI" ? "OFFICIAL_JINGCAI" : "OFFICIAL_BEIDAN";
    await upsertAlias(source.match.homeTeam.id, homeApiTeamId, source.match.homeTeam.name, "API_FOOTBALL", 100);
    await upsertAlias(source.match.awayTeam.id, awayApiTeamId, source.match.awayTeam.name, "API_FOOTBALL", 100);
    await upsertAlias(source.match.homeTeam.id, homeApiTeamId, entry.homeTeamName, officialSource, 95);
    await upsertAlias(source.match.awayTeam.id, awayApiTeamId, entry.awayTeamName, officialSource, 95);
    reviewedOfficialTeams.add(entry.homeTeamName); reviewedOfficialTeams.add(entry.awayTeamName); reviewedMatches++;
  }
  for (const [apiTeamId, aliases] of Object.entries(VERIFIED_VARIANTS)) {
    const identity = await prisma.teamAlias.findFirst({ where: { apiTeamId, verified: true }, select: { teamId: true } });
    const team = identity ? await prisma.team.findUniqueOrThrow({ where: { id: identity.teamId } }) : await prisma.team.findFirstOrThrow({ where: { OR: [{ logo: { contains: `/teams/${apiTeamId}.png` } }, { logoUrl: { contains: `/teams/${apiTeamId}.png` } }] } });
    await upsertAlias(team.id, apiTeamId, team.name, "API_FOOTBALL", 100);
    for (const alias of aliases) await upsertAlias(team.id, apiTeamId, alias, "MANUAL", 95);
  }
  const officialEntries = await prisma.officialMarketEntry.findMany({ where: { businessDate: BUSINESS_DATE }, select: { homeTeamName: true, awayTeamName: true } });
  const allOfficialTeams = new Set(officialEntries.flatMap((entry) => [entry.homeTeamName, entry.awayTeamName]));
  const verifiedOfficialTeams = await prisma.teamAlias.findMany({ where: { verified: true, alias: { in: [...allOfficialTeams] } }, select: { alias: true } });
  const verifiedSet = new Set(verifiedOfficialTeams.map((row) => row.alias));
  console.log(JSON.stringify({ businessDate: BUSINESS_DATE, reviewedMatches, officialUniqueTeams: allOfficialTeams.size, verifiedOfficialTeams: verifiedSet.size, unknownOfficialTeams: [...allOfficialTeams].filter((team) => !verifiedSet.has(team)).sort(), aliasRows: await prisma.teamAlias.count() }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => prisma.$disconnect());
