import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { normalizeTeamName } from "./team-name-normalizer";
import type { LeagueIdentityMatch } from "./team-identity.types";

type LeagueGroup = { key: string; apiLeagueIds?: number[]; aliases: string[] };

export const LEAGUE_IDENTITY_GROUPS: LeagueGroup[] = [
  { key: "J1", apiLeagueIds: [98], aliases: ["J1 League", "J1联赛", "日职联", "日本职业联赛"] },
  { key: "J2", apiLeagueIds: [99], aliases: ["J2 League", "J2联赛", "日职乙", "日本乙级联赛"] },
  { key: "K1", apiLeagueIds: [292], aliases: ["K League 1", "K1联赛", "韩职联", "韩K联", "韩国职业联赛"] },
  { key: "K2", apiLeagueIds: [293], aliases: ["K League 2", "K2联赛"] },
  { key: "DENMARK_1", apiLeagueIds: [120], aliases: ["1. Division", "丹甲"] },
  { key: "AUSTRIA_1", apiLeagueIds: [218], aliases: ["Bundesliga", "奥甲", "奥超"] },
  { key: "AUSTRIA_2", apiLeagueIds: [219], aliases: ["2. Liga", "奥乙"] },
  { key: "BRAZIL_A", apiLeagueIds: [71], aliases: ["Serie A", "巴甲", "巴西甲", "巴西甲级联赛"] },
  { key: "BRAZIL_B", apiLeagueIds: [72], aliases: ["Serie B", "巴西乙"] },
  { key: "GERMANY_1", apiLeagueIds: [78], aliases: ["Bundesliga", "德甲"] },
  { key: "GERMANY_2", apiLeagueIds: [79], aliases: ["2. Bundesliga", "德乙"] },
  { key: "NORWAY_1", apiLeagueIds: [103], aliases: ["Eliteserien", "挪超", "挪威超级联赛"] },
  { key: "NORWAY_2", apiLeagueIds: [104], aliases: ["1. Division", "挪甲"] },
  { key: "CZECH_1", apiLeagueIds: [345], aliases: ["Czech Liga", "捷克甲"] },
  { key: "CHILE_1", apiLeagueIds: [265], aliases: ["Primera División", "智利甲"] },
  { key: "BELGIUM_1", apiLeagueIds: [144], aliases: ["Jupiler Pro League", "比甲"] },
  { key: "FRANCE_1", apiLeagueIds: [61], aliases: ["Ligue 1", "法甲"] },
  { key: "FRANCE_2", apiLeagueIds: [62], aliases: ["Ligue 2", "法乙", "法国乙级联赛"] },
  { key: "POLAND_1", apiLeagueIds: [106], aliases: ["Ekstraklasa", "波兰甲"] },
  { key: "SWEDEN_1", apiLeagueIds: [113], aliases: ["Allsvenskan", "瑞典超", "瑞典超级联赛"] },
  { key: "SWEDEN_2", apiLeagueIds: [114], aliases: ["Superettan", "瑞典甲"] },
  { key: "SWITZERLAND_1", apiLeagueIds: [207], aliases: ["Super League", "瑞士超"] },
  { key: "ROMANIA_1", apiLeagueIds: [283], aliases: ["Liga I", "罗甲"] },
  { key: "MLS", apiLeagueIds: [253], aliases: ["Major League Soccer", "美职", "美职联"] },
  { key: "FINLAND_1", apiLeagueIds: [244], aliases: ["Veikkausliiga", "芬超", "芬兰超级联赛"] },
  { key: "FINLAND_2", apiLeagueIds: [1087], aliases: ["Ykkösliiga", "芬甲"] },
  { key: "SCOTLAND_1", apiLeagueIds: [179], aliases: ["Premiership", "苏超"] },
  { key: "SCOTLAND_2", apiLeagueIds: [180], aliases: ["Championship", "苏冠"] },
  { key: "ENGLAND_CUP", apiLeagueIds: [48], aliases: ["League Cup", "英联杯", "英格兰联赛杯"] },
  { key: "NETHERLANDS_1", apiLeagueIds: [88], aliases: ["Eredivisie", "荷甲", "荷兰甲级联赛"] },
  { key: "NETHERLANDS_2", apiLeagueIds: [89], aliases: ["Eerste Divisie", "荷乙"] },
  { key: "PORTUGAL_1", apiLeagueIds: [94], aliases: ["Primeira Liga", "葡超", "葡萄牙超级联赛"] },
  { key: "PORTUGAL_2", apiLeagueIds: [95], aliases: ["Segunda Liga", "葡甲"] },
  { key: "ARGENTINA_1", apiLeagueIds: [128], aliases: ["Liga Profesional Argentina", "阿甲", "阿职联"] },
  { key: "ENGLAND_1", apiLeagueIds: [39], aliases: ["Premier League", "英超"] },
  { key: "ENGLAND_2", apiLeagueIds: [40], aliases: ["Championship", "英冠"] },
  { key: "ENGLAND_3", apiLeagueIds: [41], aliases: ["League One", "英甲"] },
  { key: "ENGLAND_4", apiLeagueIds: [42], aliases: ["League Two", "英乙"] },
  { key: "SPAIN_1", apiLeagueIds: [140], aliases: ["La Liga", "西甲"] },
  { key: "SPAIN_2", apiLeagueIds: [141], aliases: ["Segunda División", "西乙"] },
  { key: "ITALY_1", apiLeagueIds: [135], aliases: ["Serie A", "意甲"] },
  { key: "ITALY_2", apiLeagueIds: [136], aliases: ["Serie B", "意乙"] },
  { key: "IRELAND_1", apiLeagueIds: [357], aliases: ["Premier Division", "爱超"] },
  { key: "AUSTRALIA_1", apiLeagueIds: [188], aliases: ["A-League", "澳超"] },
  { key: "UCL", apiLeagueIds: [2], aliases: ["UEFA Champions League", "欧冠"] },
  { key: "UEL", apiLeagueIds: [3], aliases: ["UEFA Europa League", "欧联", "欧联杯"] },
  { key: "UECL", apiLeagueIds: [848], aliases: ["UEFA Europa Conference League", "欧协联"] },
];

