export const DAILY_BOOTSTRAP_LOCK_KEY = 17_462_020;
export const PREMATCH_LOCK_KEY = 17_462_004;
export const DAILY_BOOTSTRAP_SUPERVISOR_CRON = "15 * * * * *";
export const DAILY_BOOTSTRAP_MAX_RPS = 4;
export const DAILY_BOOTSTRAP_QUOTA_MIN_RATIO = 0.1;

export function dailyBootstrapApiBudget() {
  const value = Number(process.env.DAILY_BOOTSTRAP_API_BUDGET ?? 50);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 50;
}

export function dailyBootstrapSlots() {
  const initial = process.env.DAILY_BOOTSTRAP_BEIJING_TIME ?? "10:15";
  const refresh = (process.env.DAILY_BOOTSTRAP_REFRESH_TIMES ?? "14:00,18:00").split(",");
  return [...new Set([initial, ...refresh].map((value) => value.trim()).filter(validTime))].sort();
}

function validTime(value: string) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  return Boolean(match && Number(match[1]) < 24 && Number(match[2]) < 60);
}

