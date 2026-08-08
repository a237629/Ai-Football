import { MatchDetail } from "@/components/matches/MatchDetail";

export default async function MatchDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MatchDetail matchId={id} />;
}
