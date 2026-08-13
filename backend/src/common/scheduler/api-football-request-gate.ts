const API_FOOTBALL_MIN_REQUEST_INTERVAL_MS = 250;

let nextRequestAt = 0;
let queue: Promise<void> = Promise.resolve();

/**
 * One process-wide API-Football request gate shared by every provider client.
 * Calls are serialized only until their rate slot is granted; the HTTP request
 * itself remains outside the gate.
 */
export function waitForApiFootballRateSlot(): Promise<void> {
  const slot = queue.then(async () => {
    const waitMs = Math.max(0, nextRequestAt - Date.now());
    if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
    nextRequestAt = Date.now() + API_FOOTBALL_MIN_REQUEST_INTERVAL_MS;
  });
  queue = slot.catch(() => undefined);
  return slot;
}

