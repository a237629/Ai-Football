const debuggerPort = Number(process.argv[2] ?? 9222);
const target = await fetch(`http://127.0.0.1:${debuggerPort}/json/new?about:blank`, { method: "PUT" }).then((response) => response.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });

let nextId = 1;
const pending = new Map();
const responses = [];
const browserErrors = [];
socket.addEventListener("message", (event) => {
  const message = JSON.parse(String(event.data));
  if (message.id && pending.has(message.id)) {
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) reject(new Error(message.error.message)); else resolve(message.result);
  }
  if (message.method === "Network.responseReceived") {
    const { response } = message.params;
    if (/\/matches\/(today|jingcai|beidan)(\?|$)/.test(response.url)) responses.push({ url: response.url, status: response.status });
  }
  if (message.method === "Runtime.exceptionThrown") browserErrors.push(message.params.exceptionDetails?.text ?? "Runtime exception");
  if (message.method === "Log.entryAdded" && message.params.entry?.level === "error") browserErrors.push(message.params.entry.text);
});

function send(method, params = {}) {
  const id = nextId++;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function evaluate(expression) {
  const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  return result.result.value;
}
async function waitFor(predicate, label) {
  for (let index = 0; index < 60; index++) {
    if (await predicate()) return;
    await wait(250);
  }
  const diagnostic = await evaluate("({ href: location.href, text: document.body?.innerText?.slice(0, 1200) ?? '', articles: document.querySelectorAll('article').length })");
  throw new Error(`Timed out waiting for ${label}: ${JSON.stringify({ diagnostic, browserErrors })}`);
}
async function resultFor(label, endpoint) {
  await waitFor(() => responses.some((item) => item.url.includes(endpoint)), endpoint);
  await waitFor(async () => Number(await evaluate("document.querySelectorAll('article').length")) > 0, `${label} cards`);
  await wait(250);
  const response = [...responses].reverse().find((item) => item.url.includes(endpoint));
  const uiCount = Number(await evaluate("document.querySelectorAll('article').length"));
  return { tab: label, endpoint, httpStatus: response.status, uiFinalCount: uiCount };
}
async function clickTab(label, endpoint) {
  const before = responses.filter((item) => item.url.includes(endpoint)).length;
  await evaluate(`(() => { const button = [...document.querySelectorAll('button')].find((node) => node.textContent.trim().startsWith(${JSON.stringify(label)})); if (!button) throw new Error('tab not found'); button.click(); return true; })()`);
  await waitFor(() => responses.filter((item) => item.url.includes(endpoint)).length > before, `${label} request`);
  return resultFor(label, endpoint);
}

await send("Network.enable");
await send("Page.enable");
await send("Runtime.enable");
await send("Log.enable");
await send("Network.setCookie", { name: "football-lab-token", value: "network-verification", url: "http://localhost:3002" });
await send("Page.navigate", { url: "http://localhost:3002/matches/today" });
const report = [];
report.push(await resultFor("全部赛事", "/matches/today"));
report.push(await clickTab("竞彩", "/matches/jingcai"));
report.push(await clickTab("北单", "/matches/beidan"));
console.log(JSON.stringify({ browser: "Chrome DevTools Protocol", report }, null, 2));
await send("Page.close");
socket.close();
