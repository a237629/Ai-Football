import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { ProviderFactory } from "./provider.factory";

@Injectable()
export class DataSourceService {
  constructor(private readonly prisma: PrismaService, private readonly factory: ProviderFactory) {}

  async findAll() {
    const configs = await this.prisma.dataProviderConfig.findMany({ orderBy: [{ priority: "desc" }, { id: "asc" }] });
    return configs.map((item) => ({ id: item.id, name: item.name, type: item.providerType, enabled: item.enabled, apiBaseUrl: item.apiBaseUrl, priority: item.priority, createdAt: item.createdAt, updatedAt: item.updatedAt }));
  }

  async test() {
    const startedAt = Date.now();
    try {
      const active = await this.factory.getProvider();
      const rawMatches = await active.provider.getTodayMatches();
      rawMatches.forEach((raw) => active.adapter.normalizeMatch(raw));
      return { status: "success", provider: active.config.name, latency: `${Date.now() - startedAt}ms`, matchesCount: rawMatches.length };
    } catch (error) {
      return { status: "failed", provider: "unknown", latency: `${Date.now() - startedAt}ms`, matchesCount: 0, message: error instanceof Error ? error.message : String(error) };
    }
  }

  async testApiFootball() {
    const startedAt = Date.now();
    try {
      const active = await this.factory.getApiFootballProvider();
      const matches = await active.provider.getTodayMatches();
      matches.forEach((raw) => active.adapter.normalizeMatch(raw));
      return { status: "success", provider: "api-football", matches: matches.length, latency: `${Date.now() - startedAt}ms` };
    } catch (error) {
      return { status: "error", message: error instanceof Error ? error.message : String(error) };
    }
  }
}
