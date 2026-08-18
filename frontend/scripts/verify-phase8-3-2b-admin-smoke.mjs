import puppeteer from "puppeteer-core";
import { PrismaClient } from "@prisma/client";
import { copyFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";

const prisma = new PrismaClient();
const api = "http://localhost:3101";
const web = "http://localhost:3100";
const adminPhone = "13832993099";
const userPhone = "13832993001";
const testSource = path.resolve("../docs/assets/phase-a-mobile-live.png");
const testUpload = path.resolve("../runtime-logs/TEST-phase8-3-2b-qr.png");
const assert = (value, message) => { if (!value) throw new Error(message); };

async function auth(phone) {
  const sent = await fetch(`${api}/auth/send-code`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone }) }).then((response) => response.json());
  return fetch(`${api}/auth/login/sms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, code: sent.code }) }).then((response) => response.json());
}

async function cleanup() {
  const users = await prisma.user.findMany({ where: { phone: { in: [adminPhone, userPhone] } }, select: { id: true } });
  const ids = users.map(({ id }) => id);
  await prisma.paymentAdminAction.deleteMany({ where: { OR: [{ adminUserId: { in: ids } }, { order: { userId: { in: ids } } }] } });
  await prisma.manualRefundConfirmation.deleteMany({ where: { userId: { in: ids } } });
  await prisma.manualPaymentIssue.deleteMany({ where: { userId: { in: ids } } });
  await prisma.manualPaymentConfirmation.deleteMany({ where: { userId: { in: ids } } });
  await prisma.subscriptionAuditLog.deleteMany({ where: { userId: { in: ids } } });
  await prisma.paymentEvent.deleteMany({ where: { order: { userId: { in: ids } } } });
  await prisma.subscriptionUpgrade.deleteMany({ where: { userId: { in: ids } } });
  await prisma.subscriptionOrder.updateMany({ where: { userId: { in: ids } }, data: { subscriptionId: null } });
  await prisma.subscription.deleteMany({ where: { userId: { in: ids } } });
  await prisma.subscriptionOrder.deleteMany({ where: { userId: { in: ids } } });
  await prisma.membership.deleteMany({ where: { userId: { in: ids } } });
  const qrs = await prisma.paymentQrCode.findMany({ where: { imageUrl: { contains: "TEST-phase8-3-2b" } } });
  await prisma.paymentQrCode.deleteMany({ where: { id: { in: qrs.map(({ id }) => id) } } });
  for (const qr of qrs) await rm(path.resolve("../backend/public", qr.imageUrl.replace(/^\//, "")), { force: true });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await rm(testUpload, { force: true });
}

async function setSession(page, authResult) {
  await page.goto(`${web}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(({ token, user }) => {
    localStorage.setItem("football-lab-token", token);
    localStorage.setItem("football-lab-auth", JSON.stringify({ state: { token, userInfo: user, isAuthenticated: true }, version: 0 }));
    document.cookie = `football-lab-token=${encodeURIComponent(token)}; Path=/; SameSite=Lax`;
  }, { token: authResult.token, user: authResult.user });
}

