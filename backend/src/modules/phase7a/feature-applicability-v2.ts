export type FeatureStatus = "AVAILABLE" | "MISSING" | "UNKNOWN" | "NOT_APPLICABLE";

export type StandingApplicabilityInput = {
  hasHomeStanding: boolean;
  hasAwayStanding: boolean;
  schedulerCompleted: boolean;
  providerResult: "SUCCESS" | "NO_DATA" | "HTTP_ERROR" | "TIMEOUT" | "QUOTA_BLOCKED" | "SEASON_REQUIRED" | "TEAM_MAPPING_REQUIRED" | "NOT_RUN";
  competition: string;
  stage: string | null;
};

export function standingApplicabilityV2(input: StandingApplicabilityInput): { status: FeatureStatus; reason: string } {
  if (input.hasHomeStanding && input.hasAwayStanding) return { status: "AVAILABLE", reason: "HOME_AND_AWAY_STANDINGS_AVAILABLE" };
  if (!input.schedulerCompleted) return { status: "MISSING", reason: "STANDINGS_SCHEDULER_NOT_COMPLETED" };
  if (input.providerResult === "NO_DATA") return { status: "NOT_APPLICABLE", reason: "PROVIDER_CONFIRMED_COMPETITION_HAS_NO_TABLE" };
  if (input.providerResult === "TEAM_MAPPING_REQUIRED") return { status: "MISSING", reason: "TEAM_MAPPING_REQUIRED" };
  if (input.providerResult === "SEASON_REQUIRED") return { status: "MISSING", reason: "SEASON_REQUIRED" };
  if (["HTTP_ERROR", "TIMEOUT", "QUOTA_BLOCKED"].includes(input.providerResult)) return { status: "MISSING", reason: `PROVIDER_${input.providerResult}` };
  return { status: "MISSING", reason: "STANDINGS_DATA_INCOMPLETE" };
}

