const { mkdirSync, mkdtempSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { spawn } = require("node:child_process");
require("dotenv").config({ path: "backend/.env" });
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");

const FRONTEND = "http://localhost:3000"; const DEBUG_PORT = 9444; const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitJson(url) { for (let i = 0; i < 80; i += 1) { try { const response = await fetch(url); if (response.ok) return response.json(); } catch {} await wait(250); } throw new Error(`Timeout ${url}`); }

async function main() {
  const prisma = new PrismaClient(); const user = await prisma.user.findFirst({ where: { status: "ACTIVE" }, orderBy: { id: "asc" } }); await prisma.$disconnect(); if (!user) throw new Error("No active user");
  const token = jwt.sign({ userId: user.id, sub: user.id, phone: user.phone, role: user.role }, process.env.JWT_SECRET, { expiresIn: "15m" });
  mkdirSync("docs/assets", { recursive: true }); const profile = mkdtempSync(join(tmpdir(), "phase7a-edge-"));
  const browser = spawn(EDGE, ["--headless=new", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-background-networking", "about:blank"], { stdio: "ignore", windowsHide: true });
  try {
    await waitJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`); const target = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: "PUT" }).then((r) => r.json()); const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
    let id = 1; const pending = new Map(); const requests = []; const errors = [];
    socket.addEventListener("message", (event) => { const message = JSON.parse(String(event.data)); if (message.id && pending.has(message.id)) { const item = pending.get(message.id); pending.delete(message.id); message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result); } if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url); if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails?.text ?? "Runtime exception"); });
    const send = (method, params = {}) => new Promise((resolve, reject) => { const callId = id++; pending.set(callId, { resolve, reject }); socket.send(JSON.stringify({ id: callId, method, params })); });
    const evaluate = async (expression) => { const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.text); return result.result.value; };
    const waitFor = async (expression, label) => { for (let i = 0; i < 100; i += 1) { if (await evaluate(expression)) return; await wait(250); } throw new Error(`Timeout ${label}`); };
    const viewport = (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    const navigate = async (path, text) => { await send("Page.navigate", { url: `${FRONTEND}${path}` }); await waitFor("document.readyState === 'complete'", path); await waitFor(`document.body?.innerText?.includes(${JSON.stringify(text)})`, text); await wait(500); return evaluate("document.body.innerText"); };
    const screenshot = async (name) => { const image = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, fromSurface: true }); writeFileSync(`docs/assets/${name}.png`, Buffer.from(image.data, "base64")); };
    await Promise.all([send("Network.enable"), send("Page.enable"), send("Runtime.enable")]); await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem('football-lab-token',${JSON.stringify(token)})` });
    const checks = {}; const pages = [
      ["/ai-analysis", "今日 AI 分析", "phase7a-ai-analysis"], ["/trading-lab/combos", "今日组合", "phase7a-combos"], ["/trading-lab/challenges", "AI 30 日十倍公开挑战", "phase7a-challenge"], ["/trading-lab/experiments", "实验记录", "phase7a-experiments"], ["/membership", "会员方案", "phase7a-membership"],
    ];
    await viewport(1440, 1000);
    for (const [path, ready, name] of pages) { const text = await navigate(path, ready); checks[`${name}Desktop`] = text.includes(ready); await screenshot(`${name}-desktop`); }
    await viewport(390, 844);
    for (const [path, ready, name] of pages) { const text = await navigate(path, ready); const overflow = await evaluate("document.documentElement.scrollWidth > window.innerWidth + 1"); checks[`${name}Mobile`] = text.includes(ready) && !overflow; await screenshot(`${name}-mobile`); }
    checks.analysisRealSnapshot = (await navigate("/ai-analysis", "AI ANALYSIS V1")).includes("完整度");
    checks.comboHonestEmpty = (await navigate("/trading-lab/combos", "今日组合")).includes("暂无有效组合");
    checks.challengeNoAction = (await navigate("/trading-lab/challenges", "AI 30 日十倍公开挑战")).includes("NO_ACTION");
    checks.membershipNoPayment = (await navigate("/membership", "会员方案")).includes("支付尚未开放");
    checks.externalApiFootballRequests = requests.filter((url) => /api-football|api-sports\.io/i.test(url)).length;
    checks.backendRoutes = [...new Set(requests.filter((url) => url.startsWith("http://localhost:3001/")).map((url) => new URL(url).pathname))];
    checks.runtimeErrors = errors; checks.pass = Object.entries(checks).filter(([key]) => /Desktop$|Mobile$|Snapshot$|Empty$|NoAction$|NoPayment$/.test(key)).every(([, value]) => value === true) && checks.externalApiFootballRequests === 0 && errors.length === 0;
    console.log(JSON.stringify(checks, null, 2)); socket.close(); if (!checks.pass) process.exitCode = 1;
  } finally { browser.kill(); }
}
void main().catch((error) => { console.error(error); process.exitCode = 1; });
