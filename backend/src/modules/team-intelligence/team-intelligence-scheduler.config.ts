export const TEAM_STANDINGS_SUPERVISOR_CRON = "30 * * * * *";
export const TEAM_AVAILABILITY_SUPERVISOR_CRON = "45 * * * * *";
export const TEAM_STANDINGS_LOCK_KEY = 17_462_015;
export const TEAM_AVAILABILITY_LOCK_KEY = 17_462_016;
export const PREMATCH_LOCK_KEY = 17_462_004;
export const TEAM_INTELLIGENCE_CONCURRENCY = 1;
export const TEAM_INTELLIGENCE_MAX_RPS = 4;
export const TEAM_INTELLIGENCE_QUOTA_MIN_RATIO = 0.1;
export const TEAM_INTELLIGENCE_QUOTA_REFRESH_COOLDOWN_MS = 15 * 60_000;

export function teamIntelligenceDailyBudget() {
  const value = Number(process.env.TEAM_INTELLIGENCE_DAILY_BUDGET ?? 100);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 100;
}

export function teamStandingsBeijingTime() {
  const value = process.env.TEAM_STANDINGS_CRON_BEIJING_TIME?.trim() || "10:15";
  const match = value.match(/^(\d{2}):(\d{2})$/);
  if (!match) return { value: "10:15", hour: 10, minute: 15 };
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour <= 23 && minute <= 59 ? { value, hour, minute } : { value: "10:15", hour: 10, minute: 15 };
}

/** Canary-only overrides are absent in production and never enable a scheduler. */
export function teamIntelligenceBusinessDateOverride() {
  const value = process.env.TEAM_INTELLIGENCE_CRON_BUSINESS_DATE_OVERRIDE?.trim();
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

export function teamIntelligenceNow() {
  const value = process.env.TEAM_INTELLIGENCE_CRON_NOW_OVERRIDE?.trim();
  const parsed = value ? new Date(value) : new Date();
  return !Number.isNaN(parsed.getTime()) ? parsed : new Date();
}
