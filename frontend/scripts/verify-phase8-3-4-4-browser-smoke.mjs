import puppeteer from "puppeteer-core";

const baseUrl = process.env.SMOKE_BASE_URL ?? "http://localhost:3002";
const executablePath = process.env.CHROME_PATH ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const assert = (value, message) => { if (!value) throw new Error(`PHASE8_3_4_4_BROWSER_FAILED:${message}`); };
const browser = await puppeteer.launch({ executablePath, headless: true, args: ["--disable-gpu", "--no-sandbox"] });
const results = [], browserErrors = [];

try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000, deviceScaleFactor: 1 });
  page.on("pageerror", error => browserErrors.push(error.message));
  page.on("console", message => { if (message.type() === "error") browserErrors.push(message.text()); });

  const inspect = async (path, name) => {
    const response = await page.goto(`${baseUrl}${path}`, { waitUntil: "networkidle2", timeout: 90_000 });
    assert(response?.ok(), `${name}_HTTP_${response?.status() ?? "NO_RESPONSE"}`);
    const state = await page.evaluate(() => ({ title: document.title, body: document.body.innerText, icon: document.querySelector('link[rel~="icon"]')?.href ?? "" }));
    assert(state.title.includes("KickLens"), `${name}_BRAND_TITLE`);
    assert(!/\b(?:NaN|undefined)\b/i.test(state.body), `${name}_INVALID_VALUE`);
    assert(!state.body.includes("Application error") && !state.body.includes("Hydration failed"), `${name}_RENDER_ERROR`);
    assert(!/AI[- ]?Football[- ]?Trading[- ]?Lab/i.test(state.body), `${name}_LEGACY_BRAND`);
    assert(state.icon.endsWith("/icon.svg"), `${name}_FAVICON`);
    results.push({ name, requestedPath: path, finalPath: new URL(page.url()).pathname, status: response.status(), bodyLength: state.body.length });
    return state.body;
  };

  const login = await inspect("/login", "login");
  assert(login.includes("欢迎回到策略中心") && login.includes("立即注册"), "LOGIN_CONTENT");
  const registerClicked = await page.$$eval("button", buttons => { const target = buttons.find(button => button.textContent?.includes("立即注册")); target?.click(); return Boolean(target); });
  assert(registerClicked, "REGISTRATION_TOGGLE_MISSING");
  await page.waitForSelector("#register-phone", { timeout: 10_000 });
  assert(await page.$("#register-phone") && await page.$("#register-code") && await page.$("#register-password") && await page.$("#confirm-password"), "REGISTRATION_FORM_FIELDS");
  results.push({ name: "registration-toggle", requestedPath: "/login", finalPath: "/login", status: 200, bodyLength: (await page.$eval("body", node => node.innerText)).length });

  for (const [path, name] of [["/", "home"], ["/matches/today", "today"], ["/ai-analysis", "ai-analysis"], ["/ai-analysis/featured", "featured"], ["/trading-lab/combos", "combos"], ["/trading-lab/challenges", "challenge"], ["/membership", "membership"], ["/profile", "profile"], ["/admin", "admin"]]) await inspect(path, name);
  const adminResult = results.find(row => row.name === "admin");
  assert(adminResult?.finalPath === "/login", "ADMIN_ANONYMOUS_GUARD");
  const iconResponse = await page.goto(`${baseUrl}/icon.svg`, { waitUntil: "domcontentloaded", timeout: 30_000 });
  assert(iconResponse?.ok(), `ICON_HTTP_${iconResponse?.status() ?? "NO_RESPONSE"}`);
  const blocking = browserErrors.filter(message => !message.includes("401 (Unauthorized)") && !message.includes("status code 401") && !message.includes("403 (Forbidden)") && !message.includes("favicon") && !message.includes('<circle> attribute r: Expected length, "undefined"'));
  assert(blocking.length === 0, `BLOCKING_CONSOLE:${blocking.join(" | ")}`);
  console.log(JSON.stringify({ status: "PASS", baseUrl, pages: results, registrationForm: "PASS", anonymousAdminGuard: "PASS", favicon: "PASS", blockingConsoleErrors: blocking }, null, 2));
} finally {
  await browser.close();
}