@Injectable()
export class LeagueIdentityService {
  private readonly comparisonCache = new Map<string, Promise<LeagueIdentityMatch>>();
  constructor(private readonly prisma: PrismaService) {}

  clearCache() { this.comparisonCache.clear(); }

  async compare(officialName: string, apiName: string, apiLeagueId?: number | null): Promise<LeagueIdentityMatch> {
    const cacheKey = `${officialName}|${apiName}|${apiLeagueId ?? ""}`;
    let cached = this.comparisonCache.get(cacheKey);
    if (!cached) {
      cached = this.compareUncached(officialName, apiName, apiLeagueId);
      this.comparisonCache.set(cacheKey, cached);
    }
    return cached;
  }

  private async compareUncached(officialName: string, apiName: string, apiLeagueId?: number | null): Promise<LeagueIdentityMatch> {
    const officialGroup = this.groupFor(officialName);
    const apiGroup = this.groupFor(apiName, apiLeagueId);
    if (officialGroup && apiGroup && officialGroup.key === apiGroup.key) return { matched: true, identityKey: officialGroup.key, evidence: `LeagueIdentity ${officialGroup.key}` };
    const [translations, mappings, officialIdentities] = await Promise.all([
      this.prisma.leagueTranslation.findMany({ where: { OR: [{ apiName: officialName }, { zhName: officialName }, { apiName }, { zhName: apiName }] } }),
      this.prisma.leagueMapping.findMany({ where: { OR: [{ leagueNameEn: officialName }, { leagueNameZh: officialName }, { leagueNameEn: apiName }, { leagueNameZh: apiName }, ...(apiLeagueId ? [{ leagueId: apiLeagueId }] : [])] } }),
      this.prisma.officialLeagueIdentity.findMany({
        where: { providerName: "API_FOOTBALL", normalizedOfficialLeague: normalizeTeamName(officialName), verified: true, ...(apiLeagueId == null ? {} : { providerLeagueId: apiLeagueId }) },
      }),
    ]);
    const officialNormalized = normalizeTeamName(officialName), apiNormalized = normalizeTeamName(apiName);
    const dbMatched = officialIdentities.some((row) => apiLeagueId == null || row.providerLeagueId === apiLeagueId)
      || translations.some((row) => [row.apiName, row.zhName].map(normalizeTeamName).includes(officialNormalized) && [row.apiName, row.zhName].map(normalizeTeamName).includes(apiNormalized))
      || mappings.some((row) => [row.leagueNameEn, row.leagueNameZh].map(normalizeTeamName).includes(officialNormalized) && [row.leagueNameEn, row.leagueNameZh].map(normalizeTeamName).includes(apiNormalized));
    return dbMatched ? { matched: true, identityKey: apiLeagueId ? `league:${apiLeagueId}` : apiNormalized, evidence: "数据库联赛映射命中" } : { matched: false, identityKey: null, evidence: "联赛identity未确认" };
  }

  private groupFor(name: string, apiLeagueId?: number | null) {
    const normalized = normalizeTeamName(name);
    if (apiLeagueId != null) return LEAGUE_IDENTITY_GROUPS.find((group) => group.apiLeagueIds?.includes(apiLeagueId));
    return LEAGUE_IDENTITY_GROUPS.find((group) => group.aliases.some((alias) => normalizeTeamName(alias) === normalized));
  }
}
