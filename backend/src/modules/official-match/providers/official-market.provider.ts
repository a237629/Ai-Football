import type { OfficialMarketMatchInput } from "../dto/official-market-match.input";

export type OfficialMarketSnapshotPayload = {
  source: string;
  rawPayload: string;
};

export type OfficialMarketFetchInfo = {
  feedMatches: number;
  businessWindowMatches: number;
};

export interface OfficialMarketProvider {
  fetchMatches(businessDate: string): Promise<OfficialMarketMatchInput[]>;
  getLastSnapshot(): OfficialMarketSnapshotPayload | null;
  getLastFetchInfo(): OfficialMarketFetchInfo | null;
}
