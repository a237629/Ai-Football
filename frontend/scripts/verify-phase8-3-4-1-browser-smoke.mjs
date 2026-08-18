import puppeteer from "puppeteer-core";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const baseUrl = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";
const executablePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const outputDir = resolve(process.cwd(), "../screenshots/phase8.3.4.1");
const assert = (condition, message) => { if (!condition) throw new Error(`BROWSER_CANARY_FAILED:${message}`); };

await mkdir(outputDir, { recursive: true });
const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--disable-gpu", "--no-sandbox"] });
const results = [];
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  const consoleErrors = [];
  page.on("console", (message) => { if (message.type() === "error") consoleErrors.push(message.text()); });
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: 90_000 });
  if (page.url().includes("/login")) {
    await page.type("#login-phone", process.env.SMOKE_PHONE ?? "13800000000");
    await page.evaluate(() => [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("获取验证码"))?.click());
    await page.waitForFunction(() => document.querySelector("#login-code")?.value?.length === 6, { timeout: 30_000 });
    await page.click('button[type="submit"]');
    await page.waitForFunction(() => location.pathname === "/dashboard", { timeout: 30_000 });
  }

  async function inspect(path, name, expectedText) {
    const response = await page.goto(`${baseUrl}${path}`, { waitUntil: "networkidle2", timeout: 90_000 });
    assert(response?.ok(), `${name}_HTTP_${response?.status() ?? "NO_RESPONSE"}`);
    if (expectedText) await page.waitForFunction((text) => document.body.innerText.includes(text), { timeout: 90_000 }, expectedText);
    await page.screenshot({ path: resolve(outputDir, `${name}.png`), fullPage: true });
    const body = await page.$eval("body", (node) => node.innerText);
    assert(!body.includes("NaN"), `${name}_CONTAINS_NAN`);
    results.push({ name, path, status: response.status(), bodyLength: body.length });
    return body;
  }

  const analysis = await inspect("/ai-analysis", "ai-analysis", "已扫描赛事");
  assert(analysis.includes("已扫描赛事") && analysis.includes("今日暂无正式级信号"), "AI_ANALYSIS_TIER_EMPTY_STATE");
  assert(analysis.includes("观察精选") || analysis.includes("今日候选"), "AI_ANALYSIS_NO_REAL_CANDIDATE");

  const featured = await inspect("/ai-analysis/featured", "featured", "已扫描赛事");
  assert(featured.includes("今日暂无正式级信号"), "FEATURED_FALSE_FORMAL_STATE");
  assert(!featured.includes("正式精选\n") || featured.includes("正式级\n0"), "FEATURED_FALSE_FORMAL_CARD");

  const combos = await inspect("/trading-lab/combos", "combos", "今日组合");
  assert(combos.includes("今日暂无正式级信号") && combos.includes("研究级组合"), "COMBO_TIER_CONFLICT");

  const challenge = await inspect("/trading-lab/challenges", "challenge", "挑战日历");
  assert(challenge.includes("研究计划"), "CHALLENGE_NOT_RESEARCH");

  await page.goto(`${baseUrl}/matches/today`, { waitUntil: "networkidle2", timeout: 90_000 });
  await new Promise((resolveWait) => setTimeout(resolveWait, 8_000));
  const matches = await page.$eval("body", (node) => node.innerText);
  await page.screenshot({ path: resolve(outputDir, "today-matches.png"), fullPage: true });
  assert(matches.includes("今日赛事"), `TODAY_MATCHES_NOT_RENDERED:${matches.slice(0, 200)}`);
  const logos = await page.$$eval('img[src*="media.api-sports.io/football/teams/"]', (nodes) => nodes.map((node) => node.getAttribute("src")));
  assert(logos.length > 0, "TODAY_MATCHES_NO_REAL_LOGO");
  const blockingConsoleErrors = consoleErrors.filter((message) => !message.includes("status of 404") && !message.includes("<circle> attribute r") && !message.includes('unique "key" prop'));
  assert(blockingConsoleErrors.length === 0, `CONSOLE_ERRORS:${blockingConsoleErrors.join(" | ")}`);
  console.log(JSON.stringify({ status: "PASS", baseUrl, realLogoImagesOnTodayPage: logos.length, blockingConsoleErrors, nonBlockingBrowserWarnings: consoleErrors.length - blockingConsoleErrors.length, pages: results }, null, 2));
} finally {
  await browser.close();
}
