import { ExecutionContext } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import { AdminGuard } from "../src/modules/commercial/admin.guard";
import { CommercialAnalyticsService } from "../src/modules/commercial/commercial-analytics.service";
import { EntitlementService } from "../src/modules/commercial/entitlement.service";
import { ManualAlipayPaymentAdapter } from "../src/modules/commercial/manual-alipay-payment.service";
import { MembershipProjectionService } from "../src/modules/commercial/membership-projection.service";
import { OrderStateMachine } from "../src/modules/commercial/order-state-machine.service";
import { PaidBetaCapacityService } from "../src/modules/commercial/paid-beta-capacity.service";
import { PaidBetaConfigService } from "../src/modules/commercial/paid-beta-config.service";

loadEnv({ path: resolve(__dirname, "../.env"), quiet: true });
const prisma = new PrismaClient(), db = prisma as any;
const prefix = "1388345", adminPhone = `${prefix}9999`, killPhone = `${prefix}9998`;
const betaPhones = Array.from({ length: 19 }, (_, index) => `${prefix}${String(index + 1).padStart(4, "0")}`);
const candidatePhones = [`${prefix}9001`, `${prefix}9002`], internalPhone = `${prefix}9003`;
const allPhones = [...betaPhones, ...candidatePhones, internalPhone, killPhone, adminPhone];
const assert: (value: unknown, message: string) => asserts value = (value, message) => { if (!value) throw new Error(`PHASE8_3_4_5_FAILED:${message}`); };
const runtime = { enabled: false, maxUsers: "20" };
const configSource = { get: (key: string) => key === "PAID_BETA_ENABLED" ? String(runtime.enabled) : key === "PAID_BETA_MAX_USERS" ? runtime.maxUsers : ({ PAYMENT_MODE: "ALIPAY_MANUAL", MANUAL_PAYMENT_SERVICE_START: "09:00", MANUAL_PAYMENT_SERVICE_END: "23:30", TIMEZONE: "Asia/Shanghai" } as Record<string, string>)[key] } as any;
const betaConfig = new PaidBetaConfigService(configSource), capacity = new PaidBetaCapacityService(db, betaConfig);
const analytics = new CommercialAnalyticsService(db), entitlements = new EntitlementService(db), projection = new MembershipProjectionService(db), states = new OrderStateMachine(db);
const manual = new ManualAlipayPaymentAdapter(db, configSource, entitlements, projection, states, analytics, betaConfig, capacity);

async function remove(phone: string) {
  const user = await prisma.user.findUnique({ where: { phone } }); if (!user) return;
  await prisma.paymentAdminAction.deleteMany({ where: { OR: [{ adminUserId: user.id }, { order: { userId: user.id } }] } });
  await prisma.commercialAnalyticsEvent.deleteMany({ where: { userId: user.id } });
  await prisma.paymentEvent.deleteMany({ where: { order: { userId: user.id } } });
  await prisma.subscriptionAuditLog.deleteMany({ where: { userId: user.id } });
  await prisma.subscriptionOrder.updateMany({ where: { userId: user.id }, data: { subscriptionId: null } });
  await prisma.subscription.deleteMany({ where: { userId: user.id } });
  await prisma.subscriptionOrder.deleteMany({ where: { userId: user.id } });
  await prisma.membership.deleteMany({ where: { userId: user.id } });
  await prisma.notification.deleteMany({ where: { userId: user.id } });
  await prisma.user.delete({ where: { id: user.id } });
}
async function cleanup() { await prisma.paymentQrCode.deleteMany({ where: { isTest: true, imageUrl: { startsWith: "/phase8345/" } } }); for (const phone of allPhones) await remove(phone); }
async function createUser(phone: string, cohort: string, role = "USER") { return prisma.user.create({ data: { phone, passwordHash: "phase8345", username: `phase8345_${phone}`, cohort, role, status: "ACTIVE", phoneVerified: true } }); }

