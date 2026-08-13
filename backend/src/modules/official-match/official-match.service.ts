import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import type { OfficialMarketMatchInput, OfficialMarketType } from "./dto/official-market-match.input";
import { OfficialMatchMatcherService } from "./official-match-matcher.service";

@Injectable()
export class OfficialMatchService {
  constructor(private readonly prisma: PrismaService, private readonly matcher: OfficialMatchMatcherService) {}

  /** Persist the official market qualification before fixture matching exists. */
  async storeOfficialEntries(inputs: OfficialMarketMatchInput[]) {
    let created = 0, updated = 0, unchanged = 0;
    const changedNaturalDates = new Set<string>();
    for (const input of inputs) {
      this.validate(input);
      const key = { marketType_businessDate_officialCode: { marketType: input.marketType, businessDate: input.businessDate, officialCode: input.officialCode } } as const;
      const existing = await this.prisma.officialMarketEntry.findUnique({ where: key });
      const values = {
        leagueName: input.leagueName,
        homeTeamName: input.homeTeamName,
        awayTeamName: input.awayTeamName,
        kickoffTime: this.date(input.kickoffTime),
        saleStopTime: input.saleStopTime ? this.date(input.saleStopTime) : null,
        playTypes: input.playTypes ?? [],
        source: input.source,
        externalFixtureId: input.externalFixtureId,
      };
      if (!existing) {
        await this.prisma.officialMarketEntry.create({
          data: {
            marketType: input.marketType,
            businessDate: input.businessDate,
            officialCode: input.officialCode,
            ...values,
            matchStatus: "UNMATCHED",
            matchReason: "WAITING_FOR_FIXTURE_SYNC",
          },
        });
        created += 1;
        changedNaturalDates.add(this.beijingDate(values.kickoffTime));
        continue;
      }
      const changed = existing.leagueName !== values.leagueName
        || existing.homeTeamName !== values.homeTeamName
        || existing.awayTeamName !== values.awayTeamName
        || existing.kickoffTime.getTime() !== values.kickoffTime.getTime()
        || (existing.saleStopTime?.getTime() ?? null) !== (values.saleStopTime?.getTime() ?? null)
        || JSON.stringify(existing.playTypes) !== JSON.stringify(values.playTypes)
        || existing.source !== values.source
        || existing.externalFixtureId !== (values.externalFixtureId ?? null);
      if (changed) {
        await this.prisma.officialMarketEntry.update({ where: { id: existing.id }, data: values });
        updated += 1;
        changedNaturalDates.add(this.beijingDate(values.kickoffTime));
      } else unchanged += 1;
    }
    return { imported: inputs.length, created, updated, unchanged, changedNaturalDates: [...changedNaturalDates].sort() };
  }

