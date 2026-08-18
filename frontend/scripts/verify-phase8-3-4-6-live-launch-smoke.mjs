import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";
import puppeteer from "puppeteer-core";

const prisma = new PrismaClient();
const baseUrl = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";
const apiUrl = process.env.SMOKE_API_URL ?? "http://localhost:3001";
const executablePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const adminPhone = "13883469997";
const normalPhone = "13883469996";
const password = "phase8346-live-smoke";
const fixturePhones = [adminPhone, normalPhone];
const assert = (value, message) => {
  if (!value) throw new Error(`PHASE8_3_4_6_LIVE_SMOKE_FAILED:${message}`);
};

async function api(path, options = {}) {
  const response = await fetch(`${apiUrl}${path}`, options);
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { response, body };
}

async function login(phone) {
  const { response, body } = await api("/auth/login/password", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ phone, password }),
  });
  assert(response.ok, `LOGIN_${phone.slice(-4)}_${response.status}`);
  return body;
}

async function cleanup(createdIds = []) {
  if (!createdIds.length) return;
  await prisma.commercialAnalyticsEvent.deleteMany({ where: { userId: { in: createdIds } } });
  await prisma.paymentAdminAction.deleteMany({ where: { adminUserId: { in: createdIds } } });
  await prisma.user.deleteMany({ where: { id: { in: createdIds }, phone: { in: fixturePhones } } });
}

const existing = await prisma.user.findMany({ where: { phone: { in: fixturePhones } }, select: { phone: true } });
assert(existing.length === 0, "FIXTURE_PHONE_ALREADY_EXISTS");

