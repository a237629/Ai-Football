const { mkdtempSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { spawn } = require("node:child_process");
require("dotenv").config({ path: "backend/.env" });
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");

const FRONTEND = "http://localhost:3000";
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const DEBUG_PORT = 9347;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForJson(url) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    try { const response = await fetch(url); if (response.ok) return response.json(); } catch {}
    await wait(250);
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function main() {
  const prisma = new PrismaClient();
  const [user, withAvailability, withoutAvailability] = await Promise.all([
    prisma.user.findFirst({ where: { status: "ACTIVE" }, orderBy: { id: "asc" } }),
    prisma.match.findFirst({ where: { playerAvailability: { some: {} } }, orderBy: { id: "asc" }, select: { id: true, playerAvailability: { take: 1, select: { playerName: true } } } }),
    prisma.match.findFirst({ where: { playerAvailability: { none: {} } }, orderBy: { id: "desc" }, select: { id: true } }),
  ]);
  await prisma.$disconnect();
  if (!user || !withAvailability || !withoutAvailability) throw new Error("A/B availability fixtures are unavailable");

  const token = jwt.sign({ userId: user.id, sub: user.id, phone: user.phone, role: user.role }, process.env.JWT_SECRET, { expiresIn: "15m" });
  const browser = spawn(EDGE, ["--headless=new", `--remote-debugging-port=${DEBUG_PORT}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "phase7e-availability-"))}`, "--no-first-run", "--disable-background-networking", "about:blank"], { stdio: "ignore", windowsHide: true });
  try {
    await waitForJson(`http://127.0.0.1:${DEBUG_PORT}/json/version`);
    const target = await fetch(`http://127.0.0.1:${DEBUG_PORT}/json/new?about:blank`, { method: "PUT" }).then((response) => response.json());
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
    let nextId = 1;
    const pending = new Map();
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data));
      if (!message.id || !pending.has(message.id)) return;
      const task = pending.get(message.id); pending.delete(message.id);
      message.error ? task.reject(new Error(message.error.message)) : task.resolve(message.result);
    });
    const send = (method, params = {}) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
    const evaluate = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true })).result.value;
    const navigate = async (matchId) => {
      await send("Page.navigate", { url: `${FRONTEND}/match/${matchId}#match-intelligence` });
      for (let attempt = 0; attempt < 100; attempt += 1) {
        if (await evaluate("document.body?.innerText?.includes('球队情报')")) break;
        await wait(250);
      }
      await wait(500);
      return evaluate("document.body?.innerText ?? ''");
    };

    await Promise.all([send("Network.enable"), send("Page.enable"), send("Runtime.enable")]);
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem('football-lab-token',${JSON.stringify(token)})` });
    await send("Network.setCookie", { name: "football-lab-token", value: token, url: FRONTEND });
    const zeroText = await navigate(withoutAvailability.id);
    const positiveText = await navigate(withAvailability.id);
    const forbidden = ["暂无伤停", "0人伤停", "伤停未知", "双方阵容完整", "暂无人员缺席"];
    const checks = {
      zeroMatchId: withoutAvailability.id,
      positiveMatchId: withAvailability.id,
      zeroModuleHidden: !zeroText.includes("伤停与停赛"),
      zeroHasNoPlaceholder: forbidden.every((label) => !zeroText.includes(label)),
      positiveModuleVisible: positiveText.includes("伤停与停赛"),
      positivePlayerVisible: positiveText.includes(withAvailability.playerAvailability[0].playerName),
      internalStatusHidden: !zeroText.includes("AVAILABILITY_UNKNOWN") && !positiveText.includes("AVAILABILITY_UNKNOWN"),
    };
    const pass = Object.entries(checks).filter(([key]) => !key.endsWith("MatchId")).every(([, value]) => value === true);
    console.log(JSON.stringify({ checks, pass }, null, 2));
    if (!pass) process.exitCode = 1;
    await send("Page.close");
    socket.close();
  } finally { browser.kill(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
