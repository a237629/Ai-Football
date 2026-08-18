import * as assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LocalizedTeamNameService } from "../src/modules/phase7a/localized-team-name.service";
import { MockSmsProvider, SmsVerificationService } from "../src/auth/sms-verification.service";

async function main() {
  const root = join(__dirname, "..", "..");
  const smsSource = readFileSync(join(root, "backend/src/auth/sms-verification.service.ts"), "utf8");
  const controllerSource = readFileSync(join(root, "backend/src/auth/auth.controller.ts"), "utf8");
  const frontendAuth = readFileSync(join(root, "frontend/src/services/auth.ts"), "utf8");
  for (const expected of ["codeType: 1", "codeLength: 6", "validTime: 300", "interval: 60", "duplicatePolicy: 1", "returnVerifyCode: false", 'code: "##code##"', 'endpoint: "dypnsapi.aliyuncs.com"']) assert.ok(smsSource.includes(expected), expected);
  assert.ok(controllerSource.includes('@Controller("api/auth/sms")'));
  assert.ok(frontendAuth.includes('"/api/auth/sms/send"'));
  assert.ok(!frontendAuth.includes("ALIYUN_ACCESS_KEY"));

  const localized = new LocalizedTeamNameService();
  const identity = localized.leg({ homeTeamNameZh: "错误备用", awayTeamNameZh: "错误备用", homeTeam: { name: "Cardiff City", aliases: [] }, awayTeam: { name: "Wrexham", aliases: [] } }, { homeTeamName: "加的夫城", awayTeamName: "雷克斯汉姆" });
  assert.equal(identity.displayMatchName, "加的夫城 vs 雷克斯汉姆");
  assert.equal(identity.identitySource.home, "OFFICIAL_MARKET_ENTRY");

  const mock = new MockSmsProvider();
  await mock.send("13300000000");
  const code = (mock as any).codes.get("13300000000").code as string;
  assert.equal(code.length, 6);
  assert.equal((await mock.verify("13300000000", "000000")).ok, false);
  assert.equal((await mock.verify("13300000000", code)).ok, true);

  const beforeNodeEnv = process.env.NODE_ENV, beforeProvider = process.env.SMS_PROVIDER;
  process.env.NODE_ENV = "production"; process.env.SMS_PROVIDER = "MOCK";
  assert.throws(() => new SmsVerificationService({} as any), /forbidden in production/);
  if (beforeNodeEnv === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = beforeNodeEnv;
  if (beforeProvider === undefined) delete process.env.SMS_PROVIDER; else process.env.SMS_PROVIDER = beforeProvider;
  console.log(JSON.stringify({ status: "PASS", localizationPriority: true, providerContractMock: true, productionMockBlocked: true, realSmsSent: false }, null, 2));
}
void main();
