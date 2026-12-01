// Tiny CDP client for driving the real app launched with --remote-debugging-port=9471
//   node preview/cdp.mjs list
//   node preview/cdp.mjs eval <urlOrTypeMatch> "<js expression>"     (awaits promises, prints JSON)
//   node preview/cdp.mjs bounds <width> <height>                      (resize the main window)
//   node preview/cdp.mjs shot <urlMatch> <file.png>
import fs from 'node:fs';
const PORT = process.env.CDP_PORT || 9471;
const [cmd, a1, a2] = process.argv.slice(2);
const targets = async () => (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const pick = async (m) => {
  const t = (await targets()).filter((x) => x.type === m || x.url.includes(m) || x.title.includes(m));
  if (!t.length) throw new Error('no target matching ' + m);
  return t[0];
};
const session = (wsUrl) => new Promise((resolve, reject) => {
  const ws = new WebSocket(wsUrl); let id = 0; const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
  ws.onerror = reject;
  ws.onopen = () => resolve({ call: (method, params = {}) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); }), close: () => ws.close() });
});

if (cmd === 'list') {
  for (const t of await targets()) console.log(t.type.padEnd(8), t.title.slice(0, 40).padEnd(40), t.url.slice(0, 90));
} else if (cmd === 'eval') {
  const t = await pick(a1); const s = await session(t.webSocketDebuggerUrl);
  const r = await s.call('Runtime.evaluate', { expression: a2, awaitPromise: true, returnByValue: true, userGesture: true });
  console.log(JSON.stringify(r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description ?? r.result, null, 1));
  s.close();
} else if (cmd === 'bounds') {
  const t = await pick('page'); const s = await session((await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json()).webSocketDebuggerUrl);
  const w = await s.call('Browser.getWindowForTarget', { targetId: t.id });
  await s.call('Browser.setWindowBounds', { windowId: w.result.windowId, bounds: { windowState: 'normal' } });
  const r = await s.call('Browser.setWindowBounds', { windowId: w.result.windowId, bounds: { left: 40, top: 40, width: +a1, height: +a2 } });
  console.log(JSON.stringify(r.error || 'ok')); s.close();
} else if (cmd === 'shot') {
  const t = await pick(a1); const s = await session(t.webSocketDebuggerUrl);
  const r = await s.call('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(a2, Buffer.from(r.result.data, 'base64')); console.log('saved', a2); s.close();
} else console.log('usage: list | eval <match> <js> | bounds <w> <h> | shot <match> <file>');
