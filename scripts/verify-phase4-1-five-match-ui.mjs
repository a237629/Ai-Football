const debuggerPort = Number(process.argv[2] ?? 9222);
const target = await fetch(`http://127.0.0.1:${debuggerPort}/json/new?about:blank`, { method: "PUT" }).then((response) => response.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
let nextId = 1; const pending = new Map(); const requests = [];
socket.addEventListener("message", (event) => {
  const message = JSON.parse(String(event.data));
  if (message.id && pending.has(message.id)) { const item = pending.get(message.id); pending.delete(message.id); message.error ? item.reject(new Error(message.error.message)) : item.resolve(message.result); }
  if (message.method === "Network.requestWillBeSent") requests.push(message.params.request.url);
});
function send(method, params = {}) { const id = nextId++; socket.send(JSON.stringify({ id, method, params })); return new Promise((resolve, reject) => pending.set(id, { resolve, reject })); }
async function evaluate(expression) { const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); return result.result.value; }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function waitFor(expression, label) { for (let index = 0; index < 80; index++) { if (await evaluate(expression)) return; await wait(250); } throw new Error(`Timeout: ${label}`); }
async function navigate(url) { await send("Page.navigate", { url }); await waitFor("document.readyState === 'complete'", url); }

await send("Network.enable"); await send("Page.enable"); await send("Runtime.enable");
await send("Network.setCookie", { name: "football-lab-token", value: "phase4-1-ui-audit", url: "http://localhost:3002" });
await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('football-lab-token','phase4-1-ui-audit')" });
const matches = [];
for (const matchId of [2940, 2943, 2944, 2956, 2957]) {
  await navigate(`http://localhost:3002/match/${matchId}?odds=european`);
  await waitFor("document.querySelectorAll('#match-odds article').length >= 4", `match ${matchId} odds`);
  const value = await evaluate("({ text: document.querySelector('#match-odds').innerText, cards: document.querySelectorAll('#match-odds article').length })");
  matches.push({ matchId, cards: value.cards, bookmakerCoverage: ["Bet365", "Pinnacle", "SBO", "Betfair"].filter((name) => value.text.includes(name)), pass: value.cards >= 4 && ["Bet365", "Pinnacle", "SBO", "Betfair"].every((name) => value.text.includes(name)) });
}
const monitors = [];
for (const kind of ["european", "asian", "totals"]) {
  await navigate(`http://localhost:3002/odds/${kind}`);
  await waitFor("document.body.innerText.includes('Bet365')", `${kind} monitor`);
  monitors.push({ kind, pass: await evaluate("document.body.innerText.includes('Bet365')") });
}
const forbidden = requests.filter((url) => /v3\.football\.api-sports\.io\/(fixtures|odds|status)/i.test(url));
console.log(JSON.stringify({ matches, monitors, forbiddenExternalApiRequests: forbidden.length, pass: matches.every((item) => item.pass) && monitors.every((item) => item.pass) && forbidden.length === 0 }, null, 2));
await send("Page.close"); socket.close();
