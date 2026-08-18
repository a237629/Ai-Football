import type { PreMatchNode } from "./odds-prematch-request-planner.service";

export const PREMATCH_WORKER_STATES = ["PLANNED", "REQUESTING", "SOURCE_SUCCESS", "PARSED", "PERSISTED", "COMMITTED", "FAILED"] as const;
export type PreMatchWorkerState = typeof PREMATCH_WORKER_STATES[number];

export type PreMatchFailureKind =
  | "NETWORK_TIMEOUT"
  | "SOURCE_5XX"
  | "RATE_LIMITED"
  | "LIMIT_REACHED"
  | "NON_RETRYABLE_CONFIG"
  | "SOURCE_NO_ODDS"
  | "FIXTURE_NOT_FOUND"
  | "ADAPTER_PARSE_ERROR"
  | "DATABASE_TRANSACTION_FAILED";

export type NodeDisposition = "NODE_COMMITTED" | "NO_ODDS_OBSERVED" | "NOT_SUBMITTED";

export type PreMatchCursorResult = {
  state: PreMatchWorkerState;
  node: PreMatchNode;
  nodeDisposition: NodeDisposition;
  failureKind?: PreMatchFailureKind;
  retryable: boolean;
  observedAt: string;
};

export const PREMATCH_FAILURE_POLICY: Record<PreMatchFailureKind, { retryable: boolean; classification: "RETRYABLE" | "NON_RETRYABLE" | "SOURCE_NO_ODDS" | "BUDGET_BLOCKED"; submitNode: boolean }> = {
  NETWORK_TIMEOUT: { retryable: true, classification: "RETRYABLE", submitNode: false },
  SOURCE_5XX: { retryable: true, classification: "RETRYABLE", submitNode: false },
  RATE_LIMITED: { retryable: true, classification: "BUDGET_BLOCKED", submitNode: false },
  LIMIT_REACHED: { retryable: false, classification: "BUDGET_BLOCKED", submitNode: false },
  NON_RETRYABLE_CONFIG: { retryable: false, classification: "NON_RETRYABLE", submitNode: false },
  SOURCE_NO_ODDS: { retryable: false, classification: "SOURCE_NO_ODDS", submitNode: false },
  FIXTURE_NOT_FOUND: { retryable: false, classification: "NON_RETRYABLE", submitNode: false },
  ADAPTER_PARSE_ERROR: { retryable: false, classification: "NON_RETRYABLE", submitNode: false },
  DATABASE_TRANSACTION_FAILED: { retryable: true, classification: "RETRYABLE", submitNode: false },
};

// Frozen transaction boundary for the future worker. The final four operations
// are mandatory atomic work; bookmaker/market-definition upserts join the same
// transaction when their identities do not already exist.
export const PREMATCH_ATOMIC_WRITES = [
  "BOOKMAKER_UPSERT",
  "MARKET_DEFINITION_UPSERT",
  "SNAPSHOT_AND_SELECTIONS",
  "LATEST_ADVANCE",
  "CURSOR_NODE_COMMIT",
] as const;

