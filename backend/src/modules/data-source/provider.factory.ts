import { Injectable, Logger } from "@nestjs/common";
import type { DataProviderConfig } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { MockFootballAdapter } from "../data-provider/adapters/mock-football.adapter";
import type { FootballDataAdapter } from "../data-provider/providers/football-data.adapter.interface";
import type { FootballProvider } from "../data-provider/providers/football-provider.interface";
import { MockFootballProvider } from "../data-provider/providers/mock-football.provider";
import { ApiFootballProvider } from "../data-provider/providers/api-football.provider";
import { ApiFootballAdapter } from "../data-provider/adapters/api-football.adapter";

export type ActiveProvider = { config: DataProviderConfig; provider: FootballProvider; adapter: FootballDataAdapter };

@Injectable()
export class ProviderFactory {
  private readonly logger = new Logger(ProviderFactory.name);
  constructor(private readonly prisma: PrismaService, private readonly mockProvider: MockFootballProvider, private readonly mockAdapter: MockFootballAdapter, private readonly apiFootballProvider: ApiFootballProvider, private readonly apiFootballAdapter: ApiFootballAdapter) {}

  async getProvider(): Promise<ActiveProvider> {
    const requested = await this.prisma.dataProviderConfig.findFirst({ where: { enabled: true }, orderBy: [{ priority: "desc" }, { id: "asc" }] });
    if (requested?.providerType === "MOCK") return this.getMockProvider();
    if (requested?.providerType === "API_FOOTBALL") {
      this.apiFootballProvider.configure(requested);
      return { config: requested, provider: this.apiFootballProvider, adapter: this.apiFootballAdapter };
    }
    if (requested) this.logger.warn(`数据源 ${requested.name} 尚未安装实现，自动回退 Mock Provider`);
    return this.getMockProvider();
  }

  async getMockProvider(): Promise<ActiveProvider> {
    if (!this.isMockEnabled()) throw new Error("Mock Provider 已禁用");
    const fallback = await this.prisma.dataProviderConfig.findFirst({ where: { providerType: "MOCK" }, orderBy: { priority: "desc" } });
    if (!fallback) throw new Error("未配置可用的 Mock Provider");
    return { config: fallback, provider: this.mockProvider, adapter: this.mockAdapter };
  }

  isMockEnabled() {
    return process.env.ENABLE_MOCK?.trim().toLowerCase() === "true";
  }

  async getApiFootballProvider(): Promise<ActiveProvider> {
    const config = await this.prisma.dataProviderConfig.findFirst({ where: { providerType: "API_FOOTBALL" }, orderBy: { priority: "desc" } });
    if (!config) throw new Error("未找到 API Football 配置");
    this.apiFootballProvider.configure(config);
    return { config, provider: this.apiFootballProvider, adapter: this.apiFootballAdapter };
  }
}
