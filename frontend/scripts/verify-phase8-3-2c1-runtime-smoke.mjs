import puppeteer from "puppeteer-core";
import { PrismaClient } from "@prisma/client";
import jwt from "jsonwebtoken";
import { readFile } from "node:fs/promises";

const prisma = new PrismaClient();
const api = "http://localhost:3001";
const web = "http://localhost:3000";
const phone = "13832993201";
const assert = (value, message) => { if (!value) throw new Error(message); };

async function cleanup() {
  const user = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
  if (!user) return;
  const orders = await prisma.subscriptionOrder.findMany({ where: { userId: user.id }, select: { id: true } });
  const orderIds = orders.map(({ id }) => id);
  await prisma.paymentAdminAction.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.manualPaymentIssue.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.manualPaymentConfirmation.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.paymentEvent.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.subscriptionAuditLog.deleteMany({ where: { userId: user.id } });
  await prisma.subscriptionOrder.updateMany({ where: { userId: user.id }, data: { subscriptionId: null } });
  await prisma.subscription.deleteMany({ where: { userId: user.id } });
  await prisma.subscriptionOrder.deleteMany({ where: { userId: user.id } });
  await prisma.membership.deleteMany({ where: { userId: user.id } });
  await prisma.user.delete({ where: { id: user.id } });
}

async function login() {
  const sent = await fetch(`${api}/auth/send-code`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone }) }).then((response) => response.json());
  return fetch(`${api}/auth/login/sms`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, code: sent.code }) }).then((response) => response.json());
}

async function setSession(page, auth) {
  await page.goto(`${web}/login`, { waitUntil: "domcontentloaded" });
  await page.evaluate(({ token, user }) => {
    localStorage.setItem("football-lab-token", token);
    localStorage.setItem("football-lab-auth", JSON.stringify({ state: { token, userInfo: user, isAuthenticated: true }, version: 0 }));
    document.cookie = `football-lab-token=${encodeURIComponent(token)}; Path=/; SameSite=Lax`;
  }, auth);
}

async function openProduct(page, auth, productCode, expectedAmount) {
  await page.goto(`${web}/membership`, { waitUntil: "networkidle0" });
  const membershipText = await page.$eval("body", (element) => element.innerText);
  assert(!membershipText.includes("Sandbox"), "sandbox copy must be hidden");
  assert(!membershipText.includes("未产生真实扣款"), "sandbox result copy must be hidden");
  assert(membershipText.includes("¥99") && membershipText.includes("¥199"), "real monthly prices");
  await page.click(`[data-testid="buy-${productCode}"]`);
  await page.waitForNavigation({ waitUntil: "networkidle0" });
  assert(new URL(page.url()).pathname.startsWith("/payment/alipay/"), `${productCode} payment route`);
  const orderNo = decodeURIComponent(new URL(page.url()).pathname.split("/").at(-1));
  await page.waitForSelector('[data-testid="alipay-active-qr"]');
  const image = await page.$eval('[data-testid="alipay-active-qr"]', (element) => element.getAttribute("src"));
  const order = await prisma.subscriptionOrder.findUniqueOrThrow({ where: { orderNo }, include: { paymentQrCode: true, product: true } });
  assert(order.amount === expectedAmount && order.product.amount === expectedAmount, `${productCode} server amount`);
  assert(order.status === "PENDING_PAYMENT" && order.paymentProvider === "ALIPAY_MANUAL" && !order.sandbox, `${productCode} initial state`);
  assert(image?.endsWith(order.paymentQrCode?.imageUrl ?? "missing"), `${productCode} active QR shown`);
  const before = await fetch(`${api}/api/subscription/me`, { headers: { authorization: `Bearer ${auth.token}` } }).then((response) => response.json());
  assert(before.plan === "FREE", `${productCode} create leaves FREE`);
  return { orderNo, image };
}