async function main() {
  const step = (name) => console.error(`SMOKE_STEP ${name}`);
  step("setup");
  await cleanup();
  await mkdir(path.dirname(testUpload), { recursive: true });
  await copyFile(testSource, testUpload);
  await prisma.user.createMany({ data: [{ phone: adminPhone, passwordHash: "smoke", username: `TEST_admin_${Date.now()}`, role: "ADMIN", status: "ACTIVE", phoneVerified: true }, { phone: userPhone, passwordHash: "smoke", username: `TEST_user_${Date.now()}`, role: "USER", status: "ACTIVE", phoneVerified: true }] });
  const adminAuth = await auth(adminPhone);
  const userAuth = await auth(userPhone);
  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  try {
    const normal = await browser.newPage();
    step("normal-auth");
    await setSession(normal, userAuth);
    await normal.goto(`${web}/admin`, { waitUntil: "networkidle0" });
    assert(new URL(normal.url()).pathname === "/403", "normal user must be redirected to /403");

    const admin = await browser.newPage();
    step("admin-dashboard");
    await setSession(admin, adminAuth);
    await admin.goto(`${web}/admin`, { waitUntil: "networkidle0" });
    assert((await admin.$eval("body", (element) => element.innerText)).includes("Dashboard"), "admin dashboard");

    await admin.goto(`${web}/admin/payments/qrcodes`, { waitUntil: "networkidle0" });
    step("qr-page");
    const input = await admin.$('input[type="file"]');
    assert(input, "qr file input");
    await input.uploadFile(testUpload);
    await admin.waitForSelector('[data-testid="upload-qr"]');
    step("qr-preview");
    const uploadResponse = admin.waitForResponse((response) => response.url().includes("/api/admin/payment-qrcodes") && response.request().method() === "POST");
    await admin.click('[data-testid="upload-qr"]');
    assert((await uploadResponse).ok(), "qr upload request");
    step("qr-uploaded");
    await admin.waitForSelector('[data-testid="activate-qr"]');
    await admin.click('[data-testid="activate-qr"]');
    await admin.waitForSelector('[data-testid="admin-confirm-dialog"]');
    step("qr-dialog");
    const activateResponse = admin.waitForResponse((response) => response.url().includes("/api/admin/payment-qrcodes/") && response.request().method() === "PATCH");
    await admin.click('[data-testid="admin-confirm-action"]');
    assert((await activateResponse).ok(), "qr activate request");
    step("qr-active");
    await admin.waitForFunction(() => !document.querySelector('[data-testid="admin-confirm-dialog"]'));

    const order = await fetch(`${api}/api/subscriptions/orders`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${userAuth.token}` }, body: JSON.stringify({ productCode: "PRO_MONTHLY" }) }).then((response) => response.json());
    step("order-created");
    assert(order.qrCode?.imageUrl, "user order QR");
    await fetch(`${api}/api/manual-payment/${order.orderNo}/submitted`, { method: "POST", headers: { authorization: `Bearer ${userAuth.token}` } });
    const before = await fetch(`${api}/api/subscription/me`, { headers: { authorization: `Bearer ${userAuth.token}` } }).then((response) => response.json());
    assert(before.plan === "FREE", "submit cannot activate");

    await admin.goto(`${web}/admin/payments/pending`, { waitUntil: "networkidle0" });
    step("pending-page");
    const pendingBody = await admin.$eval("body", (element) => element.innerText);
    assert(!pendingBody.includes(order.orderNo), "pending UI intentionally hides order number in row");
    assert(pendingBody.includes("TEST_user"), "waiting order visible");
    await admin.click('[data-testid="confirm-payment"]');
    await admin.waitForSelector('[data-testid="admin-confirm-dialog"]');
    step("payment-dialog");
    const stillFree = await fetch(`${api}/api/subscription/me`, { headers: { authorization: `Bearer ${userAuth.token}` } }).then((response) => response.json());
    assert(stillFree.plan === "FREE", "confirmation dialog cannot activate");
    const confirmResponse = admin.waitForResponse((response) => response.url().includes("/confirm") && response.request().method() === "POST");
    await admin.click('[data-testid="admin-confirm-action"]');
    assert((await confirmResponse).ok(), "admin payment confirmation request");
    step("payment-confirmed");
    const after = await fetch(`${api}/api/subscription/me`, { headers: { authorization: `Bearer ${userAuth.token}` } }).then((response) => response.json());
    assert(after.plan === "PRO", "admin confirmation activates PRO");
    await admin.goto(`${web}/admin`, { waitUntil: "networkidle0" });
    assert((await admin.$eval("body", (element) => element.innerText)).includes("Dashboard"), "dashboard refetch");
    console.log(JSON.stringify({ status: "PASS", normalUserAdminPage: 403, adminDashboard: true, qrUpload: true, qrActive: true, userCorrectQr: true, waitingVisible: true, userSubmitStillFree: true, adminConfirmPro: true, testCleanup: "scheduled" }, null, 2));
  } finally { await browser.close(); }
}

main().finally(async () => { await cleanup(); await prisma.$disconnect(); });