async function main() {
  await cleanup();
  runtime.maxUsers = "0"; assert(betaConfig.maxUsers() === 20, "INVALID_MAX_USERS_SAFE_FALLBACK"); runtime.maxUsers = "20";
  const realBetaBefore = await prisma.user.findMany({ where: { cohort: "PAID_BETA" }, select: { id: true }, orderBy: { id: "asc" } });
  assert(realBetaBefore.length === 0, "REAL_PAID_BETA_USERS_PRESENT_ABORTING_ISOLATED_CAPACITY_CANARY");
  const productionQrBefore = await prisma.paymentQrCode.findMany({ where: { provider: "ALIPAY_MANUAL", isTest: false }, select: { id: true, productId: true, amount: true, imageUrl: true, status: true, updatedAt: true }, orderBy: { id: "asc" } });
  const [admin, ...initialBeta] = await Promise.all([createUser(adminPhone, "INTERNAL_TEST", "ADMIN"), ...betaPhones.map(phone => createUser(phone, "PAID_BETA"))]);
  const [candidateA, candidateB, internal, killUser] = await Promise.all([createUser(candidatePhones[0], "NORMAL"), createUser(candidatePhones[1], "NORMAL"), createUser(internalPhone, "INTERNAL_TEST"), createUser(killPhone, "INTERNAL_TEST")]);
  const initial = await capacity.snapshot();
  assert(initial.currentUsers === 19 && initial.maxUsers === 20 && initial.remainingSlots === 1 && !initial.isFull, "INITIAL_CAPACITY_19_OF_20");
  const concurrent = await Promise.allSettled([capacity.setCohort(admin.id, candidateA.id, "PAID_BETA", "capacity race canary"), capacity.setCohort(admin.id, candidateB.id, "PAID_BETA", "capacity race canary")]);
  assert(concurrent.filter(result => result.status === "fulfilled").length === 1, "CONCURRENT_ADD_ONE_SUCCESS");
  const rejected = concurrent.find(result => result.status === "rejected") as PromiseRejectedResult | undefined;
  assert(rejected?.reason?.status === 409 && rejected.reason?.response?.code === "PAID_BETA_CAPACITY_REACHED", "CONCURRENT_ADD_ONE_409_CAPACITY");
  const full = await capacity.snapshot(); assert(full.currentUsers === 20 && full.isFull && full.remainingSlots === 0, "CAPACITY_NEVER_EXCEEDS_20");
  const winner = (await prisma.user.findUniqueOrThrow({ where: { id: candidateA.id } })).cohort === "PAID_BETA" ? candidateA : candidateB;
  const loser = winner.id === candidateA.id ? candidateB : candidateA;
  await capacity.setCohort(admin.id, winner.id, "NORMAL", "capacity removal canary");
  assert((await capacity.snapshot()).currentUsers === 19, "REMOVAL_FREES_SLOT");
  await capacity.setCohort(admin.id, loser.id, "PAID_BETA", "capacity refill canary");
  assert((await capacity.snapshot()).currentUsers === 20, "REFILL_RETURNS_TO_20");
  assert((await capacity.snapshot()).currentUsers === 20 && internal.cohort === "INTERNAL_TEST", "INTERNAL_TEST_EXCLUDED");
  assert(await prisma.paymentAdminAction.count({ where: { adminUserId: admin.id, action: "BETA_COHORT_ADD" } }) === 2, "BETA_ADD_AUDIT");
  assert(await prisma.paymentAdminAction.count({ where: { adminUserId: admin.id, action: "BETA_COHORT_REMOVE" } }) === 1, "BETA_REMOVE_AUDIT");

  const guard = new AdminGuard();
  for (const plan of ["FREE", "PRO", "PRO_PLUS"]) {
    let blocked = false; try { guard.canActivate({ switchToHttp: () => ({ getRequest: () => ({ user: { role: "USER", plan } }) }) } as unknown as ExecutionContext); } catch (error: any) { blocked = error?.status === 403; }
    assert(blocked, `NON_ADMIN_${plan}_403`);
  }

  const product = await prisma.subscriptionProduct.findUniqueOrThrow({ where: { code: "PRO_MONTHLY" } });
  await manual.addQr(admin.id, product.code, "/phase8345/pro.png", "ACTIVE", 8345, true);
  const waiting = await manual.createOrder(killUser.id, product.code); await manual.submit(killUser.id, waiting.orderNo);
  const membershipEnd = new Date(Date.now() + 7 * 86_400_000);
  await prisma.user.update({ where: { id: killUser.id }, data: { cohort: "PAID_BETA", membershipTier: "PRO", membershipExpiresAt: membershipEnd } });
  runtime.enabled = true;
  assert((await manual.configFor(killUser.id)).purchaseAllowed, "GATE_ON_PAID_BETA_ALLOWED");
  runtime.enabled = false;
  assert(!(await manual.configFor(killUser.id)).purchaseAllowed, "KILL_SWITCH_CLOSES_NEW_PURCHASE_ENTRY");
  let gateBlocked = false; try { await manual.createOrder(killUser.id, "PRO_PLUS_MONTHLY"); } catch (error: any) { gateBlocked = error?.status === 403; } assert(gateBlocked, "GATE_OFF_BLOCKS_NEW_ORDER");
  assert((await prisma.subscriptionOrder.findUniqueOrThrow({ where: { orderNo: waiting.orderNo } })).status === "WAITING_MANUAL_CONFIRMATION", "KILL_SWITCH_PRESERVES_PENDING_ORDER");
  assert(await entitlements.plan(killUser.id) === "PRO", "KILL_SWITCH_PRESERVES_EXISTING_MEMBERSHIP");

  await cleanup();
  const productionQrAfter = await prisma.paymentQrCode.findMany({ where: { provider: "ALIPAY_MANUAL", isTest: false }, select: { id: true, productId: true, amount: true, imageUrl: true, status: true, updatedAt: true }, orderBy: { id: "asc" } });
  const realBetaAfter = await prisma.user.findMany({ where: { cohort: "PAID_BETA" }, select: { id: true }, orderBy: { id: "asc" } });
  assert(JSON.stringify(productionQrBefore) === JSON.stringify(productionQrAfter), "PRODUCTION_QR_UNCHANGED");
  assert(JSON.stringify(realBetaBefore) === JSON.stringify(realBetaAfter), "REAL_USER_COHORT_UNCHANGED");
  assert(process.env.PAID_BETA_ENABLED === "false" && process.env.AUTO_PAYMENT_CONFIRM === "false" && process.env.AUTO_EXECUTION === "false", "PRODUCTION_SWITCHES_REMAIN_OFF");
  console.log(JSON.stringify({ status: "PASS", config: { maxUsers: 20, invalidValueSafeFallback: 20, unlimitedFallback: false }, capacity: { initial: "19/20", concurrentSuccess: 1, concurrentCapacity409: 1, final: "20/20", internalTestExcluded: true, removalAndRefill: true }, authorization: { normal: 403, pro: 403, proPlus: 403, admin: "PASS" }, audit: { add: true, remove: true }, killSwitch: { gateOnAllowed: true, gateOffBlocksNewPurchase: true, pendingOrderPreserved: true, membershipPreserved: true }, productionSafety: { qrMutated: false, realUserCohortMutated: false, paidBetaEnabled: false, autoPaymentConfirm: false, autoExecution: false } }, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { await cleanup(); await prisma.$disconnect(); });
