import { BadRequestException, ExecutionContext } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { PrismaClient } from "@prisma/client";
import { config as loadEnv } from "dotenv";
import { validate } from "class-validator";
import { resolve } from "node:path";
import { AuthService } from "../src/auth/auth.service";
import { RegisterDto } from "../src/auth/dto/auth.dto";
import { MockSmsProvider } from "../src/auth/sms-verification.service";
import { AdminConsoleService } from "../src/modules/commercial/admin-console.service";
import { AdminGuard } from "../src/modules/commercial/admin.guard";
import { CommercialAnalyticsService } from "../src/modules/commercial/commercial-analytics.service";
import { PLAN_ENTITLEMENTS, entitlementsFor } from "../src/modules/commercial/commercial.constants";
import { EntitlementService } from "../src/modules/commercial/entitlement.service";
import { ManualAlipayPaymentAdapter } from "../src/modules/commercial/manual-alipay-payment.service";
import { MembershipProjectionService } from "../src/modules/commercial/membership-projection.service";
import { OrderStateMachine } from "../src/modules/commercial/order-state-machine.service";

loadEnv({ path: resolve(__dirname, "../.env") });
const prisma = new PrismaClient(), db = prisma as any;
const phones = { registration: "13883440001", pro: "13883440002", plus: "13883440003", other: "13883440004", normal: "13883440005", beta: "13883440006", concurrentRegistration: "13883440007", admin: "13883440099" };
const config = (enabled = false) => ({ get: (key: string) => ({ PAYMENT_MODE: "ALIPAY_MANUAL", PAID_BETA_ENABLED: String(enabled), MANUAL_PAYMENT_SERVICE_START: "09:00", MANUAL_PAYMENT_SERVICE_END: "23:30", TIMEZONE: "Asia/Shanghai" } as Record<string, string>)[key] }) as any;
const analytics = new CommercialAnalyticsService(db), entitlements = new EntitlementService(db), projection = new MembershipProjectionService(db), states = new OrderStateMachine(db);
const manual = new ManualAlipayPaymentAdapter(db, config(false), entitlements, projection, states, analytics);
function assert(value: unknown, message: string): asserts value { if (!value) throw new Error(`PREFLIGHT_FAILED: ${message}`); }
async function user(phone: string, cohort = "INTERNAL_TEST", role = "USER") { return prisma.user.upsert({ where: { phone }, update: { cohort, role, status: "ACTIVE", membershipTier: "FREE", membershipExpiresAt: null }, create: { phone, passwordHash: "phase8344", username: `phase8344_${phone}`, cohort, role, status: "ACTIVE", phoneVerified: true } }); }
async function cleanup(userId: number) {
  await prisma.commercialAnalyticsEvent.deleteMany({ where: { userId } });
  await prisma.paymentAdminAction.deleteMany({ where: { OR: [{ adminUserId: userId }, { order: { userId } }] } });
  await prisma.manualRefundConfirmation.deleteMany({ where: { userId } }); await prisma.manualPaymentIssue.deleteMany({ where: { userId } }); await prisma.manualPaymentConfirmation.deleteMany({ where: { userId } });
  await prisma.paymentEvent.deleteMany({ where: { order: { userId } } }); await prisma.subscriptionUpgrade.deleteMany({ where: { userId } }); await prisma.subscriptionAuditLog.deleteMany({ where: { userId } });
  await prisma.subscriptionOrder.updateMany({ where: { userId }, data: { subscriptionId: null } }); await prisma.subscription.deleteMany({ where: { userId } }); await prisma.subscriptionOrder.deleteMany({ where: { userId } }); await prisma.membership.deleteMany({ where: { userId } });
  await prisma.notification.deleteMany({ where: { userId } });
  await prisma.user.update({ where: { id: userId }, data: { membershipTier: "FREE", membershipExpiresAt: null } }).catch(() => undefined);
}
async function removeUserByPhone(phone: string) { const row = await prisma.user.findUnique({ where: { phone } }); if (!row) return; await cleanup(row.id); await prisma.user.delete({ where: { id: row.id } }); }
async function cleanupAll() {
  await prisma.paymentQrCode.deleteMany({ where: { isTest: true, imageUrl: { startsWith: "/phase8344/" } } }).catch(() => undefined);
  for (const phone of Object.values(phones)) await removeUserByPhone(phone).catch(() => undefined);
}

