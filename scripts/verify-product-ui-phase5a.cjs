const { mkdirSync, mkdtempSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { spawn } = require("node:child_process");
require("dotenv").config({ path: "backend/.env" });
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");

const FRONTEND = "http://localhost:3000";
const API = "http://localhost:3001";
const DEBUG_PORT = 9333;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForJson(url, attempts = 80) {
  for (let index = 0; index < attempts; index += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) return response.json();
    } catch {}
    await wait(250);
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function main() {
  const prisma = new PrismaClient();
  const user = await prisma.user.findFirst({ where: { status: "ACTIVE" }, orderBy: { id: "asc" } });
  await prisma.$disconnect();
  if (!user) throw new Error("No active local user is available for authenticated UI validation");
  const authToken = jwt.sign({ userId: user.id, sub: user.id, phone: user.phone, role: user.role }, process.env.JWT_SECRET, { expiresIn: "15m" });
  mkdirSync("docs/assets", { recursive: true });
  const profile = mkdtempSync(join(tmpdir(), "phase5a-edge-"));
  const browser = spawn(EDGE, [
    "--headless=new",
    `--remote-debugging-port=${DEBUG_PORT}`,
    `--user-data-dir=${profile}`,
    "--no-first-run",
    "--disable-background-networking",
    "about:blank",
  ], { stdio: "ignore", windowsHide: true });

  try {
    await waitForJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
    const target = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: "PUT" }).then((response) => response.json());
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });

    let nextId = 1;
    const pending = new Map();
    const requests = [];
    const pageErrors = [];
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id && pending.has(message.id)) {
        const item = pending.get(message.id);
        pending.delete(message.id);
        message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result);
      }
      if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
      if (message.method === "Runtime.exceptionThrown") pageErrors.push(message.params.exceptionDetails?.text ?? "Runtime exception");
      if (message.method === "Log.entryAdded" && message.params.entry?.level === "error") pageErrors.push(message.params.entry.text);
    });
    function send(method, params = {}) {
      const id = nextId++;
      socket.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    }
    async function evaluate(expression) {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
      return result.result.value;
    }
    async function waitFor(expression, label, attempts = 80) {
      for (let index = 0; index < attempts; index += 1) {
        if (await evaluate(expression)) return;
        await wait(250);
      }
      const diagnostic = await evaluate("({ href: location.href, text: document.body?.innerText?.slice(0, 800) ?? '' })");
      throw new Error(`Timeout: ${label}\n${JSON.stringify(diagnostic)}`);
    }
    async function setViewport(width, height) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    }
    async function navigate(url, readyText) {
      await send("Page.navigate", { url });
      await waitFor("document.readyState === 'complete'", url);
      if (readyText) await waitFor(`document.body?.innerText?.includes(${JSON.stringify(readyText)})`, readyText);
      await wait(600);
    }
    async function screenshot(path) {
      const result = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, fromSurface: true });
      writeFileSync(path, Buffer.from(result.data, "base64"));
    }
    const bodyText = () => evaluate("document.body?.innerText ?? ''");
    const countText = (value) => evaluate(`Array.from(document.querySelectorAll('*')).filter((node) => node.children.length === 0 && node.textContent?.trim() === ${JSON.stringify(value)}).length`);

    await Promise.all([send("Network.enable"), send("Page.enable"), send("Runtime.enable"), send("Log.enable")]);
    await send("Page.addScriptToEvaluateOnNewDocument", {
      source: `localStorage.setItem('football-lab-token',${JSON.stringify(authToken)})`,
    });
    await send("Network.setCookie", {
      name: "football-lab-token",
      value: authToken,
      url: FRONTEND,
    });
    const today = await fetch(`${API}/matches/today?date=2026-08-10`).then((response) => response.json());
    const preferredSampleIds = [2914, 2932, 2933, 2974, 2940];
    const samples = preferredSampleIds.map((matchId) => today.data.find((item) => item.matchId === matchId)).filter(Boolean);
    const checks = {};

    await setViewport(1440, 1000);
    await navigate(`${FRONTEND}/`, "今日足球市场");
    checks.rootRedirect = (await evaluate("location.pathname")) === "/dashboard";
    let text = await bodyText();
    checks.dashboardRealMatches = text.includes("今日重点赛事");
    checks.dashboardMovements = text.includes("市场异动榜");
    checks.noLegacyWaiting = !text.includes("等待真实赔率采集");
    checks.noAiPlaceholder = !text.includes("暂无AI机会");
    await screenshot("docs/assets/product-ui-phase5a-dashboard-desktop.png");

    await setViewport(390, 844);
    await navigate(`${FRONTEND}/dashboard`, "今日足球市场");
    checks.mobileDashboard = (await bodyText()).includes("今日足球市场");
    await screenshot("docs/assets/product-ui-phase5a-dashboard-mobile.png");

    await setViewport(1440, 1000);
    await navigate(`${FRONTEND}/matches/today?date=2026-08-10`, "今日赛事");
    checks.todayCards = await evaluate(`document.querySelectorAll('article').length >= ${today.data.length}`);
    checks.beidanNoFakeSporttery = (await bodyText()).includes("官方赔率当前未接入");
    await screenshot("docs/assets/product-ui-phase5a-today-desktop.png");

    const detailConsistency = [];
    for (const sample of samples) {
      await navigate(`${FRONTEND}/match/${sample.matchId}`, sample.homeTeam.nameZh);
      text = await bodyText();
      const alts = await evaluate("Array.from(document.images).map((image) => image.alt)");
      const expectedLogos = [sample.homeTeam, sample.awayTeam].filter((team) => team.logo).map((team) => `${team.nameZh}队徽`);
      detailConsistency.push({
        matchId: sample.matchId,
        league: text.includes(sample.league.nameZh),
        home: text.includes(sample.homeTeam.nameZh),
        away: text.includes(sample.awayTeam.nameZh),
        logos: expectedLogos.every((name) => alts.includes(name)),
      });
    }
    checks.detailConsistency = detailConsistency;
    checks.detailConsistencyPass = detailConsistency.every((item) => item.league && item.home && item.away && item.logos);

    await navigate(`${FRONTEND}/match/2914?odds=european#match-odds`, "博托沙尼");
    text = await bodyText();
    checks.officialChineseDetail = text.includes("博托沙尼") && text.includes("胡内多阿拉乌鸦");
    checks.noEnglishRegression = !text.includes("FC Botosani") && !text.includes("Corvinul Hunedoara");
    checks.detailBookmakerRows = ["Bet365", "Pinnacle", "SBO", "必发"].every((name) => text.includes(name));
    await screenshot("docs/assets/product-ui-phase5a-detail-desktop.png");

    await navigate(`${FRONTEND}/match/877`, "胜平负");
    text = await bodyText();
    checks.sportteryHad = ["胜平负", "2.77", "3.25", "2.17"].every((value) => text.includes(value));
    checks.sportteryHhad = ["让球胜平负", "1.51", "3.80", "4.90"].every((value) => text.includes(value));

    await navigate(`${FRONTEND}/odds/european`, "欧赔监控");
    checks.monitorMatchModules = await countText("查看详情 →");
    checks.monitorGrouped = checks.monitorMatchModules === 16;
    text = await bodyText();
    checks.monitorFourRows = ["Bet365", "Pinnacle", "SBO", "必发"].every((name) => text.includes(name));
    await screenshot("docs/assets/product-ui-phase5a-odds-monitor-desktop.png");

    await setViewport(390, 844);
    await navigate(`${FRONTEND}/match/2914?odds=asian#match-odds`, "博托沙尼");
    checks.mobileDetail = (await bodyText()).includes("博托沙尼");
    await screenshot("docs/assets/product-ui-phase5a-detail-mobile.png");

    const externalApiRequests = requests.filter((url) => /api-football\.com/i.test(url) || /media\.api-sports\.io\/football\/(fixtures|odds|standings|injuries)/i.test(url));
    const aggregateOddsRequests = requests.filter((url) => /^http:\/\/localhost:3001\/odds-v2\/monitor\/(dashboard|match\/\d+)/.test(url));
    checks.externalApiRequests = externalApiRequests.length;
    const fatalPageErrors = pageErrors.filter((message) => !message.includes("404 (Not Found)"));
    checks.pageErrors = pageErrors;
    checks.fatalPageErrors = fatalPageErrors;
    console.log(JSON.stringify({
      viewport: ["1440x1000", "390x844"],
      samples: samples.map((item) => item.matchId),
      checks,
      requests: requests.length,
      externalApiRequests,
      aggregateOddsRequests: [...new Set(aggregateOddsRequests)],
    }, null, 2));
    await send("Page.close");
    socket.close();
    const required = checks.rootRedirect && checks.dashboardRealMatches && checks.dashboardMovements && checks.noLegacyWaiting
      && checks.detailConsistencyPass && checks.officialChineseDetail && checks.noEnglishRegression
      && checks.detailBookmakerRows && checks.sportteryHad && checks.sportteryHhad
      && checks.monitorGrouped && checks.monitorFourRows && checks.externalApiRequests === 0 && fatalPageErrors.length === 0;
    if (!required) process.exitCode = 1;
  } finally {
    browser.kill();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