  async rematchBusinessDate(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate }, orderBy: [{ marketType: "asc" }, { officialCode: "asc" }] });
    const inputs: OfficialMarketMatchInput[] = entries.map((entry) => ({
      marketType: entry.marketType as OfficialMarketType,
      businessDate: entry.businessDate,
      officialCode: entry.officialCode,
      leagueName: entry.leagueName,
      homeTeamName: entry.homeTeamName,
      awayTeamName: entry.awayTeamName,
      kickoffTime: entry.kickoffTime.toISOString(),
      saleStopTime: entry.saleStopTime?.toISOString() ?? null,
      playTypes: entry.playTypes,
      source: entry.source,
      externalFixtureId: entry.externalFixtureId,
    }));
    const result = await this.importMany(inputs);
    const status = await this.status(businessDate);
    const officialEntries = entries.length;
    const matchedEntries = status.jingcai.matched + status.beidan.matched;
    const unmatchedEntries = status.jingcai.unmatched + status.beidan.unmatched;
    const ambiguousEntries = status.jingcai.ambiguous + status.beidan.ambiguous;
    const mappingRequired = await this.prisma.officialMarketEntry.count({ where: { businessDate, matchReason: { contains: "TEAM_IDENTITY_MISSING" } } });
    const uniqueMatches = new Set((await this.prisma.officialMarketEntry.findMany({ where: { businessDate, matchId: { not: null } }, select: { matchId: true } })).map((entry) => entry.matchId)).size;
    return {
      ...result,
      officialEntries,
      matchedEntries,
      unmatchedEntries,
      ambiguousEntries,
      uniqueMatches,
      mappingRequired,
      matchRate: officialEntries ? matchedEntries / officialEntries : 0,
    };
  }

  async importMany(inputs: OfficialMarketMatchInput[]) {
    let matched = 0, unmatched = 0, ambiguous = 0;
    for (const input of inputs) {
      this.validate(input);
      const result = await this.matcher.match(input);
      const matchId = result.status === "MATCHED" ? result.matchId : null;
      const audit = result.status === "MATCHED"
        ? { matchConfidence: result.confidence, matchedFixtureId: result.fixtureId, matchedAt: new Date(), matchReason: result.reason }
        : { matchConfidence: result.confidence, matchedFixtureId: null, matchedAt: null, matchReason: result.reason };
      await this.prisma.officialMarketEntry.upsert({
        where: { marketType_businessDate_officialCode: { marketType: input.marketType, businessDate: input.businessDate, officialCode: input.officialCode } },
        update: { leagueName: input.leagueName, homeTeamName: input.homeTeamName, awayTeamName: input.awayTeamName, kickoffTime: this.date(input.kickoffTime), saleStopTime: input.saleStopTime ? this.date(input.saleStopTime) : null, playTypes: input.playTypes ?? [], source: input.source, externalFixtureId: input.externalFixtureId, matchId, matchStatus: result.status, ...audit },
        create: { marketType: input.marketType, businessDate: input.businessDate, officialCode: input.officialCode, leagueName: input.leagueName, homeTeamName: input.homeTeamName, awayTeamName: input.awayTeamName, kickoffTime: this.date(input.kickoffTime), saleStopTime: input.saleStopTime ? this.date(input.saleStopTime) : null, playTypes: input.playTypes ?? [], source: input.source, externalFixtureId: input.externalFixtureId, matchId, matchStatus: result.status, ...audit },
      });
      if (result.status === "MATCHED") { await this.upsertRelation(input, result.matchId); matched++; }
      else { await this.clearRelation(input); if (result.status === "AMBIGUOUS") ambiguous++; else unmatched++; }
    }
    return { success: true, imported: inputs.length, matched, unmatched, ambiguous };
  }

  parseCsv(csv: string): OfficialMarketMatchInput[] {
    const lines = csv.replace(/^\uFEFF/, "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    if (lines.length < 2) throw new BadRequestException("CSV至少需要表头和一条数据");
    const headers = lines[0].split(",").map((value) => value.trim());
    const aliases: Record<keyof OfficialMarketMatchInput, string[]> = { marketType: ["marketType", "市场类型"], businessDate: ["businessDate", "业务日期"], officialCode: ["officialCode", "官方编号", "竞彩编号", "北单编号"], leagueName: ["leagueName", "赛事"], homeTeamName: ["homeTeamName", "主队"], awayTeamName: ["awayTeamName", "客队"], kickoffTime: ["kickoffTime", "开赛时间", "时间"], saleStopTime: ["saleStopTime", "停售时间"], playTypes: ["playTypes", "玩法"], source: ["source", "来源"], saleStatus: ["saleStatus", "销售状态"], periodNumber: ["periodNumber", "期号"], externalFixtureId: ["externalFixtureId", "fixtureId", "比赛ID"] };
    const at = (values: string[], key: keyof OfficialMarketMatchInput) => { const index = aliases[key].map((name) => headers.indexOf(name)).find((value) => value >= 0) ?? -1; return index < 0 ? "" : values[index]?.trim() ?? ""; };
    return lines.slice(1).map((line) => { const values = line.split(","); return { marketType: at(values, "marketType").toUpperCase() as OfficialMarketType, businessDate: at(values, "businessDate"), officialCode: at(values, "officialCode"), leagueName: at(values, "leagueName"), homeTeamName: at(values, "homeTeamName"), awayTeamName: at(values, "awayTeamName"), kickoffTime: at(values, "kickoffTime"), saleStopTime: at(values, "saleStopTime") || null, playTypes: at(values, "playTypes").split("|").filter(Boolean), source: at(values, "source") || "OFFICIAL_IMPORT", saleStatus: at(values, "saleStatus") || undefined, periodNumber: at(values, "periodNumber") || null, externalFixtureId: at(values, "externalFixtureId") || null }; });
  }

  async status(businessDate: string) {
    const entries = await this.prisma.officialMarketEntry.findMany({ where: { businessDate }, select: { marketType: true, matchStatus: true, matchId: true } });
    const summarize = (type: OfficialMarketType) => { const rows = entries.filter((row) => row.marketType === type); return { imported: rows.length, matched: rows.filter((row) => row.matchStatus === "MATCHED").length, unmatched: rows.filter((row) => row.matchStatus === "UNMATCHED").length, ambiguous: rows.filter((row) => row.matchStatus === "AMBIGUOUS").length }; };
    const jc = new Set(entries.filter((row) => row.marketType === "JINGCAI" && row.matchId).map((row) => row.matchId!));
    const bd = new Set(entries.filter((row) => row.marketType === "BEIDAN" && row.matchId).map((row) => row.matchId!));
    const overlap = [...jc].filter((id) => bd.has(id)).length;
    return { businessDate, jingcai: summarize("JINGCAI"), beidan: summarize("BEIDAN"), overlap, union: jc.size + bd.size - overlap };
  }

  unmatched(businessDate: string, marketType?: OfficialMarketType) {
    return this.prisma.officialMarketEntry.findMany({
      where: { businessDate, ...(marketType ? { marketType } : {}), matchStatus: { in: ["UNMATCHED", "AMBIGUOUS"] } },
      select: { marketType: true, officialCode: true, leagueName: true, homeTeamName: true, awayTeamName: true, kickoffTime: true, matchStatus: true, matchReason: true },
      orderBy: [{ marketType: "asc" }, { kickoffTime: "asc" }, { officialCode: "asc" }],
    });
  }

  private async upsertRelation(input: OfficialMarketMatchInput, matchId: number) {
    if (input.marketType === "JINGCAI") await this.prisma.jingcaiMatch.upsert({ where: { jingcaiCode: input.officialCode }, update: { matchId, leagueName: input.leagueName, homeTeam: input.homeTeamName, awayTeam: input.awayTeamName, stopTime: input.saleStopTime ? this.date(input.saleStopTime) : null, playTypes: input.playTypes ?? [], status: input.saleStatus ?? "ON_SALE" }, create: { matchId, jingcaiCode: input.officialCode, leagueName: input.leagueName, homeTeam: input.homeTeamName, awayTeam: input.awayTeamName, saleTime: new Date(), stopTime: input.saleStopTime ? this.date(input.saleStopTime) : null, playTypes: input.playTypes ?? [], status: input.saleStatus ?? "ON_SALE" } });
    else await this.prisma.beidanMatch.upsert({ where: { beidanCode: input.officialCode }, update: { matchId, leagueName: input.leagueName, homeTeam: input.homeTeamName, awayTeam: input.awayTeamName, status: input.saleStatus ?? "ON_SALE" }, create: { matchId, beidanCode: input.officialCode, leagueName: input.leagueName, homeTeam: input.homeTeamName, awayTeam: input.awayTeamName, saleTime: new Date(), status: input.saleStatus ?? "ON_SALE" } });
  }
  private async clearRelation(input: OfficialMarketMatchInput) {
    if (input.marketType === "JINGCAI") await this.prisma.jingcaiMatch.deleteMany({ where: { jingcaiCode: input.officialCode } });
    else await this.prisma.beidanMatch.deleteMany({ where: { beidanCode: input.officialCode } });
  }
  private validate(input: OfficialMarketMatchInput) { if (!(["JINGCAI", "BEIDAN"] as string[]).includes(input.marketType) || !/^\d{4}-\d{2}-\d{2}$/.test(input.businessDate) || !input.officialCode || !input.homeTeamName || !input.awayTeamName || Number.isNaN(this.date(input.kickoffTime).getTime())) throw new BadRequestException("官方赛事数据字段无效"); }
  private date(value: string) { const parsed = /(?:Z|[+-]\d{2}:?\d{2})$/.test(value) ? new Date(value) : new Date(value.replace(" ", "T") + "+08:00"); return parsed; }
  private beijingDate(value: Date) { return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(value); }
}
