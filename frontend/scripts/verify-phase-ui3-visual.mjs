import { mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import puppeteer from "puppeteer-core";

const baseUrl = process.env.UI3_BASE_URL ?? "http://localhost:3000";
const executablePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const outputDir = path.resolve(process.cwd(), "..", "docs", "assets", "phase-ui3");
const routes = [["homepage", "/dashboard", "AI 产品中心"], ["today-combo", "/trading-lab/combos", "综合今日赛事基本面"], ["ai-challenge", "/trading-lab/challenges", "正式计划只接受"], ["membership", "/membership", "会员状态"]];
const viewports = [["desktop", { width: 1440, height: 900, deviceScaleFactor: 1 }], ["mobile", { width: 390, height: 844, deviceScaleFactor: 1 }]];
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

await mkdir(outputDir, { recursive: true });
const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const results = [];
try {
  const page = await browser.newPage();
  for (const [viewportName, viewport] of viewports) {
    await page.setViewport(viewport);
    for (const [name, route, title] of routes) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: "networkidle2", timeout: 30_000 });
      await page.waitForFunction((marker) => document.body.innerText.includes(marker), { timeout: 20_000 }, title);
      await delay(300);
      const metrics = await page.evaluate((expectedTitle) => {
        const main = document.querySelector("main");
        const visible = [...(main?.querySelectorAll("p,span,a,button,label,h1,h2") ?? [])].filter((element) => { const style = getComputedStyle(element); const box = element.getBoundingClientRect(); return style.visibility !== "hidden" && style.display !== "none" && box.width > 0 && box.height > 0 && element.textContent?.trim(); });
        const small = visible.filter((element) => Number.parseFloat(getComputedStyle(element).fontSize) < 13).slice(0, 5).map((element) => ({ text: element.textContent?.trim().slice(0, 40), size: getComputedStyle(element).fontSize }));
        return { title: document.querySelector("h1")?.textContent?.trim() ?? "", titleFound: document.body.innerText.includes(expectedTitle), horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1, small };
      }, title);
      const screenshot = path.join(outputDir, `${name}-${viewportName}.png`);
      await page.screenshot({ path: screenshot, type: "png", fullPage: true });
      results.push({ viewport: viewportName, route, screenshot, ...metrics });
    }
  }
} finally { await browser.close(); }
const failures = results.filter((result) => !result.titleFound || result.horizontalOverflow || result.small.length);
console.log(JSON.stringify({ results, failures, result: failures.length ? "PHASE_UI3_VISUAL_NOT_APPROVED" : "PHASE_UI3_VISUAL_PASS" }, null, 2));
if (failures.length) process.exitCode = 1;