async function main() {
  await cleanup();
  const auth = await login();
  const browser = await puppeteer.launch({ executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", headless: true, args: ["--no-sandbox", "--disable-gpu"] });
  try {
    const page = await browser.newPage();
    await setSession(page, auth);
    const pro = await openProduct(page, auth, "PRO_MONTHLY", 9900);
    await page.click('[data-testid="manual-payment-submitted"]');
    await page.waitForFunction(() => document.body.innerText.includes("付款确认中"));
    const proOrder = await prisma.subscriptionOrder.findUniqueOrThrow({ where: { orderNo: pro.orderNo } });
    const afterSubmit = await fetch(`${api}/api/subscription/me`, { headers: { authorization: `Bearer ${auth.token}` } }).then((response) => response.json());
    assert(proOrder.status === "WAITING_MANUAL_CONFIRMATION" && afterSubmit.plan === "FREE", "submit remains FREE");
    await page.reload({ waitUntil: "networkidle0" });
    const afterRefresh = await fetch(`${api}/api/subscription/me`, { headers: { authorization: `Bearer ${auth.token}` } }).then((response) => response.json());
    assert(afterRefresh.plan === "FREE", "refresh remains FREE");
    const relogin = await login();
    const afterRelogin = await fetch(`${api}/api/subscription/me`, { headers: { authorization: `Bearer ${relogin.token}` } }).then((response) => response.json());
    assert(afterRelogin.plan === "FREE", "relogin remains FREE");
    const pending = await prisma.subscriptionOrder.count({ where: { orderNo: pro.orderNo, status: "WAITING_MANUAL_CONFIRMATION" } });
    assert(pending === 1, "PRO visible in admin pending source");
    await fetch(`${api}/api/subscriptions/orders/${encodeURIComponent(pro.orderNo)}/sandbox-pay`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${auth.token}` }, body: "{}" }).then((response) => assert(response.status === 404, `sandbox endpoint disabled (received ${response.status})`));
    const afterSandbox = await fetch(`${api}/api/subscription/me`, { headers: { authorization: `Bearer ${auth.token}` } }).then((response) => response.json());
    assert(afterSandbox.plan === "FREE", "sandbox bypass impossible");
    const env = Object.fromEntries((await readFile("../backend/.env", "utf8")).split(/\r?\n/).filter((line) => line && !line.startsWith("#") && line.includes("=")).map((line) => { const index = line.indexOf("="); return [line.slice(0, index), line.slice(index + 1)]; }));
    const admin = await prisma.user.findFirstOrThrow({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true, phone: true, role: true } });
    const adminToken = jwt.sign({ userId: admin.id, sub: admin.id, phone: admin.phone, role: admin.role }, env.JWT_SECRET, { expiresIn: "10m" });
    const cancelPro = await fetch(`${api}/api/admin/manual-payment/${encodeURIComponent(pro.orderNo)}/cancel`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${adminToken}` }, body: JSON.stringify({ reason: "OTHER" }) });
    assert(cancelPro.ok, "admin cancels unpaid PRO smoke order");
    const plus = await openProduct(page, auth, "PRO_PLUS_MONTHLY", 19900);
    const plusPending = await prisma.subscriptionOrder.count({ where: { orderNo: plus.orderNo, status: "PENDING_PAYMENT" } });
    assert(plusPending === 1, "PRO+ manual order visible");
    const cancelPlus = await fetch(`${api}/api/subscriptions/orders/${encodeURIComponent(plus.orderNo)}/cancel`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${auth.token}` }, body: "{}" });
    assert(cancelPlus.ok, `user cancels unpaid PRO+ smoke order (received ${cancelPlus.status})`);
    console.log(JSON.stringify({ status: "PASS", sandboxCopyVisible: false, pro: { orderNo: pro.orderNo, amount: 99, afterCreate: "FREE", afterSubmit: "FREE", statusAfterSubmit: proOrder.status }, proPlus: { orderNo: plus.orderNo, amount: 199, afterCreate: "FREE", initialStatus: "PENDING_PAYMENT" }, sandboxEndpoint: 404, adminConfirmCalled: false, cleanup: "scheduled" }, null, 2));
  } finally { await browser.close(); }
}

main().finally(async () => { await cleanup(); await prisma.$disconnect(); });
