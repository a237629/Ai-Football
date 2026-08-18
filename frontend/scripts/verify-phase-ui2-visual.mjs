import { mkdir } from "node:fs/promises";
import path from "node:path";
import process from "node:process";
import puppeteer from "puppeteer-core";

const baseUrl = process.env.UI2_BASE_URL ?? "http://localhost:3000";
const phone = process.env.UI2_TEST_PHONE ?? "13800000000";
const executablePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const outputDir = path.resolve(process.cwd(), "..", "docs", "screenshots", "phase-ui2");
const delay = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

const routes = [
  ["today", "/matches/today"],
  ["odds-european", "/odds/european"],
  ["odds-asian", "/odds/asian"],
  ["ai-analysis", "/ai-analysis"],
  ["ai-featured", "/ai-analysis/featured"],
  ["ai-model", "/ai-analysis/model"],
  ["challenge", "/trading-lab/challenges"],
];
const viewports = [
  ["desktop", { width: 1440, height: 900, deviceScaleFactor: 1 }],
  ["mobile", { width: 390, height: 844, deviceScaleFactor: 1 }],
];

await mkdir(outputDir, { recursive: true });
const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

try {
  const page = await browser.newPage();
  await page.setViewport(viewports[0][1]);
  await page.goto(`${baseUrl}/login`, { waitUntil: "networkidle2" });
  await page.type("#login-phone", phone);
  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll("button")];
    const codeButton = buttons.find((button) => button.textContent?.includes("获取验证码"));
    codeButton?.click();
  });
  await page.waitForFunction(() => document.querySelector("#login-code")?.value?.length === 6);
  await page.click('button[type="submit"]');
  await page.waitForFunction(() => location.pathname === "/dashboard");
  if (!page.url().includes("/dashboard")) {
    throw new Error(`登录失败，当前页面：${page.url()}`);
  }

  const results = [];
  for (const [viewportName, viewport] of viewports) {
    await page.setViewport(viewport);
    for (const [name, route] of routes) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: "networkidle2" });
      await delay(900);
      const metrics = await page.evaluate(() => ({
        title: document.querySelector("h1")?.textContent?.trim() ?? "",
        scrollWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
        loginRedirect: location.pathname === "/login",
        internalAvailabilityCode: document.body.innerText.includes("AVAILABILITY_UNKNOWN"),
      }));
      const screenshot = path.join(outputDir, `${name}-${viewportName}.png`);
      await page.screenshot({ path: screenshot, type: "png" });
      results.push({ viewport: viewportName, route, screenshot, ...metrics });
    }
  }

  const failures = results.filter(
    (result) => result.loginRedirect || result.internalAvailabilityCode || result.scrollWidth > result.viewportWidth,
  );
  console.log(JSON.stringify({ results, failures }, null, 2));
  if (failures.length > 0) process.exitCode = 1;
} finally {
  await browser.close();
}
