import { createHash } from "node:crypto";
import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export type RawReplaySource = {
  id: bigint;
  businessDate: string;
  source: string;
  endpoint: string;
  fetchedAt: Date;
  rawPayload: string;
  payloadHash: string;
  parseStatus: string;
};

@Injectable()
export class SportteryOddsRawService {
  constructor(private readonly prisma: PrismaService) {}

  async captureLatestOfficial(businessDate: string): Promise<RawReplaySource> {
    const source = await this.prisma.officialMarketSnapshot.findFirst({
      where: { marketType: "JINGCAI", businessDate },
      orderBy: { fetchedAt: "desc" },
    });
    if (!source) throw new NotFoundException("SPORTTERY_RAW_RESPONSE_NOT_FOUND");
    const payloadHash = createHash("sha256").update(source.rawPayload).digest("hex");
    return this.prisma.sportteryOddsRawSnapshot.upsert({
      where: { businessDate_payloadHash: { businessDate, payloadHash } },
      create: {
        businessDate,
        source: "SPORTTERY_OFFICIAL",
        endpoint: this.endpointName(source.source),
        requestMethod: "GET",
        requestHeaders: { accept: "application/json", conditionalHeaders: "REDACTED" } as Prisma.InputJsonValue,
        httpStatus: 200,
        contentType: "application/json",
        responseLength: Buffer.byteLength(source.rawPayload),
        rawPayload: source.rawPayload,
        payloadHash,
        fetchedAt: source.fetchedAt,
        parseStatus: "PENDING",
      },
      update: { responseLength: Buffer.byteLength(source.rawPayload), fetchedAt: source.fetchedAt },
    });
  }

  async latestReplay(businessDate: string): Promise<RawReplaySource> {
    const raw = await this.prisma.sportteryOddsRawSnapshot.findFirst({ where: { businessDate }, orderBy: { fetchedAt: "desc" } });
    return raw ?? this.captureLatestOfficial(businessDate);
  }

  async markParsed(id: bigint, status: "PARSED" | "PARSE_FAILED", parseError?: string) {
    await this.prisma.sportteryOddsRawSnapshot.update({ where: { id }, data: { parseStatus: status, parseError: parseError ?? null } });
  }

  private endpointName(value: string) {
    try { return new URL(value).pathname.split("/").at(-1) ?? "getMatchListV1.qry"; }
    catch { return "getMatchListV1.qry"; }
  }
}
