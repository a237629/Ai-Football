const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const backend = [
  read("backend/src/modules/phase7a/phase7a.config.ts"),
  read("backend/src/modules/phase7a/combo-engine-v1.service.ts"),
  read("backend/src/modules/phase7a/trading-lab-v1.service.ts"),
  read("backend/src/modules/phase7a/membership-feature-gate.service.ts"),
  read("backend/src/modules/phase7a/phase7a.controller.ts"),
].join("\n");
const frontend = [
  read("frontend/src/components/phase7a/Phase7aPages.tsx"),
  read("frontend/src/components/dashboard/Phase7aDashboard.tsx"),
  read("frontend/src/services/phase7a.ts"),
  read("frontend/src/app/globals.css"),
].join("\n");

const checks = {
  officialThresholdCompleteness70: /minimumCompleteness:\s*70/.test(backend),
  officialThresholdConfidence60: /minimumConfidence:\s*60/.test(backend),
  qualificationLayers: /"OFFICIAL"\s*\|\s*"OBSERVATION"/.test(backend),
  splitComboResponse: /officialPlans,\s*observationPlans/.test(backend) && /OFFICIAL_AVAILABLE/.test(backend) && /OBSERVATION_ONLY/.test(backend) && /NO_PLAN/.test(backend),
  observationSafety: /sourceType:\s*OddsV2SourceType\.BOOKMAKER/.test(backend) && /matchStatus:\s*"MATCHED"/.test(backend) && /integrity\.audit/.test(backend),
  publicChallengeOfficialOnly: /legs:\s*\{\s*every:[\s\S]*minimumCompleteness[\s\S]*minimumConfidence[\s\S]*sourceType:\s*"SPORTTERY"/.test(backend),
  backendPaywall: /selection:\s*revealSelection\s*\?\s*leg\.selection\s*:\s*"LOCKED_FOR_PRO"/.test(backend),
  dashboardSummaryApi: /@Controller\("dashboard"\)[\s\S]*@Get\("product-summary"\)/.test(backend) && /getProductSummary/.test(frontend),
  membershipOverviewApi: /@Get\("overview"\)/.test(backend) && /startedAt:\s*null/.test(backend) && /expiresAt:\s*expiresAt\?\.toISOString\(\)\s*\?\?\s*null/.test(backend),
  tierCoverage: ["FREE", "PRO", "PRO_PLUS"].every((tier) => backend.includes(tier)) && /entitlements\(tier/.test(backend),
  chineseProductCopy: ["今日组合", "AI 今日观察", "AI 公开挑战", "会员中心", "解锁完整方案"].every((copy) => frontend.includes(copy)),
  marketTranslation: ["胜平负", "让球胜平负", "比分", "总进球", "半全场"].every((copy) => frontend.includes(copy)),
  typographyTokens: ["--type-page-title", "--type-section-title", "--type-card-title", "--type-body", "--type-secondary", "--type-metric"].every((token) => frontend.includes(token)),
  chartFonts: /fontSize:\s*13/.test(frontend) && /fontSize:\s*14/.test(frontend),
  calendarChineseStatuses: ["盈利", "亏损", "未出手", "待结算", "未开始", "作废"].every((copy) => frontend.includes(copy)),
  personalChallengePreview: ["目标虚拟资产", "单次最大虚拟投入", "每日最大虚拟投入"].every((copy) => frontend.includes(copy)),
  phase7fNotStarted: !/Analysis Cron|Auto Publisher|Auto Lock|Auto Settlement|Daily Review Scheduler/.test(backend),
};
const failures = Object.entries(checks).filter(([, passed]) => !passed).map(([name]) => name);
console.log(JSON.stringify({ checks, failures, result: failures.length ? "PHASE_UI3_NOT_APPROVED" : "PHASE_UI3_SOURCE_PASS" }, null, 2));
if (failures.length) process.exitCode = 1;
