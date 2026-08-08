import { createHash } from "node:crypto";
import type { OddsFreshnessStatus, OddsSnapshotV2Dto } from "../contracts/odds-v2.contract";

export function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function normalizeLine(raw: unknown): { lineValue: number | null; lineRaw: string | null; lineKey: string } {
  const text = raw === null || raw === undefined ? "" : String(raw).trim();
  if (!text || /^(null|undefined|n\/a)$/i.test(text)) return { lineValue: null, lineRaw: null, lineKey: "NO_LINE" };
  const match = text.replace(/,/g, ".").match(/[+-]?\d+(?:\.\d+)?/);
  if (!match) return { lineValue: null, lineRaw: text, lineKey: `RAW:${slug(text)}` };
  const lineValue = Number(match[0]);
  return { lineValue, lineRaw: text, lineKey: canonicalDecimal(lineValue) };
}

export function extractLine(value: unknown, handicap: unknown, marketKey: string) {
  const direct = normalizeLine(handicap);
  if (direct.lineKey !== "NO_LINE") return direct;
  if (!/ASIAN_HANDICAP|OVER_UNDER|HANDICAP_RESULT|SPORTTERY_HHAD/.test(marketKey)) return direct;
  return normalizeLine(value);
}

export function slug(value: unknown) {
  const normalized = String(value ?? "").trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return normalized || "UNKNOWN";
}

export function canonicalDecimal(value: number) {
  if (Object.is(value, -0)) return "0";
  return String(Number(value.toFixed(4)));
}

export function isoOrNull(value: unknown): string | null {
  if (!value) return null;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function payloadHash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export function identityKey(parts: Array<string | number | null | undefined>) {
  return parts.map((part) => part === null || part === undefined || part === "" ? "NULL" : String(part)).join("|");
}

export function freshness(capturedAt: string, sourceUpdatedAt: string | null, phase: "PRE_MATCH" | "LIVE", thresholdSeconds?: number) {
  const threshold = thresholdSeconds ?? (phase === "LIVE" ? 120 : 600);
  const reference = sourceUpdatedAt ?? capturedAt;
  const ageSeconds = Math.max(0, (Date.now() - new Date(reference).getTime()) / 1000);
  const status: OddsFreshnessStatus = Number.isFinite(ageSeconds) ? (ageSeconds <= threshold ? "CURRENT" : "STALE") : "UNKNOWN";
  return { freshnessStatus: status, freshnessThresholdSeconds: threshold, isFresh: status === "CURRENT" };
}

export function snapshotWithFreshness(snapshot: Omit<OddsSnapshotV2Dto, "freshnessStatus" | "freshnessThresholdSeconds" | "isFresh">, thresholdSeconds?: number): OddsSnapshotV2Dto {
  return { ...snapshot, ...freshness(snapshot.capturedAt, snapshot.sourceUpdatedAt, snapshot.phase, thresholdSeconds) };
}
