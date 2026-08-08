import { Injectable } from "@nestjs/common";
import type { FootballProvider } from "./football-provider.interface";

@Injectable()
export class MockFootballProvider implements FootballProvider {
  readonly providerName = "mock";
  private oddsTick = 0;
  private readonly match = { fixture_id: "mock-city-chelsea", competition: "英格兰超级联赛", kickoff: "2026-08-06T19:00:00.000Z", state: "LIVE", clock: 67, score_home: 2, score_away: 1, home: { team_name: "曼彻斯特城", nation: "英格兰", rank: 1 }, away: { team_name: "切尔西", nation: "英格兰", rank: 12 } };

  async getTodayMatches() { return [this.match]; }
  async getMatchDetail(id: string) { return id === this.match.fixture_id ? this.match : null; }
  async getTeam(id: string) { return [this.match.home, this.match.away].find((team) => team.team_name === id) ?? null; }
  async getOdds(id: string) {
    if (id !== this.match.fixture_id) return [];
    const tick = this.oddsTick++ % 3; const lines = [-0.5, -0.75, -1];
    return [
      { fixture_id: id, market_code: "ASIAN_HANDICAP", bookmaker: "Mock Provider", handicap: lines[tick], price_home: [0.94, 0.92, 0.90][tick], price_away: [0.92, 0.94, 0.96][tick] },
      { fixture_id: id, market_code: "EUROPEAN_ODDS", bookmaker: "Mock Provider", price_home: [1.62, 1.55, 1.48][tick], price_draw: [4.2, 4.35, 4.5][tick], price_away: [6.1, 6.5, 7.0][tick] },
      { fixture_id: id, market_code: "OVER_UNDER", bookmaker: "Mock Provider", handicap: tick < 2 ? 2.75 : 3, price_home: [0.94, 0.90, 0.86][tick], price_away: [0.92, 0.96, 1.0][tick] },
    ];
  }
  async getNews(id: string) { return id === this.match.fixture_id ? [{ fixture_id: id, category: "NEWS", headline: "Mock 数据流正常", body: "盘口与比分由本地模拟数据源提供。", priority: 1 }] : []; }
}
