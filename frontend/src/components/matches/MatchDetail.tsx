import { MatchDetailPage } from "@/components/match-detail/MatchDetailPage";

/** Compatibility route: both /match/:id and /matches/:id use the same real-data detail page. */
export function MatchDetail({ matchId }: { matchId: string }) {
  return <MatchDetailPage id={matchId}/>;
}
