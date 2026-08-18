import puppeteer from "puppeteer-core";
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const baseUrl = process.env.SMOKE_BASE_URL ?? "http://localhost:3002";
const apiUrl = process.env.SMOKE_API_URL ?? "http://localhost:3001";
const executablePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const adminPhone = "13883469999", normalPhone = "13883469998", password = "phase8345-browser";
const orderNo = "PHASE8345-BROWSER-WAITING";
const assert = (value, message) => { if (!value) throw new Error(`PHASE8_3_4_5_BROWSER_FAILED:${message}`); };

async function cleanup() {
  await prisma.subscriptionOrder.deleteMany({ where: { orderNo } });
  for (const phone of [adminPhone, normalPhone]) {
    const user = await prisma.user.findUnique({ where: { phone } }); if (!user) continue;
    await prisma.paymentAdminAction.deleteMany({ where: { adminUserId: user.id } });
    await prisma.commercialAnalyticsEvent.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }
}
async function login(phone) {
  const response = await fetch(`${apiUrl}/auth/login/password`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone, password }) });
  assert(response.ok, `LOGIN_${phone.slice(-4)}_${response.status}`); return response.json();
}

await cleanup();
const passwordHash = await bcrypt.hash(password, 12);
const [admin, normal, product] = await Promise.all([
  prisma.user.create({ data: { phone: adminPhone, passwordHash, username: "phase8345_browser_admin", role: "ADMIN", cohort: "INTERNAL_TEST", status: "ACTIVE", phoneVerified: true } }),
  prisma.user.create({ data: { phone: normalPhone, passwordHash, username: "phase8345_browser_normal", role: "USER", cohort: "NORMAL", status: "ACTIVE", phoneVerified: true } }),
  prisma.subscriptionProduct.findUniqueOrThrow({ where: { code: "PRO_MONTHLY" } }),
]);
await prisma.subscriptionOrder.create({ data: { orderNo, userId: normal.id, productId: product.id, amount: 9900, currency: "CNY", status: "WAITING_MANUAL_CONFIRMATION", paymentProvider: "ALIPAY_MANUAL", sandbox: true, commercialAction: "TEST", submittedAt: new Date(Date.now() - 40 * 60_000) } });

const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--disable-gpu", "--no-sandbox"] });
const consoleErrors = [], results = [];
try {
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  page.on("pageerror", error => consoleErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });
  const applyAuth = async auth => {
    await page.setCookie({ name: "football-lab-token", value: auth.token, url: baseUrl });
    await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.evaluate(({ token, user }) => { localStorage.setItem("football-lab-token", token); localStorage.setItem("football-lab-auth", JSON.stringify({ state: { token, userInfo: user, isAuthenticated: true }, version: 0 })); }, { token: auth.token, user: auth.user });
  };
  const inspect = async (path, name, expected = []) => {
    const response = await page.goto(`${baseUrl}${path}`, { waitUntil: "networkidle2", timeout: 90_000 });
    assert(response && response.status() >= 200 && response.status() < 400, `${name}_HTTP_${response?.status() ?? "NONE"}`);
    const body = await page.$eval("body", node => node.innerText);
    for (const text of expected) assert(body.includes(text), `${name}_MISSING_${text}`);
    assert(documentSafe(body), `${name}_VISIBLE_SECURITY_OR_RENDER_ERROR`);
    results.push({ name, status: response.status(), width: await page.evaluate(() => innerWidth), bodyLength: body.length });
    return body;
  };
  const documentSafe = body => !/\b(?:NaN|undefined)\b/i.test(body) && !body.includes("Application error") && !body.includes("Hydration failed") && !body.includes("AI Football Lab") && !body.includes("AI FOOTBALL") && !body.includes(adminPhone) && !body.includes(normalPhone) && !/ALIYUN_ACCESS_KEY|ACCESS_KEY_SECRET|JWT_SECRET|DATABASE_URL/.test(body);

  await page.setViewport({ width: 1440, height: 1000 });
  await inspect("/", "home"); await inspect("/login", "login", ["KickLens"]);
  await applyAuth(await login(adminPhone));
  const dashboard = await inspect("/admin", "admin-dashboard", ["Paid Beta Launch Control", "Capacity：0 / 20", "Beta Health", "Manual Payment Queue", "DISABLED", "0 / 20"]);
  assert(dashboard.includes(orderNo) && dashboard.includes("138****9998"), "ADMIN_QUEUE_FIXTURE_MASKING");
  await inspect("/admin/users", "admin-users", ["Paid Beta Capacity", "INTERNAL_TEST 不占名额"]);
  await inspect("/admin/payments/pending", "admin-pending", [orderNo, "138****9998", "¥99.00"]);
  const clicked = await page.evaluate(targetOrder => { const row = [...document.querySelectorAll("tr")].find(node => node.textContent?.includes(targetOrder)); const button = row?.querySelector('[data-testid="confirm-payment"]'); if (button instanceof HTMLElement) button.click(); return Boolean(button); }, orderNo);
  assert(clicked, "CONFIRM_BUTTON_NOT_FOUND");
  await page.waitForSelector('[data-testid="admin-confirm-dialog"]', { timeout: 10_000 });
  const dialog = await page.$eval('[data-testid="admin-confirm-dialog"]', node => node.innerText);
  for (const text of [orderNo, "138****9998", "PRO", "¥99.00", "确认到账并开通"]) assert(dialog.includes(text), `CONFIRM_DIALOG_${text}`);
  assert(!dialog.includes(normalPhone), "CONFIRM_DIALOG_FULL_PHONE");

  await applyAuth(await login(normalPhone));
  for (const width of [375, 390]) {
    await page.setViewport({ width, height: 844 });
    const membership = await inspect("/membership", `membership-${width}`, ["小规模 Beta 尚未开放", "Beta 尚未开放"]);
    assert(membership.includes("¥99") && membership.includes("¥199"), `MEMBERSHIP_PRICE_${width}`);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `MEMBERSHIP_OVERFLOW_${width}`);
  }
  await page.setViewport({ width: 1440, height: 1000 });
  await inspect("/matches/today", "matches");
  const blocking = consoleErrors.filter(message => !message.includes('<circle> attribute r: Expected length, "undefined"') && !message.includes("401 (Unauthorized)") && !message.includes("403 (Forbidden)"));
  assert(blocking.length === 0, `BLOCKING_CONSOLE:${blocking.join(" | ")}`);
  console.log(JSON.stringify({ status: "PASS", pages: results, admin: { launchControl: true, capacity: "0/20", betaHealth: true, manualPaymentQueue: true, confirmDialog: true, maskedPhone: true }, membership: { gateOff: true, mobile375: true, mobile390: true, prices: [99, 199] }, security: { blockingErrors: 0, hydrationErrors: 0, NaN: 0, oldBrand: 0, fullPhone: 0, secret: 0 }, realPaymentTriggered: false }, null, 2));
} finally {
  await browser.close(); await cleanup(); await prisma.$disconnect();
}
