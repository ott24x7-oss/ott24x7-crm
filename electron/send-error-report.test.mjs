import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../renderer/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };
const snippetCode = cut('function sendResultSnippet()', 'async function sendExecTracked(');
const resultCode = new Function('r', `return (async()=>{try{${new Function(snippetCode + '; return sendResultSnippet();')()}if(r&&Number(r.ack)<0)return{ok:false,err:'ACK_'+r.ack};return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`);

test('shared send result snippet reports ok, details, ACK, null, and thrown errors', async () => {
  assert.deepEqual(await resultCode({ sendMsgResult: { messageSendResult: 'OK' }, ack: 0 }), { ok: true });
  assert.deepEqual(await resultCode({ sendMsgResult: { messageSendResult: 'ERROR_UNKNOWN' } }), { ok: false, err: 'ERROR_UNKNOWN' });
  assert.deepEqual(await resultCode({ sendMsgResult: { messageSendResult: 'ERROR_UNKNOWN', failureErrorName: 'TypeError', failureReason: 'unknown_error' } }), { ok: false, err: 'ERROR_UNKNOWN (TypeError, unknown_error)' });
  assert.deepEqual(await resultCode({ sendMsgResult: { messageSendResult: 'OK' }, ack: -1 }), { ok: false, err: 'ACK_-1' });
  // No result has always counted as sent; reporting a failure here would send twice on a retry.
  assert.deepEqual(await resultCode(null), { ok: true });
  assert.deepEqual(await resultCode({ sendMsgResult: null, ack: 1 }), { ok: true });
  assert.deepEqual(await resultCode({ sendMsgResult: { get messageSendResult() { throw new Error('thrown') } } }), { ok: false, err: 'thrown' });
});

test('sendErrorScrub removes private material and keeps diagnostic text and WA version', () => {
  const code = cut('function sendErrorScrub(text)', 'function sendConsoleCapture(');
  const ctx = vm.createContext({}); vm.runInContext(code + '\nthis.scrub=sendErrorScrub;', ctx);
  const raw = 'TypeError at sendMessage (x) abc@c.us g@g.us u@lid p@s.whatsapp.net n@newsletter true_123 false_456 3EB0AABBCC 123456 123 456 789 +1 234 567 890 https://x.test/a?secret=yes me@example.com data:image/png;base64,AAAA ' + 'A'.repeat(100) + ' "' + 'q'.repeat(50) + '" 2.3000.1055156383';
  const out = ctx.scrub(raw);
  for (const s of ['@c.us', '@g.us', '@lid', '@s.whatsapp.net', '@newsletter', 'true_123', 'false_456', '3EB0AABBCC', '123456', '123 456 789', '+1 234 567 890', 'secret=yes', 'me@example.com', 'data:image', 'A'.repeat(80), 'q'.repeat(50)]) assert.equal(out.includes(s), false, s);
  for (const x of ['true_919876543210@g.us_3EB0AABBCC_out', 'chat_919876543210', '+91 (98765) 43210', '120363041234567890@g.us']) assert.doesNotMatch(ctx.scrub(x), /98765|43210|AABBCC|1203/, x);
  assert.equal(ctx.scrub("Uncaught TypeError: Cannot read properties of undefined (reading 'isPSA')"), "Uncaught TypeError: Cannot read properties of undefined (reading 'isPSA')");
  assert.match(out, /TypeError/); assert.match(out, /sendMessage/); assert.match(out, /2\.3000\.1055156383/);
});

test('console errors are collected only while a send is running or in its grace window', async () => {
  const code = `const sendConsoleErrors=Object.create(null);const sendInFlight=Object.create(null);` + cut('function sendErrorBufferActive(', 'function sendResultSnippet()') + cut('async function sendExecTracked(', 'function createWebview(');
  const ctx = vm.createContext({ Date }); vm.runInContext(code + '\nthis.capture=sendConsoleCapture;this.track=sendExecTracked;this.buff=sendConsoleErrors;', ctx);
  const event = { level: 3, message: 'TypeError from sendMessage', line: 7, sourceId: 'bundle.js' };
  ctx.capture('a', event); assert.equal(ctx.buff.a, undefined);
  let release; const pending = ctx.track('a', 'WPP.chat.sendTextMessage()', () => new Promise(r => { release = r; }));
  ctx.capture('a', event); assert.equal(ctx.buff.a.entries.length, 1); release(); await pending;
  assert.equal(ctx.buff.a.entries.length, 1);
  ctx.capture('a', event); assert.equal(ctx.buff.a.entries.length, 2);
  for (let i = 0; i < 31; i++) ctx.capture('a', event); assert.equal(ctx.buff.a.entries.length, 30);
  ctx.buff.a.until = 0; ctx.capture('a', event); assert.equal(ctx.buff.a.entries.length, 30);
});

test('error report excludes offer text, group name, number, and file name', async () => {
  const code = cut('async function sendErrorReport(', 'async function copySendErrorReport(');
  const ctx = vm.createContext({ APP_VERSION: '1.2.3', navigator: { platform: 'MacIntel' }, sendConsoleErrors: {},
    waExecOnTimed: async () => ({ wa: '2.3000.1', js: '1.0.0' }), isConnectedOn: async () => true,
    sendErrorScrub: x => String(x), Date });
  vm.runInContext(code + '\nthis.report=sendErrorReport;', ctx);
  const report = await ctx.report('a', 'Auto Offer Post', { ok: 1, fail: 1, kind: 'image', errs: { ERROR_UNKNOWN: 1 }, text: 'PLANTED OFFER TEXT', failed: ['PLANTED GROUP NAME — 919999999999'], filename: 'PLANTED FILE NAME' });
  for (const s of ['PLANTED OFFER TEXT', 'PLANTED GROUP NAME', '919999999999', 'PLANTED FILE NAME']) assert.equal(report.includes(s), false, s);
  assert.match(report, /File kind: image/); assert.match(report, /Reasons: ERROR_UNKNOWN: 1/);
});
