import type { OfficialMarketMatchInput } from "../dto/official-market-match.input";

export type OfficialMarketSnapshotPayload = {
  source: string;
  rawPayload: string;
};

export interface OfficialMarketProvider {
  fetchMatches(businessDate: string): Promise<OfficialMarketMatchInput[]>;
  getLastSnapshot(): OfficialMarketSnapshotPayload | null;
}
