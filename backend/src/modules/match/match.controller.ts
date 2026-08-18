import { Controller, Get, Param, ParseIntPipe, Query } from "@nestjs/common";
import { MatchService } from "./match.service";
import { OddsService } from "../odds/odds.service";
import { OfficialMatchListService } from "./official-match-list.service";

@Controller(["matches", "api/matches"])
export class MatchController {
  constructor(
    private readonly matchService: MatchService,
    private readonly oddsService: OddsService,
    private readonly officialList: OfficialMatchListService,
  ) {}

  @Get()
  findToday(@Query("date") date?: string) { return this.officialList.activeResponse("all", date); }

  @Get("today")
  findTodayExplicit(@Query("date") date?: string) { return this.officialList.activeResponse("all", date); }

  @Get("filter-status")
  filterStatus() { return this.matchService.getFilterStatus(); }

  @Get("debug/today")
  debugToday() { return this.matchService.getTodayDebug(); }

  @Get("history")
  history(@Query("date") date?: string) { return this.officialList.historyResponse(date); }

  @Get("live")
  live(@Query("date") date?: string) { return this.officialList.liveResponse(date); }

  @Get("jingcai")
  jingcai(@Query("date") date?: string) { return this.officialList.activeResponse("jingcai", date); }

  @Get("beidan")
  beidan(@Query("date") date?: string) { return this.officialList.activeResponse("beidan", date); }

