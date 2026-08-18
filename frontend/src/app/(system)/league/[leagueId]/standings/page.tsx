import { LeagueStandingsPage } from "@/components/team-intelligence/LeagueStandingsPage";

export default async function Page({ params, searchParams }: { params: Promise<{ leagueId: string }>; searchParams: Promise<{ season?: string }> }) {
  const [{ leagueId }, query] = await Promise.all([params, searchParams]);
  const season = query.season == null ? undefined : Number(query.season);
  return <LeagueStandingsPage leagueId={Number(leagueId)} season={Number.isInteger(season) ? season : undefined}/>;
}
