export const HISTORICAL_OPPONENT_EVIDENCE = "PROVIDER_FIXTURE_PARTICIPANT" as const;

export function providerBackedCanonicalName(providerName: string, providerTeamId: string, sameCanonicalNameExists: boolean) {
  if (!providerTeamId) throw new Error("PROVIDER_TEAM_ID_REQUIRED");
  return sameCanonicalNameExists ? `${providerName} · API ${providerTeamId}` : providerName;
}

export function assertCanonicalTeamGrowth(createdProviderBackedTeams: number, distinctUnknownProviderTeamIds: number) {
  if (createdProviderBackedTeams > distinctUnknownProviderTeamIds) throw new Error("CANONICAL_TEAM_EXPLOSION_GUARD");
  return true;
}

export function uniqueProviderFixtureIds(ids: string[]) {
  return [...new Set(ids.filter(Boolean))];
}

export function isHistoricalFixtureEligible(status: string, kickoff: Date, generatedAt: Date) {
  return status === "FINISHED" && kickoff.getTime() < generatedAt.getTime();
}
