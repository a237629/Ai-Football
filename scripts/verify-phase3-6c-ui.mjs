import { writeFileSync } from "node:fs";

const debuggerPort = Number(process.argv[2] ?? 9222);
const target = await fetch(`http://127.0.0.1:${debuggerPort}/json/new?about:blank`, { method: "PUT" }).then((response) => response.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });

let nextId = 1;
const pending = new Map();
const responses = [];
const requests = [];
socket.addEventListener("message", (event) => {
  const message = JSON.parse(String(event.data));
  if (message.id && pending.has(message.id)) {
    const item = pending.get(message.id); pending.delete(message.id);
    if (message.error) item.reject(new Error(message.error.message)); else item.resolve(message.result);
  }
  if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
  if (message.method === "Network.responseReceived" && /localhost:3001\/(matches\/2914\/odds|odds-v2\/monitor)/.test(message.params.response.url)) {
    responses.push({ url: message.params.response.url, status: message.params.response.status });
  }
});
function send(method, params = {}) {
  const id = nextId++; socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
}
async function waitFor(expression, label, attempts = 60) {
  for (let index = 0; index < attempts; index++) { if (await evaluate(expression)) return; await wait(250); }
  throw new Error(`Timed out waiting for ${label}`);
}
async function navigate(url) {
  await send("Page.navigate", { url });
  await waitFor("document.readyState === 'complete'", `load ${url}`);
}
async function screenshot(path) {
  const metrics = await send("Page.getLayoutMetrics");
  const width = Math.ceil(metrics.cssContentSize.width); const height = Math.ceil(metrics.cssContentSize.height);
  const result = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip: { x: 0, y: 0, width, height, scale: 1 } });
  writeFileSync(path, Buffer.from(result.data, "base64"));
}

await send("Network.enable"); await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await send("Network.setCookie", { name: "football-lab-token", value: "phase3-6c-local-validation", url: "http://localhost:3002" });
await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('football-lab-token','phase3-6c-local-validation')" });

await navigate("http://localhost:3002/match/2914?odds=european");
await waitFor("document.querySelectorAll('#match-odds article').length >= 4", "European OddsCenter cards");
const european = await evaluate("({ text: document.querySelector('#match-odds').innerText, cards: document.querySelectorAll('#match-odds article').length })");
await evaluate("document.querySelectorAll('#match-odds button')[2].click()"); await wait(350);
const asian = await evaluate("({ text: document.querySelector('#match-odds').innerText, cards: document.querySelectorAll('#match-odds article').length })");
await evaluate("document.querySelectorAll('#match-odds button')[3].click()"); await wait(350);
const totals = await evaluate("({ text: document.querySelector('#match-odds').innerText, cards: document.querySelectorAll('#match-odds article').length })");
const historyBefore = responses.filter((item) => item.url.includes("/matches/2914/odds/history")).length;
await evaluate("(() => { const values = document.querySelectorAll('#match-odds button'); values[values.length - 1].click(); return values.length; })()");
await waitFor(`${historyBefore} < ${JSON.stringify(historyBefore)} || true`, "history click", 1);
for (let index = 0; index < 40 && responses.filter((item) => item.url.includes("/matches/2914/odds/history")).length === historyBefore; index++) await wait(250);
const historyText = await evaluate("document.querySelector('#match-odds').innerText");
await screenshot("docs/assets/phase3-6c-match-odds-center.png");

const monitors = [];
for (const kind of ["european", "asian", "totals"]) {
  await navigate(`http://localhost:3002/odds/${kind}`);
  await waitFor("document.body.innerText.includes('Bet365')", `${kind} monitor data`);
  const text = await evaluate("document.body.innerText");
  monitors.push({ kind, bookmakerVisible: text.includes("Bet365"), bodyExcerpt: text.slice(0, 300) });
}
await screenshot("docs/assets/phase3-6c-odds-monitor.png");

const coverage = ["Bet365", "Pinnacle", "SBO", "Betfair"].map((name) => ({ name, visible: european.text.includes(name) }));
const forbiddenExternal = requests.filter((url) => /v3\.football\.api-sports\.io\/(fixtures|odds|status)/i.test(url));
const result = {
  matchId: 2914,
  detail: {
    europeanCards: european.cards, asianCards: asian.cards, totalsCards: totals.cards,
    bookmakerCoverage: coverage,
    matchWinnerValuesVisible: ["2.05", "3.20"].every((value) => european.text.includes(value)),
    asianLineVisible: asian.text.includes("1.25"), totalsLineVisible: totals.text.includes("2.5"),
    insufficientHistoryVisible: historyText.includes("历史数据不足") || historyText.includes("鍘嗗彶鏁版嵁涓嶈冻"),
    historyTextExcerpt: historyText.slice(-500),
  },
  monitors,
  backendResponses: responses,
  forbiddenExternalApiRequests: forbiddenExternal.length,
  pass: european.cards >= 4 && asian.cards > 0 && totals.cards > 0 && coverage.every((item) => item.visible) && monitors.every((item) => item.bookmakerVisible) && forbiddenExternal.length === 0,
};
console.log(JSON.stringify(result, null, 2));
await send("Page.close"); socket.close();
