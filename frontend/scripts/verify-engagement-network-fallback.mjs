import process from "node:process";
import puppeteer from "puppeteer-core";

const baseUrl = process.env.ENGAGEMENT_TEST_BASE_URL ?? "http://localhost:3002";
const executablePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });

try {
  const page = await browser.newPage();
  const pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.evaluateOnNewDocument(() => window.localStorage.setItem("football-lab-token", "offline-regression-token"));
  await page.goto(`${baseUrl}/dashboard`, { waitUntil: "networkidle2", timeout: 30_000 });
  await new Promise((resolve) => setTimeout(resolve, 1_000));
  const body = await page.evaluate(() => document.body.innerText);
  const pass = pageErrors.length === 0 && body.includes("赛事服务暂时不可用") && !body.includes("Network Error");
  console.log(JSON.stringify({ backendExpectedOffline: true, pageErrors, gracefulFallbackVisible: body.includes("赛事服务暂时不可用"), result: pass ? "ENGAGEMENT_NETWORK_FALLBACK_PASS" : "ENGAGEMENT_NETWORK_FALLBACK_NOT_APPROVED" }, null, 2));
  if (!pass) process.exitCode = 1;
} finally {
  await browser.close();
}
