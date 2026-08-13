import * as assert from "node:assert/strict";

const base = process.env.PHASE7F5_BASE_URL ?? "http://localhost:3001";
const request = async <T>(path: string, init?: RequestInit) => { const response = await fetch(`${base}${path}`, init); assert.equal(response.ok, true, `${path} ${response.status}`); return response.json() as Promise<T>; };

async function main() {
  const first = await request<any>("/api/matches/3458/decision");
  const second = await request<any>("/api/matches/3458/decision");
  assert.match(first.direction, /偏向|暂无明确方向/);
  assert.ok(["A", "B", "C"].includes(first.grade));
  assert.ok(first.score >= 0 && first.score <= 100);
  assert.equal(first.confidence >= 0 && first.confidence <= 100, true);
  assert.equal(first.analysisVersion, "analysis-v3");
  assert.equal(second.cache.hit, true);
  assert.equal(first.autoExecution, false);
  assert.equal(first.probability, false);
  const blocked = /必赢|稳赚|保证盈利/;
  assert.equal(blocked.test([first.summary, ...first.reasons, ...first.risks].join(" ")), false);

  const picks = await request<any>("/api/ai-picks/today");
  assert.ok(picks.data.length <= 5);
  assert.equal(picks.autoExecution, false);
  for (let index = 1; index < picks.data.length; index++) assert.ok(picks.data[index - 1].score >= picks.data[index].score);

  const phone = "13800000000";
  const code = await request<any>("/auth/send-code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone }) });
  const login = await request<any>("/auth/login/sms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, code: code.code }) });
  const headers = { authorization: `Bearer ${login.token ?? login.accessToken}`, "content-type": "application/json" };
  const favorite = await request<any>("/api/favorite/match", { method: "POST", headers, body: JSON.stringify({ aggregatedMatchId: 3458 }) });
  const favorites = await request<any[]>("/api/favorite/matches", { headers });
  assert.equal(favorite.favorited, true);
  assert.equal(favorites.some((match) => match.id === 3458), true);
  const follow = await request<any>("/follows/3458", { method: "POST", headers, body: JSON.stringify({ kickoffReminder: true, oddsChangeReminder: true, analysisUpdateReminder: true }) });
  assert.deepEqual(follow.reminders, { notify: true, kickoffReminder: true, oddsChangeReminder: true, analysisUpdateReminder: true });
  assert.equal(follow.deliveryEnabled, false);
  console.log(JSON.stringify({ decision: { grade: first.grade, score: first.score, direction: first.direction, confidence: first.confidence, cacheHit: second.cache.hit }, favorite: { success: true, count: favorites.length }, follow: { preferencesStored: true, deliveryEnabled: false }, aiPicks: { count: picks.count, sorted: true }, autoExecution: false, result: "PASS" }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
