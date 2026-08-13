import { MembershipFeatureGateService } from "../src/modules/phase7a/membership-feature-gate.service";
import { EntitlementService } from "../src/modules/commercial/entitlement.service";
import { SubscriptionProductService } from "../src/modules/commercial/subscription-product.service";

async function verifyTier(tier: "FREE" | "PRO" | "PRO_PLUS") {
  const mock = {
    user: { findUnique: async () => ({ membershipTier: tier, membershipExpiresAt: null }) },
    aIChallenge: { findFirst: async () => tier === "PRO_PLUS" ? ({ id: 7n, name: "权限验收挑战", initialBalance: 1000, currentBalance: 1120, durationDays: 30, startDate: new Date().toISOString().slice(0, 10) }) : null },
  };
  const service = new MembershipFeatureGateService(mock as any, new EntitlementService(mock as any), new SubscriptionProductService(mock as any));
  const overview = await service.overview(1);
  const canPro = await service.require(1, "PRO").then(() => true).catch(() => false);
  const canProPlus = await service.require(1, "PRO_PLUS").then(() => true).catch(() => false);
  return { tier, overviewTier: overview.tier, canPro, canProPlus, hasAllCombos: Boolean(overview.entitlements.ALL_COMBOS), hasPersonalChallenge: Boolean(overview.entitlements.PERSONAL_CHALLENGE), personalChallengeVisible: Boolean(overview.personalChallenge), fakeExpiryGenerated: overview.expiresAt !== null };
}

async function main() {
  const rows = await Promise.all([verifyTier("FREE"), verifyTier("PRO"), verifyTier("PRO_PLUS")]);
  const pass = rows[0].canPro === false && rows[0].canProPlus === false && rows[0].hasAllCombos === false && rows[0].personalChallengeVisible === false
    && rows[1].canPro === true && rows[1].canProPlus === false && rows[1].hasAllCombos === true && rows[1].personalChallengeVisible === false
    && rows[2].canPro === true && rows[2].canProPlus === true && rows[2].hasPersonalChallenge === true && rows[2].personalChallengeVisible === true
    && rows.every((row) => row.fakeExpiryGenerated === false && row.overviewTier === row.tier);
  console.log(JSON.stringify({ rows, result: pass ? "PHASE_UI3_PERMISSION_PASS" : "PHASE_UI3_PERMISSION_NOT_APPROVED" }, null, 2));
  if (!pass) process.exitCode = 1;
}

void main();
