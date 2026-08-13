const { mkdirSync, mkdtempSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { spawn } = require("node:child_process");
require("dotenv").config({ path: "backend/.env" });
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");

const FRONTEND = "http://localhost:3000";
const DEBUG_PORT = 9337;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitForJson(url) { for (let index = 0; index < 80; index += 1) { try { const response = await fetch(url); if (response.ok) return response.json(); } catch {} await wait(250); } throw new Error(`Timeout waiting for ${url}`); }

async function main() {
  const prisma = new PrismaClient();
  const user = await prisma.user.findFirst({ where: { status: "ACTIVE" }, orderBy: { id: "asc" } });
  await prisma.$disconnect();
  if (!user) throw new Error("No active user for UI verification");
  const token = jwt.sign({ userId: user.id, sub: user.id, phone: user.phone, role: user.role }, process.env.JWT_SECRET, { expiresIn: "15m" });
  mkdirSync("docs/assets", { recursive: true });
  const browser = spawn(EDGE, ["--headless=new", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "phase5b1-edge-"))}`, "--no-first-run", "--disable-background-networking", "about:blank"], { stdio: "ignore", windowsHide: true });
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
      if (message.id && pending.has(message.id)) { const item = pending.get(message.id); pending.delete(message.id); message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result); }
      if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
      if (message.method === "Network.responseReceived") responses.push({ url: message.params.response.url, status: message.params.response.status });
      if (message.method === "Runtime.exceptionThrown") errors.push(message.params.exceptionDetails?.text ?? "Runtime exception");
      if (message.method === "Log.entryAdded" && message.params.entry?.level === "error") errors.push(message.params.entry.text);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
    const evaluate = async (expression) => { const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (result.exceptionDetails) throw new Error(result.exceptionDetails.text); return result.result.value; };
    const waitFor = async (expression, label) => { for (let index = 0; index < 100; index += 1) { if (await evaluate(expression)) return; await wait(250); } throw new Error(`Timeout: ${label}`); };
    const viewport = (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    const navigate = async (url, text) => { await send("Page.navigate", { url }); await waitFor("document.readyState === 'complete'", url); await waitFor(`document.body?.innerText?.includes(${JSON.stringify(text)})`, text); await wait(500); };
    const screenshot = async (path) => { const result = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, fromSurface: true }); writeFileSync(path, Buffer.from(result.data, "base64")); };
    const text = () => evaluate("document.body?.innerText ?? ''");
    await Promise.all([send("Network.enable"), send("Page.enable"), send("Runtime.enable"), send("Log.enable")]);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem('football-lab-token',${JSON.stringify(token)})` });
    await send("Network.setCookie", { name: "football-lab-token", value: token, url: FRONTEND });

    const checks = { leagues: [] };
    await viewport(1440, 1000);
    for (const expected of [{ id: 113, rows: 16 }, { id: 283, rows: 16 }, { id: 94, rows: 18 }]) {
      await navigate(`${FRONTEND}/league/${expected.id}/standings?season=2026`, "身份映射完整");
      const body = await text();
      checks.leagues.push({ leagueId: expected.id, expectedRows: expected.rows, renderedRows: await evaluate("document.querySelectorAll('tbody tr').length"), coverage: body.includes(`已映射 ${expected.rows} / Provider ${expected.rows}`), current: body.includes("数据状态 CURRENT") });
      if (expected.id === 113) {
        checks.fiveMappedTeams = ["Hammarby FF", "BK Hacken", "Gais", "Malmo FF", "IFK Goteborg"].every((name) => body.includes(name));
        checks.fiveMappedValues = ["30", "25", "23", "19", "WDWWW", "LDDWL", "WDLWD", "LWLDW", "WWLWL"].every((value) => body.includes(value));
        await screenshot("docs/assets/product-data-phase5b1-standings-complete-desktop.png");
      }
    }
    await navigate(`${FRONTEND}/match/2932#match-intelligence`, "已映射 16 / Provider 16");
    let body = await text();
    checks.detailCoverage = body.includes("CURRENT") && body.includes("Hammarby FF") && body.includes("IFK Goteborg");
    await screenshot("docs/assets/product-data-phase5b1-detail-ranking-desktop.png");

    await viewport(390, 844);
    await navigate(`${FRONTEND}/league/113/standings?season=2026`, "身份映射完整");
    body = await text();
    checks.mobile = body.includes("已映射 16 / Provider 16") && body.includes("Hammarby FF") && await evaluate("document.querySelectorAll('tbody tr').length === 16");
    await screenshot("docs/assets/product-data-phase5b1-standings-complete-mobile.png");

    const externalRequests = requests.filter((url) => /api-football\.com/i.test(url) || /v3\/(standings|injuries|teams|fixtures)/i.test(url));
    const localGets = responses.filter((item) => item.status === 200 && /^http:\/\/localhost:3001\/(league\/(113|283|94)\/standings|matches\/2932(?:\?|$))/.test(item.url));
    const fatalErrors = errors.filter((message) => !/404 \(Not Found\)|favicon/i.test(message));
    checks.externalRequests = externalRequests.length;
    checks.localGetStatuses = localGets;
    checks.fatalErrors = fatalErrors;
    const pass = checks.leagues.every((item) => item.expectedRows === item.renderedRows && item.coverage && item.current) && checks.fiveMappedTeams && checks.fiveMappedValues && checks.detailCoverage && checks.mobile && externalRequests.length === 0 && localGets.length >= 5 && fatalErrors.length === 0;
    console.log(JSON.stringify({ viewport: ["1440x1000", "390x844"], checks, pass }, null, 2));
    if (!pass) process.exitCode = 1;
    await send("Page.close");
    socket.close();
  } finally { browser.kill(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