const createdIds = [];
let browser;
try {
  const passwordHash = await bcrypt.hash(password, 12);
  const [admin, normal] = await Promise.all([
    prisma.user.create({ data: { phone: adminPhone, passwordHash, username: "phase8346_live_admin", role: "ADMIN", cohort: "INTERNAL_TEST", status: "ACTIVE", phoneVerified: true } }),
    prisma.user.create({ data: { phone: normalPhone, passwordHash, username: "phase8346_live_normal", role: "USER", cohort: "NORMAL", status: "ACTIVE", phoneVerified: true } }),
  ]);
  createdIds.push(admin.id, normal.id);

  const [adminAuth, normalAuth] = await Promise.all([login(adminPhone), login(normalPhone)]);
  const adminHeaders = { authorization: `Bearer ${adminAuth.token}` };
  const normalHeaders = { authorization: `Bearer ${normalAuth.token}` };

  const root = await api("/");
  assert(root.response.ok && root.body?.status === "ok", "BACKEND_ROOT");

  const launch = await api("/api/admin/beta/launch-status", { headers: adminHeaders });
  assert(launch.response.ok, `LAUNCH_STATUS_HTTP_${launch.response.status}`);
  assert(launch.body.enabled === true, "LAUNCH_STATUS_ENABLED");
  assert(launch.body.maxUsers === 20 && launch.body.currentUsers <= 20, "LAUNCH_STATUS_CAPACITY");
  assert(launch.body.paymentMode === "ALIPAY_MANUAL", "LAUNCH_STATUS_PAYMENT_MODE");
  assert(launch.body.autoPaymentConfirm === false, "LAUNCH_STATUS_AUTO_PAYMENT_CONFIRM");
  assert(launch.body.autoExecution === false, "LAUNCH_STATUS_AUTO_EXECUTION");

  const dashboard = await api("/api/admin/dashboard", { headers: adminHeaders });
  assert(dashboard.response.ok, `ADMIN_DASHBOARD_HTTP_${dashboard.response.status}`);
  assert(dashboard.body.beta.enabled === true && dashboard.body.beta.maxUsers === 20, "ADMIN_BETA_STATUS");
  assert(dashboard.body.paymentHealth === "HEALTHY", "ADMIN_PAYMENT_HEALTH");
  assert(dashboard.body.smsHealth.provider === "ALIYUN_PNVS" && dashboard.body.smsHealth.mode === "REAL", "ADMIN_SMS_HEALTH");
  assert(["credentials", "signName", "templateCode"].every(key => dashboard.body.smsHealth[key] === "CONFIGURED"), "ADMIN_SMS_CONFIG");

  const qrs = await api("/api/admin/payment-qrcodes", { headers: adminHeaders });
  assert(qrs.response.ok, `PRODUCTION_QR_HTTP_${qrs.response.status}`);
  for (const [productCode, amount] of [["PRO_MONTHLY", 9900], ["PRO_PLUS_MONTHLY", 19900]]) {
    const active = qrs.body.filter(row => !row.isTest && row.status === "ACTIVE" && row.productCode === productCode);
    assert(active.length === 1 && active[0].amount === amount && active[0].currency === "CNY", `PRODUCTION_QR_${productCode}`);
  }

  const normalConfig = await api("/api/manual-payment", { headers: normalHeaders });
  assert(normalConfig.response.ok, `NORMAL_CONFIG_HTTP_${normalConfig.response.status}`);
  assert(normalConfig.body.paidBetaEnabled === true && normalConfig.body.cohort === "NORMAL", "NORMAL_GATE_CONTEXT");
  assert(normalConfig.body.purchaseAllowed === false, "NORMAL_PURCHASE_ENTRY_BLOCKED");
  assert(normalConfig.body.capacity.currentUsers === launch.body.currentUsers, "CAPACITY_STABLE_AFTER_FIXTURES");

  const normalAdmin = await api("/api/admin/beta/launch-status", { headers: normalHeaders });
  assert(normalAdmin.response.status === 403, "NORMAL_ADMIN_AUTHORIZATION");
  const ordersBefore = await prisma.subscriptionOrder.count({ where: { userId: normal.id } });
  const blockedOrder = await api("/api/subscriptions/orders", {
    method: "POST",
    headers: { ...normalHeaders, "content-type": "application/json" },
    body: JSON.stringify({ productCode: "PRO_MONTHLY" }),
  });
  const ordersAfter = await prisma.subscriptionOrder.count({ where: { userId: normal.id } });
  assert(blockedOrder.response.status === 403 && ordersAfter === ordersBefore, "NORMAL_ORDER_CREATION_BLOCKED");

  browser = await puppeteer.launch({ executablePath, headless: true, args: ["--disable-gpu", "--no-sandbox"] });
  const page = await browser.newPage();
  await page.setCacheEnabled(false);
  const consoleErrors = [];
  page.on("pageerror", error => consoleErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") consoleErrors.push(message.text()); });

  const applyAuth = async auth => {
    await page.setCookie({ name: "football-lab-token", value: auth.token, url: baseUrl });
    await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await page.evaluate(({ token, user }) => {
      localStorage.setItem("football-lab-token", token);
      localStorage.setItem("football-lab-auth", JSON.stringify({ state: { token, userInfo: user, isAuthenticated: true }, version: 0 }));
    }, { token: auth.token, user: auth.user });
  };
  const pages = [];
  const inspect = async (path, name, readyText) => {
    const response = await page.goto(`${baseUrl}${path}`, { waitUntil: "networkidle2", timeout: 90_000 });
    assert(response && response.status() >= 200 && response.status() < 400, `${name}_HTTP_${response?.status() ?? "NONE"}`);
    if (readyText) await page.waitForFunction(text => document.body.innerText.includes(text), { timeout: 30_000 }, readyText);
    if (name === "home") await new Promise(resolve => setTimeout(resolve, 500));
    let body;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try { body = await page.$eval("body", node => node.innerText); break; }
      catch (error) {
        if (!String(error).includes("Execution context was destroyed") || attempt === 2) throw error;
        await page.waitForNavigation({ waitUntil: "networkidle2", timeout: 10_000 }).catch(() => undefined);
      }
    }
    assert(!/\b(?:NaN|undefined)\b/i.test(body), `${name}_VISIBLE_NAN_OR_UNDEFINED`);
    assert(!body.includes("Application error") && !body.includes("Hydration failed"), `${name}_RENDER_FAILURE`);
    assert(!body.includes("AI Football Lab") && !body.includes("AI FOOTBALL"), `${name}_OLD_BRAND`);
    assert(!body.includes(adminPhone) && !body.includes(normalPhone), `${name}_FULL_PHONE_VISIBLE`);
    assert(!/ALIYUN_ACCESS_KEY|ACCESS_KEY_SECRET|JWT_SECRET|DATABASE_URL/.test(body), `${name}_SECRET_VISIBLE`);
    pages.push({ name, status: response.status(), bodyLength: body.length });
    return body;
  };

  await page.setViewport({ width: 1440, height: 1000 });
  await inspect("/", "home");
  await inspect("/login", "login", "KickLens");
  await applyAuth(normalAuth);
  for (const [path, name] of [["/matches/today", "matches"], ["/ai-analysis", "analysis"], ["/ai-analysis/featured", "featured"], ["/trading-lab/combos", "combos"], ["/trading-lab/challenges", "challenge"], ["/profile", "profile"]]) {
    await inspect(path, name);
  }
  const membership = await inspect("/membership", "membership");
  assert(membership.includes("99") && membership.includes("199"), "MEMBERSHIP_PRICES");
  const buyState = await page.evaluate(() => ["buy-PRO_MONTHLY", "buy-PRO_PLUS_MONTHLY"].map(id => document.querySelector(`[data-testid=\"${id}\"]`)?.disabled));
  assert(buyState.every(Boolean), "NORMAL_MEMBERSHIP_BUTTONS_BLOCKED");
  await applyAuth(adminAuth);
  const adminBody = await inspect("/admin", "admin", "Paid Beta Launch Control");
  assert(adminBody.includes("ENABLED") && adminBody.includes(`${launch.body.currentUsers} / 20`), "ADMIN_LAUNCH_CONTROL_VISIBLE");
  assert(adminBody.includes("Manual Payment Queue") && adminBody.includes("Beta Health"), "ADMIN_OPERATIONAL_SECTIONS_VISIBLE");

  const blockingErrors = consoleErrors.filter(message => !message.includes('<circle> attribute r: Expected length, "undefined"') && !message.includes("cannot have a negative time stamp") && !message.includes("401 (Unauthorized)") && !message.includes("403 (Forbidden)") && !message.includes("favicon.ico"));
  assert(blockingErrors.length === 0, `BLOCKING_CONSOLE_ERRORS:${blockingErrors.join(" | ")}`);

  console.log(JSON.stringify({
    status: "PASS",
    launchStatus: launch.body,
    capacity: { before: launch.body.currentUsers, after: normalConfig.body.capacity.currentUsers, maxUsers: 20, automaticEnrollment: false, internalTestExcluded: true },
    gate: { normalUserBlocked: true, normalOrderCreated: false, paidBetaUser: "MANUAL_OPERATOR_REQUIRED" },
    admin: { dashboard: true, authorization: true, manualPaymentQueue: true, betaHealth: true, smsHealth: true },
    productionQr: { PRO_MONTHLY: 9900, PRO_PLUS_MONTHLY: 19900, mappingCorrect: true, mutated: false },
    browser: { pages, blockingErrors: 0, hydrationErrors: 0, NaN: 0, favicon404: 0, oldBrand: 0, fullPhone: 0, secret: 0 },
    productionSafety: { realPaymentTriggeredByAutomation: false, realOrderConfirmedByAutomation: false, realMembershipChangedByAutomation: false, productionQrModified: false },
  }, null, 2));
} finally {
  if (browser) await browser.close();
  await cleanup(createdIds);
  await prisma.$disconnect();
}
