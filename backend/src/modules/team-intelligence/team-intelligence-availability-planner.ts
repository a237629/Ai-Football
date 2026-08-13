import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";

export type AvailabilityRefreshNode = "T_24H" | "T_6H" | "T_1H";
export type AvailabilityPlanItem = {
  businessDate: string;
  refreshNode: AvailabilityRefreshNode;
  naturalDate: string;
  fixtureCount: number;
  dueFixtureCount: number;
  earliestKickoff: string;
  latestKickoff: string;
  minutesToNearestKickoff: number;
  cursorKey: string;
};

const nodes: Array<{ refreshNode: AvailabilityRefreshNode; minutes: number; priority: number }> = [
  { refreshNode: "T_1H", minutes: 60, priority: 3 },
  { refreshNode: "T_6H", minutes: 360, priority: 2 },
  { refreshNode: "T_24H", minutes: 1440, priority: 1 },
];

@Injectable()
export class TeamIntelligenceAvailabilityPlanner {
  constructor(private readonly prisma: PrismaService) {}

  async plan(businessDate: string, now = new Date(), completed = new Set<string>()) {
    const entries = await this.prisma.officialMarketEntry.findMany({
      where: { businessDate, matchId: { not: null } },
      include: { match: { select: { id: true, matchTimeUTC: true, dataSources: true } } },
      orderBy: { kickoffTime: "asc" },
    });
    const fixtures = [...new Map(entries.filter((entry) => entry.match).map((entry) => [entry.matchId, entry.match!])).values()];
    const byDate = new Map<string, typeof fixtures>();
    for (const fixture of fixtures) {
      if (!fixture.dataSources.some((source) => /api.?football/i.test(source.providerName))) continue;
      const date = this.beijingDate(fixture.matchTimeUTC);
      const values = byDate.get(date) ?? [];
      values.push(fixture);
      byDate.set(date, values);
    }
    const due: AvailabilityPlanItem[] = [];
    const inspected: Array<Record<string, unknown>> = [];
    for (const [naturalDate, dateFixtures] of byDate) {
      const minutes = dateFixtures.map((fixture) => (fixture.matchTimeUTC.getTime() - now.getTime()) / 60_000);
      const future = minutes.filter((value) => value > 0);
      const selected = nodes.find((node) => future.some((value) => value <= node.minutes));
      inspected.push({ naturalDate, fixtureCount: dateFixtures.length, futureFixtureCount: future.length, nearestKickoffMinutes: future.length ? Math.min(...future) : null, selectedNode: selected?.refreshNode ?? null });
      if (!selected) continue;
      const cursorKey = `${businessDate}:${selected.refreshNode}:${naturalDate}`;
      if (completed.has(cursorKey)) continue;
      const dueFixtureCount = future.filter((value) => value <= selected.minutes).length;
      due.push({ businessDate, refreshNode: selected.refreshNode, naturalDate, fixtureCount: dateFixtures.length, dueFixtureCount, earliestKickoff: dateFixtures[0].matchTimeUTC.toISOString(), latestKickoff: dateFixtures.at(-1)!.matchTimeUTC.toISOString(), minutesToNearestKickoff: Math.round(Math.min(...future)), cursorKey });
    }
    return { businessDate, now: now.toISOString(), officialFixtures: fixtures.length, naturalDates: [...byDate.keys()], inspected, due: due.sort((left, right) => nodes.findIndex((node) => node.refreshNode === left.refreshNode) - nodes.findIndex((node) => node.refreshNode === right.refreshNode)) };
  }

  private beijingDate(value: Date) {
    return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(value);
  }
}
