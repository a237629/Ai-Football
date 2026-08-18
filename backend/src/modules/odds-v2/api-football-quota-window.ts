export type ApiFootballQuotaWindow = {
  key: string;
  startUtc: Date;
  endUtc: Date;
};

/**
 * Conservative minimum policy: quota observations never cross a UTC date.
 * Keep the reset boundary centralized here until the provider exposes a
 * trustworthy reset timestamp in its response contract.
 */
export function apiFootballQuotaWindow(at = new Date()): ApiFootballQuotaWindow {
  const key = at.toISOString().slice(0, 10);
  const startUtc = new Date(`${key}T00:00:00.000Z`);
  return {
    key,
    startUtc,
    endUtc: new Date(startUtc.getTime() + 24 * 60 * 60 * 1000),
  };
}

export function isCurrentApiFootballQuotaObservation(observedAt: Date, now = new Date()) {
  const window = apiFootballQuotaWindow(now);
  return observedAt >= window.startUtc && observedAt < window.endUtc;
}
