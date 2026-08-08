import { MatchStatus } from "@prisma/client";

export type MappedMatchStatus = {
  status: MatchStatus;
  detail: string;
  terminal: boolean;
};

export class MatchStatusMapper {
  static map(apiStatus?: string | null): MappedMatchStatus {
    const detail = String(apiStatus ?? "TBD").toUpperCase();
    if (["1H", "HT", "2H", "ET", "BT", "P", "SUSP", "INT", "LIVE"].includes(detail)) {
      return { status: MatchStatus.LIVE, detail, terminal: false };
    }
    if (["FT", "AET", "PEN", "AWD", "WO"].includes(detail)) {
      return { status: MatchStatus.FINISHED, detail, terminal: true };
    }
    if (detail === "PST") return { status: MatchStatus.POSTPONED, detail, terminal: true };
    if (["CANC", "ABD"].includes(detail)) return { status: MatchStatus.CANCELLED, detail, terminal: true };
    return { status: MatchStatus.SCHEDULED, detail, terminal: false };
  }
}
