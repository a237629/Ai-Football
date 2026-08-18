import type { PrismaService } from "../../prisma/prisma.service";

export const DAILY_BOOTSTRAP_LOG_TYPE = "DAILY_OFFICIAL_BOOTSTRAP";

export type BusinessDayDataState = "DATA_INITIALIZING" | "READY" | "NO_OFFICIAL_MARKETS" | "SOURCE_ERROR";

export async function readBusinessDayBootstrapState(prisma: PrismaService, businessDate: string) {
  const logs = await prisma.syncLog.findMany({
    where: {
      provider: "DAILY_BOOTSTRAP",
      type: DAILY_BOOTSTRAP_LOG_TYPE,
      message: { contains: `\"businessDate\":\"${businessDate}\"` },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: { createdAt: true, requestCount: true, status: true, message: true },
  });
  const parsed = logs.map((log) => ({ ...log, payload: parse(log.message) }));
  const latest = parsed[0] ?? null;
  const ready = parsed.find((log) => log.payload.bootstrapStatus === "BUSINESS_DAY_READY") ?? null;
  const noMarkets = latest?.payload.bootstrapStatus === "NO_CURRENT_OFFICIAL_MARKETS";
  const sourceError = ["SOURCE_ERROR", "PARSE_ERROR", "PARTIAL_SOURCE_ERROR", "BOOTSTRAP_FAILED"].includes(String(latest?.payload.bootstrapStatus));
  const dataState: BusinessDayDataState = ready ? "READY" : noMarkets ? "NO_OFFICIAL_MARKETS" : sourceError ? "SOURCE_ERROR" : "DATA_INITIALIZING";
  return {
    businessDate,
    ready: Boolean(ready),
    dataState,
    bootstrapStatus: latest?.payload.bootstrapStatus ?? "NOT_STARTED",
    latestAt: latest?.createdAt.toISOString() ?? null,
    readyAt: ready?.createdAt.toISOString() ?? null,
    latestPayload: latest?.payload ?? null,
  };
}

export async function isBusinessDayReady(prisma: PrismaService, businessDate: string) {
  return (await readBusinessDayBootstrapState(prisma, businessDate)).ready;
}

function parse(value: string) {
  try { return JSON.parse(value) as Record<string, any>; }
  catch { return {} as Record<string, any>; }
}

