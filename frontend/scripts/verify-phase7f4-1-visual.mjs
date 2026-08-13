import { mkdir } from "node:fs/promises";
import path from "node:path";
import puppeteer from "puppeteer-core";

const baseUrl = process.env.PHASE7F41_BASE_URL ?? "http://localhost:3000";
const executablePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const outputDir = path.resolve(process.cwd(), "..", "docs", "assets", "phase7f4.1");
const userDataDir = path.resolve(process.cwd(), "..", "runtime-logs", "phase7f4.1", "browser-profile");
const viewports = [["desktop", { width: 1440, height: 1000, deviceScaleFactor: 1 }], ["mobile", { width: 390, height: 844, deviceScaleFactor: 1 }]];
const forbidden = ["MATCH ID", "providerFixtureId", "analysisVersion", "analysis-v1", "analysis-v2", "PostgreSQL", "DATA_SOURCE_REQUIRED", "ODDS V2 REAL DATA ONLY"];
const zh = {
  code: "\u7ade\u5f69001 | \u5317\u53550014",
  away: "\u963f\u65af\u987f\u7ef4\u62c9",
  ai: "AI\u7efc\u5408\u5206\u6790",
  confidence: "AI\u53ef\u4fe1\u5ea6",
  risk: "\u98ce\u9669\u7b49\u7ea7",
  odds: "\u8d54\u7387\u6570\u636e",
  opening: "\u521d\u8d54",
  current: "\u5f53\u524d",
  h2h: "\u5386\u53f2\u4ea4\u950b",
  noH2h: "\u6682\u65e0\u5386\u53f2\u4ea4\u950b\u6570\u636e",
  latest: "\u6700\u8fd1",
  codeButton: "\u83b7\u53d6\u9a8c\u8bc1\u7801",
  loading: "\u6b63\u5728\u52a0\u8f7d\u6bd4\u8d5b\u6570\u636e",
  waiting: "\u6b63\u5728\u7b49\u5f85\u6570\u636e\u5b8c\u5584",
};

await mkdir(outputDir, { recursive: true });
const browser = await puppeteer.launch({ executablePath, headless: true, userDataDir, args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"] });
const results = [];
try {
  const page = await browser.newPage();
  await page.setViewport(viewports[0][1]);
  await page.goto(`${baseUrl}/login`, { waitUntil: "domcontentloaded", timeout: 30_000 });
  if (page.url().includes("/login")) {
    await page.type("#login-phone", process.env.PHASE7F41_PHONE ?? "13800000000");
    await page.evaluate((label) => [...document.querySelectorAll("button")].find((button) => button.textContent?.includes(label))?.click(), zh.codeButton);
    await page.waitForFunction(() => document.querySelector("#login-code")?.value?.length === 6, { timeout: 20_000 });
    await page.click('button[type="submit"]');
    await page.waitForFunction(() => location.pathname === "/dashboard", { timeout: 20_000 });
  }
  for (const [name, viewport] of viewports) {
    await page.setViewport(viewport);
    await page.goto(`${baseUrl}/match/3458`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    await page.waitForFunction((loading) => !document.body.innerText.includes(loading), { timeout: 20_000 }, zh.loading).catch(() => undefined);
    await page.waitForFunction((labels) => document.body.innerText.includes(labels.confidence) || document.body.innerText.includes(labels.waiting), { timeout: 20_000 }, zh).catch(() => undefined);
    const metrics = await page.evaluate((input) => {
      const text = document.body.innerText;
      return { pageText: text.slice(0, 300), headerReady: text.includes(input.zh.code) && text.includes(input.zh.away), aiReady: text.includes(input.zh.ai) && text.includes(input.zh.confidence) && text.includes(input.zh.risk), oddsReady: text.includes(input.zh.odds) && text.includes(input.zh.opening) && text.includes(input.zh.current), friendlyEmptyState: !text.includes(input.zh.h2h) || text.includes(input.zh.noH2h) || text.includes(input.zh.latest), forbiddenVisible: input.forbidden.filter((value) => text.includes(value)), horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
    }, { forbidden, zh });
    const screenshot = path.join(outputDir, `match-detail-${name}.png`);
    await page.screenshot({ path: screenshot, type: "png", fullPage: true });
    results.push({ viewport: name, screenshot, ...metrics });
  }
} finally { await browser.close(); }
const failures = results.filter((result) => !result.headerReady || !result.aiReady || !result.oddsReady || !result.friendlyEmptyState || result.horizontalOverflow || result.forbiddenVisible.length);
console.log(JSON.stringify({ results, failures, result: failures.length ? "FAIL" : "PASS" }, null, 2));
if (failures.length) process.exitCode = 1;
