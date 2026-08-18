import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { externalSchedulersDisabled, sportterySchedulerDisabled } from "./common/scheduler/scheduler-flags";
import { PrismaService } from "./prisma/prisma.service";
import { productionEnvironmentStatus } from "./common/production-environment";

@Controller()
export class AppController {
  constructor(private readonly prisma: PrismaService) {}
  @Get()
  getStatus() {
    return {
      name: "AI Football Trading Lab API",
      status: "ok",
      schedulerSafety: {
        externalSchedulersDisabled: externalSchedulersDisabled(),
        sportterySchedulerDisabled: sportterySchedulerDisabled(),
      },
    };
  }

  @Get("health")
  async health() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      const config = process.env.NODE_ENV === "production" ? productionEnvironmentStatus() : { configured: true, missing: [], mismatches: [], unsafe: [] };
      if (!config.configured) throw new Error("CONFIG_INVALID");
      return { status: "ok", process: "UP", database: "UP", config: "CONFIGURED", timestamp: new Date().toISOString() };
    } catch {
      throw new ServiceUnavailableException({ status: "degraded", process: "UP", database: "DOWN_OR_CONFIG_INVALID" });
    }
  }
}