  @Get(":id")
  async findOne(@Param("id", ParseIntPipe) id: number) {
    if (id < 0) {
      const aggregateId = id <= -100_000_001 ? BigInt(Math.abs(id) - 100_000_000) : null;
      const official = aggregateId ? await this.officialList.detailForAggregate(aggregateId) : await this.officialList.detailForOfficialEntry(Math.abs(id));
      if (!official) return this.matchService.findOne(id);
      if (official.aggregatedMatchId != null) {
        const detail = await this.matchService.findOne(official.aggregatedMatchId);
        return {
          ...detail,
          id: official.detailMatchId,
          matchId: official.aggregatedMatchId,
          aggregatedMatchId: official.aggregatedMatchId,
          detailMatchId: official.detailMatchId,
          aggregateId: official.aggregateId,
          providerFixtureId: official.providerFixtureId,
          displayCode: official.displayCode,
          lotteryCodes: official.lotteryCodes,
          oddsSource: official.oddsSource ?? (official.markets.beidan ? "BD" : null),
          oddsAvailable: official.oddsAvailable,
          resolutionLevel: official.resolutionLevel,
          sportteryOdds: official.sportteryOdds,
          officialMarkets: official.lotteryCodes.map((item) => item.type === "JC" ? "JINGCAI" : "BEIDAN"),
          officialCodes: Object.fromEntries(official.lotteryCodes.map((item) => [item.type === "JC" ? "JINGCAI" : "BEIDAN", item.code])),
          jingcaiCode: official.officialNumbers.jingcai ?? null,
          beidanCode: official.officialNumbers.beidan ?? null,
        };
      }
      return {
        id: official.detailMatchId, matchId: official.detailMatchId, aggregatedMatchId: official.aggregatedMatchId ?? official.detailMatchId, detailMatchId: official.detailMatchId,
        aggregateId: official.aggregateId,
        providerFixtureId: official.providerFixtureId,
        displayCode: official.displayCode, lotteryCodes: official.lotteryCodes,
        oddsSource: official.oddsSource ?? (official.markets.beidan ? "BD" : null),
        oddsAvailable: official.oddsAvailable, sportteryOdds: official.sportteryOdds,
        resolutionLevel: official.resolutionLevel, resolutionMessage: "基础数据已就绪，部分数据接入中",
        league: official.league.nameZh, leagueNameZh: official.league.nameZh, leagueLogo: official.league.logo,
        leagueId: official.league.id, competitionId: official.league.id, competitionCategory: official.league.nameZh, competitionNameZh: official.league.nameZh,
        homeTeam: { id: official.homeTeam.id ?? official.detailMatchId * 2, name: official.homeTeam.nameZh, nameZh: official.homeTeam.nameZh, logo: official.homeTeam.logo, logoUrl: official.homeTeam.logo, country: "", ranking: null },
        awayTeam: { id: official.awayTeam.id ?? official.detailMatchId * 2 - 1, name: official.awayTeam.nameZh, nameZh: official.awayTeam.nameZh, logo: official.awayTeam.logo, logoUrl: official.awayTeam.logo, country: "", ranking: null },
        homeTeamLogo: official.homeTeam.logo, awayTeamLogo: official.awayTeam.logo,
        matchTimeUTC: official.kickoffTimeUtc, matchTimeBeijing: official.kickoffTimeBeijing, kickoffTimeBeijing: official.kickoffTimeBeijing,
        status: official.status === "MATCHING" ? "SCHEDULED" : official.status,
        statusLabel: official.status === "LIVE" ? "进行中" : official.status === "FINISHED" ? "已结束" : "未开始",
        statusDisplay: official.statusDisplay, statusDetail: official.statusDetail, dataFreshness: official.dataFreshness,
        homeScore: official.score?.home ?? 0, awayScore: official.score?.away ?? 0, minute: official.minute,
        officialMarkets: official.lotteryCodes.map((item) => item.type === "JC" ? "JINGCAI" : "BEIDAN"),
        officialCodes: Object.fromEntries(official.lotteryCodes.map((item) => [item.type === "JC" ? "JINGCAI" : "BEIDAN", item.code])),
        jingcaiCode: official.officialNumbers.jingcai ?? null, beidanCode: official.officialNumbers.beidan ?? null,
        isJczq: official.markets.jingcai, isBjd: official.markets.beidan, jczqType: null, isRealData: true,
        aiScore: 0, recommendation: "数据正在接入", confidence: null, risk: "UNKNOWN", handicap: null, odds: null,
        oddsHistory: [], handicapHistory: [], aiAnalysis: null, news: [], riskWarnings: [],
        teamIntelligence: { status: "PARTIAL", message: "数据正在接入" },
      };
    }
    const [detail, aggregated] = await Promise.all([this.matchService.findOne(id), this.officialList.detailForMatch(id)]);
    if (!aggregated) return detail;
    const oddsSource = aggregated.oddsSource ?? (aggregated.markets.beidan ? "BD" : null);
    return {
      ...detail,
      id: aggregated.matchId ?? detail.id,
      matchId: aggregated.matchId ?? detail.id,
      aggregatedMatchId: aggregated.aggregatedMatchId ?? detail.id,
      detailMatchId: aggregated.detailMatchId,
      aggregateId: aggregated.aggregateId,
      providerFixtureId: aggregated.providerFixtureId,
      displayCode: aggregated.displayCode,
      lotteryCodes: aggregated.lotteryCodes,
      oddsSource,
      oddsAvailable: aggregated.oddsAvailable,
      resolutionLevel: aggregated.resolutionLevel,
      resolutionMessage: aggregated.resolutionLevel === "FULL" ? "完整数据已就绪" : "部分数据接入中",
      sportteryOdds: aggregated.sportteryOdds,
      officialMarkets: aggregated.lotteryCodes.map((item) => item.type === "JC" ? "JINGCAI" : "BEIDAN"),
      officialCodes: Object.fromEntries(aggregated.lotteryCodes.map((item) => [item.type === "JC" ? "JINGCAI" : "BEIDAN", item.code])),
      jingcaiCode: aggregated.officialNumbers.jingcai ?? null,
      beidanCode: aggregated.officialNumbers.beidan ?? null,
    };
  }

  @Get(":id/odds-history")
  findOddsHistory(@Param("id", ParseIntPipe) id: number) { return this.oddsService.findHistory(id); }
}
