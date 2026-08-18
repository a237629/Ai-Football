const { mkdirSync, mkdtempSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { spawn } = require("node:child_process");
require("dotenv").config({ path: "backend/.env" });
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");

const FRONTEND = "http://localhost:3000";
const DEBUG_PORT = 9335;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForJson(url, attempts = 80) {
  for (let index = 0; index < attempts; index += 1) {
    try { const response = await fetch(url); if (response.ok) return response.json(); } catch {}
    await wait(250);
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function main() {
  const prisma = new PrismaClient();
  const user = await prisma.user.findFirst({ where: { status: "ACTIVE" }, orderBy: { id: "asc" } });
  await prisma.$disconnect();
  if (!user) throw new Error("No active local user for UI validation");
  const token = jwt.sign({ userId: user.id, sub: user.id, phone: user.phone, role: user.role }, process.env.JWT_SECRET, { expiresIn: "15m" });
  mkdirSync("docs/assets", { recursive: true });
  const browser = spawn(EDGE, ["--headless=new", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "phase5b-edge-"))}`, "--no-first-run", "--disable-background-networking", "about:blank"], { stdio: "ignore", windowsHide: true });
  try {
    await waitForJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
    const target = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: "PUT" }).then((response) => response.json());
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
    let nextId = 1;
    const pending = new Map();
    const requests = [];
    const responses = [];
    const errors = [];
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (message.id && pending.has(message.id)) { const task = pending.get(message.id); pending.delete(message.id); message.error ? task.reject(new Error(message.error.message)) : task.resolve(message.result); }
      if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
      if (message.method === "Network.responseReceived") responses.push({ url: message.params.response.url, status: message.params.response.status });
      if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails?.text ?? "Runtime exception");
      if (message.method === "Log.entryAdded" && message.params.entry?.level === "error") errors.push(message.params.entry.text);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
    const evaluate = async (expression) => { const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.text); return result.result.value; };
    const waitFor = async (expression, label, attempts = 100) => { for (let index = 0; index < attempts; index += 1) { if (await evaluate(expression)) return; await wait(250); } throw new Error(`Timeout: ${label}`); };
    const viewport = (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    const navigate = async (url, readyText) => { await send("Page.navigate", { url }); await waitFor("document.readyState === 'complete'", url); await waitFor(`document.body?.innerText?.includes(${JSON.stringify(readyText)})`, readyText); await wait(600); };
    const screenshot = async (path) => { const image = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, fromSurface: true }); writeFileSync(path, Buffer.from(image.data, "base64")); };
    const body = () => evaluate("document.body?.innerText ?? ''");

    await Promise.all([send("Network.enable"), send("Page.enable"), send("Runtime.enable"), send("Log.enable")]);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem('football-lab-token',${JSON.stringify(token)})` });
    await send("Network.setCookie", { name: "football-lab-token", value: token, url: FRONTEND });

    const checks = {};
    await viewport(1440, 1000);
    await navigate(`${FRONTEND}/match/2932#match-intelligence`, "积分排名");
    let text = await body();
    checks.rankingCards = ["天狼星", "布鲁马波卡纳", "第 1 名", "第 13 名", "积分", "场次", "胜", "平", "负", "进球", "失球", "净胜"].every((value) => text.includes(value));
    checks.contextAndLink = text.includes("查看完整积分榜") && text.includes("佐加顿斯");
    checks.formAndH2h = text.includes("近期状态") && text.includes("历史交锋") && text.includes("本地数据库暂无双方历史交锋记录");
    checks.availabilityFive = ["N. Jonsson", "M. Nartey", "J. Uneken", "N. Milleskog", "M. Hansen"].every((value) => text.includes(value));
    checks.availabilitySemantics = text.includes("缺席原因未分类") && text.includes("更新时间未知") && !text.includes("暂无伤停");
    checks.compactUnavailable = text.includes("首发及预计阵容数据暂未接入") && text.includes("新闻数据暂未接入");
    await screenshot("docs/assets/product-data-phase5b-intelligence-desktop.png");

    await navigate(`${FRONTEND}/league/113/standings?season=2026`, "积分榜");
    text = await body();
    checks.fullStandings = ["天狼星", "佐加顿斯", "AIK索尔纳", "埃尔夫斯堡", "韦斯特罗斯", "41", "26", "25", "24", "22"].every((value) => text.includes(value));
    checks.localOnlyLabel = text.includes("externalApiRequests = 0") && text.includes("仅展示已通过 API Team ID 安全关联的球队");
    await screenshot("docs/assets/product-data-phase5b-standings-desktop.png");

    await viewport(390, 844);
    await navigate(`${FRONTEND}/match/2932#match-intelligence`, "积分排名");
    checks.mobileRankingColumns = await evaluate("(() => { const headings = [...document.querySelectorAll('p')].filter((node) => node.textContent?.includes('第 ') && node.textContent?.includes(' 名')); if (headings.length < 2) return false; const a = headings[0].getBoundingClientRect(); const b = headings[1].getBoundingClientRect(); return Math.abs(a.top - b.top) < 40 && b.left > a.left; })()");
    checks.mobileAvailabilityVertical = await evaluate("document.documentElement.scrollWidth <= 390");
    await screenshot("docs/assets/product-data-phase5b-intelligence-mobile.png");

    await navigate(`${FRONTEND}/league/113/standings?season=2026`, "积分榜");
    checks.mobileStandings = (await body()).includes("天狼星");
    await screenshot("docs/assets/product-data-phase5b-standings-mobile.png");

    const externalRequests = requests.filter((url) => /api-football\.com/i.test(url) || /v3\/(standings|injuries)/i.test(url));
    const localApiResponses = responses.filter((item) => item.status === 200 && /^http:\/\/localhost:3001\/(matches\/2932(?:\?|$)|league\/113\/standings)/.test(item.url));
    const fatalErrors = errors.filter((message) => !/404 \(Not Found\)|favicon/i.test(message));
    checks.externalRequests = externalRequests.length;
    checks.localApiResponses = localApiResponses;
    checks.fatalErrors = fatalErrors;
    const pass = Object.entries(checks).filter(([key]) => !["localApiResponses", "fatalErrors"].includes(key)).every(([, value]) => value === true || value === 0)
      && localApiResponses.length >= 4 && fatalErrors.length === 0;
    console.log(JSON.stringify({ viewport: ["1440x1000", "390x844"], checks, externalRequests, pass }, null, 2));
    if (!pass) process.exitCode = 1;
    await send("Page.close");
    socket.close();
  } finally { browser.kill(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
