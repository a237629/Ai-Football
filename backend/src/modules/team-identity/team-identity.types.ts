export type TeamIdentityLevel =
  | "EXACT_ID"
  | "VERIFIED_ALIAS"
  | "TRANSLATION_ALIAS"
  | "NORMALIZED_ALIAS"
  | "TIME_PAIR_CANDIDATE"
  | "UNKNOWN";

export type TeamIdentityMatch = {
  matched: boolean;
  eligibleForAutoMatch: boolean;
  level: TeamIdentityLevel;
  confidence: number;
  identityKey: string | null;
  evidence: string;
};

export type LeagueIdentityMatch = {
  matched: boolean;
  identityKey: string | null;
  evidence: string;
};
