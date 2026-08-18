const { chromium } = require("playwright");
const { PrismaClient } = require("../node_modules/@prisma/client");

async function main() {
  const prisma = new PrismaClient();
  const user = await prisma.user.findFirst({ select: { phone: true } });
  await prisma.$disconnect();
  if (!user) throw new Error("No local user available");
  const send = await fetch("http://localhost:3001/auth/send-code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: user.phone, purpose: "LOGIN" }) }).then((response) => response.json());
  const login = await fetch("http://localhost:3001/auth/login/sms", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ phone: user.phone, code: send.code }) }).then((response) => response.json());
  const edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
  const browser = await chromium.launch({ headless: true, executablePath: edge });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await context.addCookies([{ name: "football-lab-token", value: login.token, url: "http://localhost:3002", sameSite: "Lax" }]);
  await context.addInitScript((token) => localStorage.setItem("football-lab-token", token), login.token);
  const page = await context.newPage();
  const requests = [];
  page.on("request", (request) => requests.push(request.url()));
  const checks = {};

  await page.goto("http://localhost:3002/matches/live", { waitUntil: "networkidle" });
  checks.livePage = await page.getByRole("heading", { name: "实时比赛" }).last().isVisible();
  checks.liveEmptyOrCards = await page.locator("text=当前暂无进行中的比赛").isVisible().catch(() => false) || await page.locator("article").count() > 0;
  await page.screenshot({ path: "docs/assets/phase-a-mobile-live.png", fullPage: true });

  for (const [kind, empty] of [["european", "暂无海外欧赔数据"], ["asian", "暂无海外亚盘数据"], ["totals", "暂无海外大小球数据"]]) {
    await page.goto(`http://localhost:3002/odds/${kind}`, { waitUntil: "networkidle" });
    await page.getByText(empty).waitFor({ timeout: 10000 });
    checks[`${kind}Empty`] = await page.getByText(empty).isVisible();
  }
  await page.screenshot({ path: "docs/assets/phase-a-mobile-odds-empty.png", fullPage: true });

  await page.goto("http://localhost:3002/favorites", { waitUntil: "networkidle" });
  checks.favoriteList = await page.getByText("我的收藏", { exact: true }).first().isVisible();
  await page.goto("http://localhost:3002/follows", { waitUntil: "networkidle" });
  checks.followList = await page.getByText("我的关注", { exact: true }).first().isVisible();
  await page.goto("http://localhost:3002/profile", { waitUntil: "networkidle" });
  checks.profile = await page.getByRole("heading", { name: "用户中心" }).last().isVisible();

  await page.goto("http://localhost:3002/match/32?odds=asian", { waitUntil: "networkidle" });
  const removeFavorite = page.getByRole("button", { name: "已收藏", exact: true });
  if (await removeFavorite.isVisible().catch(() => false)) {
    await removeFavorite.click(); await page.waitForFunction(() => [...document.querySelectorAll("button")].some((button) => button.textContent?.trim() === "收藏" && !button.disabled));
    await page.getByRole("button", { name: "收藏", exact: true }).click(); await page.getByRole("button", { name: "已收藏", exact: true }).waitFor();
    checks.favoriteToggleRestored = true;
  } else checks.favoriteToggleRestored = false;
  const removeFollow = page.getByRole("button", { name: "已关注", exact: true });
  if (await removeFollow.isVisible().catch(() => false)) {
    await removeFollow.click(); await page.waitForFunction(() => [...document.querySelectorAll("button")].some((button) => button.textContent?.trim() === "关注" && !button.disabled));
    await page.getByRole("button", { name: "关注", exact: true }).click(); await page.getByRole("button", { name: "已关注", exact: true }).waitFor();
    checks.followToggleRestored = true;
  } else checks.followToggleRestored = false;
  checks.oddsDeepLink = await page.getByRole("button", { name: "亚盘" }).count() > 0;

  const external = requests.filter((url) => !/^http:\/\/localhost:(3001|3002)\//.test(url) && !url.startsWith("data:") && !url.startsWith("blob:"));
  const forbiddenExternal = external.filter((url) => /\/fixtures(?:\?|$)|\/odds(?:\/live)?(?:\?|$)/i.test(url));
  await browser.close();
  console.log(JSON.stringify({ viewport: "390x844", checks, requests: requests.length, externalResourceRequests: external.length, externalApiRequests: forbiddenExternal.length, forbiddenExternalRequests: forbiddenExternal.length }, null, 2));
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
