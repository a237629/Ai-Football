import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

function readEnvFile(path: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const rawLine of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const separator = line.indexOf('=');
    if (separator < 1) continue;
    const key = line.slice(0, separator).trim();
    let value = line.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    values[key] = value;
  }
  return values;
}

function asFiniteNumber(value: unknown): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function main(): Promise<void> {
  const env = readEnvFile(resolve(process.cwd(), '.env'));
  const apiKey = process.env.API_FOOTBALL_KEY || env.API_FOOTBALL_KEY;
  const baseUrl =
    process.env.API_FOOTBALL_BASE_URL ||
    env.API_FOOTBALL_BASE_URL ||
    'https://v3.football.api-sports.io';

  if (!apiKey) throw new Error('API_FOOTBALL_KEY is not configured');

  const response = await fetch(new URL('/status', baseUrl), {
    headers: { 'x-apisports-key': apiKey },
  });
  const body = (await response.json()) as any;
  const requests = body?.response?.requests ?? {};

  const dailyLimit =
    asFiniteNumber(response.headers.get('x-ratelimit-requests-limit')) ??
    asFiniteNumber(requests.limit_day);
  const dailyRemaining =
    asFiniteNumber(response.headers.get('x-ratelimit-requests-remaining')) ??
    (dailyLimit !== null && asFiniteNumber(requests.current) !== null
      ? Math.max(0, dailyLimit - Number(requests.current))
      : null);
  const minuteLimit = asFiniteNumber(response.headers.get('x-ratelimit-limit'));
  const minuteRemaining = asFiniteNumber(
    response.headers.get('x-ratelimit-remaining'),
  );
  const remainingRatio =
    dailyLimit !== null && dailyLimit > 0 && dailyRemaining !== null
      ? dailyRemaining / dailyLimit
      : null;

  console.log(
    JSON.stringify(
      {
        httpStatus: response.status,
        dailyLimit,
        dailyRemaining,
        remainingRatio,
        minuteLimit,
        minuteRemaining,
        quotaProbeRequests: 1,
      },
      null,
      2,
    ),
  );

  if (!response.ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