async function main() {
  for (const phone of Object.values(phones)) await removeUserByPhone(phone);
  const productionBefore = await prisma.paymentQrCode.findMany({ where: { provider: "ALIPAY_MANUAL", isTest: false }, select: { id: true, productId: true, amount: true, imageUrl: true, status: true, priority: true, updatedAt: true }, orderBy: { id: "asc" } });
  const [pro, plus, other, normal, beta, admin] = await Promise.all([user(phones.pro), user(phones.plus), user(phones.other), user(phones.normal, "NORMAL"), user(phones.beta, "PAID_BETA"), user(phones.admin, "INTERNAL_TEST", "ADMIN")]);
  const fixtureUsers = [pro, plus, other, normal, beta];
  await prisma.paymentQrCode.deleteMany({ where: { isTest: true, imageUrl: { startsWith: "/phase8344/" } } });
  await manual.addQr(admin.id, "PRO_MONTHLY", "/phase8344/pro.png", "ACTIVE", 8344, true);
  await manual.addQr(admin.id, "PRO_PLUS_MONTHLY", "/phase8344/plus.png", "ACTIVE", 8344, true);

  const productRows = await prisma.subscriptionProduct.findMany({ where: { code: { in: ["PRO_MONTHLY", "PRO_PLUS_MONTHLY"] } } });
  assert(productRows.find(p => p.code === "PRO_MONTHLY")?.amount === 9900, "PRO authoritative price");
  assert(productRows.find(p => p.code === "PRO_PLUS_MONTHLY")?.amount === 19900, "PRO+ authoritative price");
  assert(entitlementsFor("FREE").length === PLAN_ENTITLEMENTS.FREE.length && entitlementsFor("PRO_PLUS").length > entitlementsFor("PRO").length, "entitlement hierarchy");

  const invalidDto = Object.assign(new RegisterDto(), { phone: "123", code: "123456", password: "phase8344-password" });
  assert((await validate(invalidDto)).length > 0, "invalid phone rejected");
  const mockSms = new MockSmsProvider();
  await mockSms.send("13883449998");
  const expiredCode = (mockSms as any).codes.get("13883449998").code as string;
  (mockSms as any).codes.get("13883449998").expiresAt = Date.now() - 1;
  assert(!(await mockSms.verify("13883449998", expiredCode)).ok, "expired code rejected");
  await mockSms.send("13883449998");
  const consumedCode = (mockSms as any).codes.get("13883449998").code as string;
  assert((await mockSms.verify("13883449998", consumedCode)).ok && !(await mockSms.verify("13883449998", consumedCode)).ok, "successful code replay blocked");

  const auth = new AuthService(db, new JwtService({ secret: "phase8344-test-only" }), { verify: async () => true } as any);
  const failingAuth = new AuthService(db, new JwtService({ secret: "phase8344-test-only" }), { verify: async () => { throw new BadRequestException("INVALID_CODE"); } } as any);
  let invalidCodeBlocked = false; try { await failingAuth.register({ phone: phones.registration, code: "000000", password: "phase8344-password" }); } catch { invalidCodeBlocked = true; }
  assert(invalidCodeBlocked && await prisma.user.count({ where: { phone: phones.registration } }) === 0, "invalid SMS cannot create user");
  const registered = await auth.register({ phone: phones.registration, code: "123456", password: "phase8344-password" });
  const registeredUser = await prisma.user.findUniqueOrThrow({ where: { phone: phones.registration } }); fixtureUsers.push(registeredUser);
  assert(registered.user.membershipTier === "FREE" && await entitlements.plan(registeredUser.id) === "FREE", "new user defaults FREE");
  let duplicateBlocked = false; try { await auth.register({ phone: phones.registration, code: "123456", password: "phase8344-password" }); } catch { duplicateBlocked = true; }
  assert(duplicateBlocked && await prisma.user.count({ where: { phone: phones.registration } }) === 1, "duplicate phone protected");
  const concurrentRegistration = await Promise.allSettled([
    auth.register({ phone: phones.concurrentRegistration, code: "123456", password: "phase8344-password" }),
    auth.register({ phone: phones.concurrentRegistration, code: "123456", password: "phase8344-password" }),
  ]);
  const concurrentUser = await prisma.user.findUniqueOrThrow({ where: { phone: phones.concurrentRegistration } }); fixtureUsers.push(concurrentUser);
  assert(concurrentRegistration.filter(result => result.status === "fulfilled").length === 1 && await prisma.user.count({ where: { phone: phones.concurrentRegistration } }) === 1, "concurrent duplicate registration protected");

  const off = await manual.configFor(beta.id), onAdapter = new ManualAlipayPaymentAdapter(db, config(true), entitlements, projection, states, analytics), betaOn = await onAdapter.configFor(beta.id), normalOn = await onAdapter.configFor(normal.id);
  assert(!off.purchaseAllowed && betaOn.purchaseAllowed && !normalOn.purchaseAllowed, "beta gate/cohort policy");

  let invalidPlanBlocked = false; try { await manual.createOrder(pro.id, "PRO_YEARLY"); } catch { invalidPlanBlocked = true; } assert(invalidPlanBlocked, "yearly/invalid plan blocked");
  const proOrder = await manual.createOrder(pro.id, "PRO_MONTHLY"), plusOrder = await manual.createOrder(plus.id, "PRO_PLUS_MONTHLY");
  assert(proOrder.amount === 9900 && plusOrder.amount === 19900, "client cannot alter authoritative amount");
  let crossRead = false, crossSubmit = false; try { await manual.getOrder(other.id, proOrder.orderNo); } catch (e: any) { crossRead = e?.status === 404; } try { await manual.submit(other.id, proOrder.orderNo); } catch (e: any) { crossSubmit = e?.status === 404; }
  assert(crossRead && crossSubmit, "cross-user order access blocked");
  await manual.submit(pro.id, proOrder.orderNo); await manual.submit(plus.id, plusOrder.orderNo);

  await prisma.subscriptionOrder.update({ where: { orderNo: plusOrder.orderNo }, data: { amount: 9900 } });
  let tamperBlocked = false; try { await manual.confirm(admin.id, plusOrder.orderNo); } catch (e: any) { tamperBlocked = e?.status === 409; }
  assert(tamperBlocked && await entitlements.plan(plus.id) === "FREE", "tampered amount blocked before grant");
  await prisma.subscriptionOrder.update({ where: { orderNo: plusOrder.orderNo }, data: { amount: 19900 } });

  const concurrent = await Promise.allSettled([manual.confirm(admin.id, proOrder.orderNo), manual.confirm(admin.id, proOrder.orderNo)]);
  assert(concurrent.some(r => r.status === "fulfilled"), "at least one concurrent confirm succeeds");
  assert(await prisma.manualPaymentConfirmation.count({ where: { order: { orderNo: proOrder.orderNo } } }) === 1, "one payment confirmation");
  assert(await prisma.subscription.count({ where: { userId: pro.id, plan: "PRO", status: "ACTIVE" } }) === 1 && await entitlements.plan(pro.id) === "PRO", "one PRO grant and immediate entitlement");
  const duplicate = await manual.confirm(admin.id, proOrder.orderNo); assert(duplicate.idempotent, "duplicate confirm idempotent");
  const plusConfirmed = await manual.confirm(admin.id, plusOrder.orderNo); assert(plusConfirmed.membership.plan === "PRO_PLUS", "PRO+ grant");
  assert(await prisma.paymentAdminAction.count({ where: { order: { orderNo: { in: [proOrder.orderNo, plusOrder.orderNo] } }, action: "CONFIRM_PAYMENT" } }) === 2, "admin confirm audit");

  const cancellable = await manual.createOrder(other.id, "PRO_MONTHLY"); await manual.submit(other.id, cancellable.orderNo); await manual.cancel(admin.id, cancellable.orderNo, "USER_CANCELLED");
  let cancelledConfirmBlocked = false; try { await manual.confirm(admin.id, cancellable.orderNo); } catch (e: any) { cancelledConfirmBlocked = e?.status === 400; } assert(cancelledConfirmBlocked && await entitlements.plan(other.id) === "FREE", "cancelled confirm blocked");

  const proProduct = productRows.find(p => p.code === "PRO_MONTHLY")!; const past = new Date(Date.now() - 86_400_000), older = new Date(Date.now() - 2 * 86_400_000);
  await prisma.subscription.create({ data: { userId: other.id, productId: proProduct.id, plan: "PRO", status: "ACTIVE", startsAt: older, endsAt: past, currentPeriodStart: older, currentPeriodEnd: past, sourcePaymentProvider: "TEST", sandbox: true } });
  assert(await entitlements.plan(other.id) === "FREE", "expired membership falls back FREE");

  const guard = new AdminGuard(); let normalConfirm403 = false; try { guard.canActivate({ switchToHttp: () => ({ getRequest: () => ({ user: { role: "USER" } }) }) } as unknown as ExecutionContext); } catch (e: any) { normalConfirm403 = e?.status === 403; } assert(normalConfirm403, "normal user admin confirm 403");
  const adminConsole = new AdminConsoleService(db, analytics, { snapshot: async () => ({ readiness: "READY" }) } as any);
  const listed = await adminConsole.users({ search: phones.pro, page: 1, pageSize: 20 }), listedOrders = await adminConsole.orders({ search: proOrder.orderNo, page: 1, pageSize: 20, includeTest: true });
  assert(listed.data[0]?.phone === "138****0002" && listedOrders.data[0]?.user.phone === "138****0002", "admin phone masking");

  const productionAfter = await prisma.paymentQrCode.findMany({ where: { provider: "ALIPAY_MANUAL", isTest: false }, select: { id: true, productId: true, amount: true, imageUrl: true, status: true, priority: true, updatedAt: true }, orderBy: { id: "asc" } });
  assert(JSON.stringify(productionBefore) === JSON.stringify(productionAfter), "production QR unchanged");
  console.log(JSON.stringify({ status: "PASS", registration: { invalidPhoneBlocked: true, invalidCodeNoUser: true, expiredCodeBlocked: true, successfulCodeReplayBlocked: true, created: true, defaultPlan: "FREE", duplicatePhoneProtected: true, concurrentDuplicateProtected: true }, entitlement: { free: entitlementsFor("FREE"), pro: entitlementsFor("PRO"), proPlus: entitlementsFor("PRO_PLUS"), expiredFallback: "FREE" }, payment: { proAmount: 9900, proPlusAmount: 19900, tamperBlocked: true, ownershipBlocked: true, normalAdminConfirm403: true, concurrentConfirmSafe: true, duplicateConfirmIdempotent: true, audit: true }, betaGate: { productionOff: true, paidBetaOnIsolated: true, normalStillBlocked: true }, productionSafety: { qrUnchanged: true, realPaymentTriggered: false, realMembershipMutated: false } }, null, 2));

  for (const row of fixtureUsers) await cleanup(row.id); await prisma.paymentAdminAction.deleteMany({ where: { adminUserId: admin.id } }); await prisma.paymentQrCode.deleteMany({ where: { isTest: true, imageUrl: { startsWith: "/phase8344/" } } }); for (const phone of Object.values(phones)) await removeUserByPhone(phone);
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { await cleanupAll(); await prisma.$disconnect(); });
