import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../renderer/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };

function licenseWorld(answer, data = {}) {
  const state = { exp: '', ok: 0, locked: false, entered: 0, ...data };
  const code = `let licLocked=false; let trialInfo={isTrial:false}; const BRAND={name:'Test'};` +
    `const store={get:(k,d)=>k==='ott_lic_exp'?state.exp:k==='ott_lic_ok'?state.ok:d,set:(k,v)=>{if(k==='ott_lic_exp')state.exp=v;if(k==='ott_lic_ok')state.ok=v;}};` +
    `const ott={licenseLoad:async()=> 'KEY',licenseValidate:async()=>answer,setLicenseLock:v=>state.locked=v};` +
    `const safe=async f=>f(); const lockApp=r=>{state.locked=true;state.reason=r;licLocked=true;}; const enterApp=()=>{state.entered++;licLocked=false;};` +
    cut('async function recheckLicense(force = false)', '// The Licensed pill');
  const ctx = vm.createContext({ state, answer, Date }); vm.runInContext('let lastLicenseServerCheck=0;' + code + '\nthis.check=recheckLicense;', ctx);
  return { state, check: () => ctx.check() };
}

test('expired server answer locks the app', async () => {
  const w = licenseWorld({ valid: false, trusted: true, reason: 'expired' });
  await w.check(); assert.equal(w.state.locked, true); assert.equal(w.state.reason, 'expired');
});

test('offline after known expiry locks, even inside the grace period', async () => {
  const w = licenseWorld({ netFail: true }, { exp: new Date(Date.now() - 1000).toISOString(), ok: Date.now() });
  await w.check(); assert.equal(w.state.reason, 'expired');
});

test('offline at six days stays open and at eight days locks', async () => {
  const six = licenseWorld({ netFail: true }, { ok: Date.now() - 6 * 86400000 });
  await six.check(); assert.equal(six.state.locked, false);
  const eight = licenseWorld({ netFail: true }, { ok: Date.now() - 8 * 86400000 });
  await eight.check(); assert.equal(eight.state.reason, 'offline');
});

test('lifetime licence stays open during a short outage', async () => {
  const w = licenseWorld({ netFail: true }, { exp: '', ok: Date.now() - 6 * 86400000 });
  await w.check(); assert.equal(w.state.locked, false);
});

test('a trusted renewal from the server replaces a passed local expiry', async () => {
  const w = licenseWorld({ valid: true, trusted: true, expiresAt: new Date(Date.now() + 86400000).toISOString() },
    { exp: new Date(Date.now() - 86400000).toISOString(), ok: Date.now() - 8 * 86400000 });
  await w.check(); assert.equal(w.state.locked, false); assert.equal(w.state.entered, 0);
  assert.ok(new Date(w.state.exp).getTime() > Date.now());
});

test('all renderer send helpers are inert while locked', async () => {
  const calls = [];
  const code = `let licLocked=true; const optoutJid=()=>false; const OPTOUT_RES={ok:true}; const digits=x=>String(x); const spin=x=>x; const withSignature=x=>x;` +
    `const waExec=async()=>{calls.push('wa');return{ok:true}};const waExecOn=async()=>{calls.push('waOn');return{ok:true}};` +
    cut('async function sendText(number, text)', 'async function isConnected()') +
    cut('async function sendMedia(number, dataUrl, caption, filename)', '// ================= broadcast job engine =================') +
    cut('async function sendTextOn(accId, number, text, force)', 'async function isConnectedOn(') +
    cut('async function sendToJidOn(accId, jid, text)', 'async function waExecOnTimed(') +
    cut('async function sendToJid(jid, text)', 'function checkList(');
  const ctx = vm.createContext({ calls }); vm.runInContext(code + '\nthis.senders=[sendText,sendMedia,sendTextOn,sendToJidOn,sendMediaToJidOn,sendToJid,sendMediaToJid];', ctx);
  const results = await Promise.all(ctx.senders.map(f => f('a', '919999999999', 'hi', 'data', 'x.pdf')));
  assert.equal(calls.length, 0); assert.equal(results.length, 7);
});

test('scheduler tick consumes no jobs while locked and start stays single-instance', () => {
  const ticks = []; let reads = 0; let schedulerStarted = false; let licLocked = true;
  const code = cut('function startScheduler()', '// ---- Auto Offer Post ----');
  const ctx = vm.createContext({ ticks, get schedulerStarted() { return schedulerStarted; }, set schedulerStarted(v) { schedulerStarted = v; },
    licLocked, setInterval: f => { ticks.push(f); return ticks.length; }, Date, store: { get: () => { reads++; return []; } },
    setJobStatus() {}, runSchedule() {}, fireReminder() {}, autopostTick() {}, gbTick() {}, leadFollowupTick() {}, dealTick() {}, memberAddTick() {} });
  vm.runInContext('let schedulerStarted=false; let licLocked=true;' + code + 'this.start=startScheduler;', ctx);
  ctx.start(); ctx.start(); assert.equal(ticks.length, 1); ticks[0](); assert.equal(reads, 0);
});

test('broadcast pauses after its in-flight recipient and resumes without repeating it', async () => {
  let now = 1000, licLocked = false; const sent = []; const persisted = [];
  class FakeDate extends Date { static now() { return now; } }
  const code = cut('async function bcLoop(job)', '// ---- saved audiences ----');
  const job = { accId: 'a', status: 'running', items: [{ jid: 'one' }, { jid: 'two' }], res: {}, order: [], message: 'hi', dmin: 1, dmax: 1 };
  const ctx = vm.createContext({ Date: FakeDate, Math, job, licLocked, sent, persisted,
    isConnectedOn: async () => true, optoutHas: () => false, jidNumber: x => x, personalize: x => x, withSignature: x => x,
    sendToJidOn: async (_a, jid) => { if (ctx.licLocked) return { ok: false, locked: true }; sent.push(jid); return { ok: true }; }, sendMediaToJidOn: async () => ({ ok: true }),
    sleep: async ms => { now += ms; if (sent.length === 1) ctx.licLocked = true; },
    bcSave: j => persisted.push(JSON.parse(JSON.stringify(j.res))), bcNotify() {}, sentLogAdd() {}, bcSplit: j => ({ sent: Object.values(j.res).filter(x => x === 'ok'), failed: [] }),
    store: { set() {} }, toast() {}, audTouch() {} });
  vm.runInContext(code + 'this.run=bcLoop;', ctx);
  await ctx.run(job); assert.deepEqual(sent, ['one']); assert.deepEqual(job.res, { one: 'ok' });
  ctx.licLocked = false; await ctx.run(job); assert.deepEqual(sent, ['one', 'two']); assert.deepEqual(job.res, { one: 'ok', two: 'ok' });
});

test('re-entering after renewal does not install another interval', async () => {
  let intervals = 0; const classes = { add() {}, remove() {} };
  const code = cut('async function enterApp()', 'async function addAccount()');
  const ctx = vm.createContext({ licLocked: true, appEntered: true, accounts: [], document: { querySelectorAll: () => [] },
    $: () => ({ classList: classes }), ott: { setLicenseLock() {} }, bcGet: () => null, bcLoop() {}, setInterval: () => intervals++ });
  vm.runInContext('let licLocked=true; let appEntered=true; const accounts=[];' + code + 'this.enter=enterApp;', ctx);
  await ctx.enter(); await ctx.enter(); assert.equal(intervals, 0);
});

test('lead and deal ticks are synchronous, single-send, and inert while locked', async () => {
  const lead = cut('function leadFollowupTick()', 'const LEAD_TYPES =');
  const deals = cut('async function sendDealMsg(d, kind)', '// ---- Add / edit a deal ----');
  const storeData = { ott_leads: [{ id: 'l', number: '911', seqActive: true, seqId: 's', seqStep: 0, seqNextTs: 1 }],
    ott_lead_seqs: [{ id: 's', steps: [{ text: 'hello' }] }], ott_deals: [{ id: 'd', number: '912', status: 'active', fbAt: 1, fbSent: false }], ott_deal_cfg: { autoFeedback: true } };
  const sent = [], logs = [];
  let locked = false;
  const ctx = vm.createContext({ Date, Math, licLocked: false, store: { get: (k, d) => storeData[k] ?? d, set: (k, v) => { storeData[k] = v; } },
    optoutHas: () => false, digits: x => String(x), activeId: 'a', document: { querySelector: () => ({}) },
    dealCfg: () => ({ autoFeedback: true }), dealFill: () => 'hello', dealLog: (...x) => logs.push(x),
    sendFollowup: (L) => { if (ctx.licLocked) return Promise.resolve({ locked: true }); sent.push('lead:' + L.id); return Promise.resolve({ ok: true }); },
    sendToJidOn: async (_a, jid) => { if (ctx.licLocked) return { locked: true }; sent.push('deal:' + jid); return { ok: true }; },
    stepDelayMs: () => 1000, openFeatureId: null, refreshPanel() {} });
  vm.runInContext(lead + deals + 'this.lead=leadFollowupTick;this.deal=dealTick;', ctx);
  ctx.lead(); ctx.lead(); ctx.deal(); ctx.deal();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(sent, ['deal:911@c.us', 'deal:912@c.us']);
  ctx.licLocked = true;
  const before = JSON.stringify(storeData); ctx.lead(); ctx.deal();
  assert.equal(JSON.stringify(storeData), before);
  assert.equal(logs.length, 1);
  assert.equal(logs[0][2], true);
});

test('memberAddTick consumes nothing while locked', async () => {
  const code = cut('async function addOneMember(', 'RENDER.memberadd =');
  const jobs = [{ id: 'm', status: 'running', remaining: ['911'], todayAdded: 0, dailyLimit: 20, time: '00:00', gapSec: 3 }];
  const ctx = vm.createContext({ Date, licLocked: true, _memberAddBusy: false, memberJobs: () => jobs, saveMemberJobs() {}, localDay: () => 'x', hmNow: () => '23:00',
    isConnectedOn: async () => false, addOneMember: async () => ({ ok: false, locked: true }), activeId: 'a', openFeatureId: null });
  vm.runInContext(code + 'this.tick=memberAddTick;', ctx); await ctx.tick();
  assert.deepEqual(jobs[0].remaining, ['911']); assert.equal(jobs[0].todayAdded, 0);
});

test('a locked reminder returns to pending', async () => {
  const code = cut('async function fireReminder(r)', '// ---- Alarm: looping chime');
  const statuses = [];
  const ctx = vm.createContext({ licLocked: true, setJobStatus: (...a) => statuses.push(a), isConnectedOn: async () => false });
  vm.runInContext(code + 'this.fire=fireReminder;', ctx);
  const result = await ctx.fire({ id: 'r' });
  assert.equal(result.locked, true); assert.deepEqual(statuses, [['ott_reminders', 'r', 'pending']]);
});

test('schedule locks at connection and gap without failing, then resumes remaining recipients', async () => {
  const code = cut('const _schedRunning = new Set();', 'async function fireReminder(');
  async function world(lockAt) {
    const phase = lockAt;
    let locked = false; const data = { id: 'j', status: 'sending', accId: 'a', numbers: ['1', '2', '3'], idx: 0, message: 'hi', delayMin: 1, delayMax: 1, dailyLimit: 0, hourlyLimit: 0 };
    const sent = [];
    const ctx = vm.createContext({ Date, Math, licLocked: false, _schedRunning: new Set(), _schedSending: new Set(),
      store: { get: () => [data], set() {} }, schedPatch: (_id, p) => Object.assign(data, p), schedRedraw() {}, schedDayKey: () => 'today', schedHourKey: () => 'hour',
      isConnectedOn: async () => { if (lockAt === 'connection') { ctx.licLocked = true; lockAt = ''; return false; } return true; },
      sendTextOn: async (_a, n) => { sent.push(n); return { ok: true }; },
      sleep: async () => { if (lockAt === 'gap') ctx.licLocked = true; }, optoutHas: () => false, toast() {}, BRAND: { name: 'X' }, Notification: function() {} });
    vm.runInContext(code + 'this.run=runSchedule;', ctx);
    await ctx.run(data);
    if (phase === 'connection') { assert.equal(data.status, 'sending'); assert.equal(data.idx, 0); assert.deepEqual(sent, []); ctx.licLocked = false; }
    else { assert.equal(data.idx, 1); assert.equal(data.status, 'sending'); ctx.licLocked = false; }
    lockAt = '';
    await ctx.run(data); return { data, sent };
  }
  const c = await world('connection'); assert.deepEqual(c.sent, ['1', '2', '3']); assert.notEqual(c.data.status, 'failed');
  const g = await world('gap'); assert.deepEqual(g.sent, ['1', '2', '3']); assert.notEqual(g.data.status, 'failed');
});

test('bcLoop stays running when locked by its connection check', async () => {
  const code = cut('async function bcLoop(job)', '// ---- saved audiences ----');
  const job = { accId: 'a', status: 'running', items: [{ jid: 'one' }], res: {}, order: [] };
  const ctx = vm.createContext({ licLocked: false, Date, Math, isConnectedOn: async () => { ctx.licLocked = true; return false; },
    bcSave() {}, bcNotify() {}, bcSplit: () => ({ sent: [], failed: [] }), store: { set() {} } });
  vm.runInContext(code + 'this.run=bcLoop;', ctx); await ctx.run(job);
  assert.equal(job.status, 'running'); assert.equal(job.note, undefined); assert.deepEqual(job.res, {});
});

test('gbPost and postOffer resume only the groups not sent in a locked round', async () => {
  const sigCode = cut('function lockSig(parts)', 'let _gbBusy = false;');
  const helperCode = cut('function sendAttachmentKind(', 'async function sendErrorReport(');
  const gbCode = sigCode + helperCode + cut('async function gbPost(offerId, manual)', 'RENDER.gbroadcast =');
  const postCode = sigCode + helperCode + cut('async function postOffer(manual)', 'async function sendToJidOn(');
  async function runGb() {
    let db = { accId: 'a', groups: {}, offers: [{ id: 'o', text: 'x', labelIds: [], mode: 'once', nextRun: 1 }], logs: [] };
    let locked = false; const sent = [];
    const ctx = vm.createContext({ licLocked: false, Date, Math, _gbBusy: false, gbProgress: null, activeId: 'a', document: { querySelector: () => ({}) },
      gbLoad: () => db, gbSave: x => { db = x; }, gbTargets: () => ['g1', 'g2', 'g3'], gbNextRun: () => 0, gbShouldStop: () => false, gbFailureStreak: () => 0, gbTopReason: () => '',
      isConnectedOn: async () => true, sendToJidOn: async (_a, j) => { sent.push(j); return { ok: true }; }, sendMediaToJidOn: async () => ({ ok: true }),
      sleep: async () => { if (!locked) { locked = true; ctx.licLocked = true; } }, toast() {}, refreshPanel() {}, deriveTitle: x => x, jidNumber: x => x });
    vm.runInContext('let _gbBusy=false;let gbProgress=null;' + gbCode + 'this.run=gbPost;', ctx);
    await ctx.run('o', false); assert.deepEqual(sent, ['g1']); assert.deepEqual(db.offers[0].lockResume.jids, ['g2', 'g3']);
    ctx.licLocked = false; await ctx.run('o', false); assert.deepEqual(sent, ['g1', 'g2', 'g3']); assert.equal(db.offers[0].lockResume, undefined);
  }
  async function runPost() {
    let db = { accId: 'a', targets: ['g1', 'g2', 'g3'], offers: [{ id: 'o', text: 'x' }], nextIndex: 0, logs: [] };
    const sent = []; const ctx = vm.createContext({ licLocked: false, Date, Math, _autopostBusy: false, activeId: 'a', openFeatureId: null, document: { querySelector: () => ({}) },
      store: { get: () => db, set: (_k, x) => { db = x; } }, gbLoad: () => ({ accId: 'a', groups: {} }), gbShouldStop: () => false, gbFailureStreak: () => 0, gbTopReason: () => '', jidNumber: x => x,
      sendToJidOn: async (_a, j) => { sent.push(j); return { ok: true }; }, sendMediaToJidOn: async () => ({ ok: true }), sleep: async () => { if (sent.length === 1) ctx.licLocked = true; }, toast() {}, refreshPanel() {} });
    vm.runInContext('let _autopostBusy=false;' + postCode + 'this.run=postOffer;', ctx);
    await ctx.run(false); assert.deepEqual(sent, ['g1']); assert.deepEqual(db.offers[0].lockResume.jids, ['g2', 'g3']);
    ctx.licLocked = false; await ctx.run(false); assert.deepEqual(sent, ['g1', 'g2', 'g3']); assert.equal(db.offers[0].lockResume, undefined);
  }
  await runGb(); await runPost();

  // Real auto-post offers have no id; the second one must keep its own progress.
  // `lockAt` lists the send counts at which the licence expires; before = expire before any send.
  function postWorld(lockAt) {
    const w = { sent: [], db: { accId: 'a', targets: ['g1', 'g2', 'g3'], offers: [{ text: 'x' }, { text: 'y' }], nextIndex: 1, logs: [] } };
    const send = async (_a, j) => { if (w.expireNow) { w.expireNow = false; ctx.licLocked = true; return { ok: false, locked: true }; } w.sent.push(j); if (w.sent.length === w.lockInSend) ctx.licLocked = true; return { ok: true }; };
    const ctx = w.ctx = vm.createContext({ licLocked: false, Date, Math, activeId: 'a', openFeatureId: null, document: { querySelector: () => ({}) },
      store: { get: () => w.db, set: (_k, x) => { w.db = x; } }, gbLoad: () => ({ accId: 'a', groups: {} }), gbShouldStop: () => false, gbFailureStreak: () => 0, gbTopReason: () => '', jidNumber: x => x,
      sendToJidOn: send, sendMediaToJidOn: send, sleep: async () => { if (lockAt.includes(w.sent.length)) ctx.licLocked = true; }, toast() {}, refreshPanel() {},
      gbSave: x => { w.gb = x; }, gbTargets: () => ['g1', 'g2', 'g3'], gbNextRun: () => 99, deriveTitle: x => x, isConnectedOn: async () => true });
    vm.runInContext('let _autopostBusy=false;' + postCode + 'this.run=postOffer;', ctx);
    return w;
  }
  const w = postWorld([1]);
  await w.ctx.run(false); assert.deepEqual(w.db.offers[1].lockResume.jids, ['g2', 'g3']); assert.equal(w.db.offers[0].lockResume, undefined);
  // Renewed, then expired again before anything went out: progress must survive.
  w.ctx.licLocked = false; w.expireNow = true; await w.ctx.run(false);
  assert.deepEqual(w.db.offers[1].lockResume.jids, ['g2', 'g3']);
  w.ctx.licLocked = false; await w.ctx.run(false); assert.deepEqual(w.sent, ['g1', 'g2', 'g3']); assert.equal(w.db.nextIndex, 0);
  // Expired right after the last group: the round is finished, not repeated.
  const e = postWorld([3]); await e.ctx.run(false);
  assert.equal(e.db.nextIndex, 0); assert.equal(e.db.offers[1].lockResume, undefined); assert.equal(e.db.logs[0].ok, 3);

  const g = postWorld([]); g.lockInSend = 3;
  g.gb = { accId: 'a', groups: {}, offers: [{ id: 'o', text: 'x', labelIds: [], mode: 'daily', on: true, nextRun: 1 }], logs: [] };
  g.ctx.gbLoad = () => g.gb;
  vm.runInContext('let _gbBusy=false;let gbProgress=null;' + gbCode + 'this.runGb=gbPost;', g.ctx);
  await g.ctx.runGb('o', false);
  assert.equal(g.gb.offers[0].nextRun, 99, 'finished group round moves on even when locked at the end'); assert.equal(g.gb.logs[0].ok, 3);
});

test('license checks throttle server calls, tolerate a missing key, and ignore changed keys in flight', async () => {
  let now = 1000000, calls = 0, key = null; const state = { exp: '', ok: now - 1000, locked: false, entered: 0 };
  class FakeDate extends Date { static now() { return now; } }
  const code = `let licLocked=false;let trialInfo={};const store={get:(k,d)=>k==='ott_lic_exp'?state.exp:k==='ott_lic_ok'?state.ok:d,set(){}};` +
    `const ott={licenseLoad:async()=>key,licenseValidate:async(k)=>{calls++;return {valid:false,trusted:true,reason:'invalid'}},setLicenseLock(){}};` +
    `const safe=async f=>f();const lockApp=r=>{state.locked=true;state.reason=r;licLocked=true};const enterApp=()=>{};` + cut('async function recheckLicense(force = false)', '// The Licensed pill');
  const ctx = vm.createContext({ Date: FakeDate, state, key, calls, setTimeout, clearTimeout });
  vm.runInContext('let lastLicenseServerCheck=0;' + code + 'this.check=recheckLicense;', ctx);
  await ctx.check(); assert.equal(state.locked, false, 'missing key uses local checks'); assert.equal(ctx.calls, 0);
  ctx.key = 'OLD';
  const pending = ctx.check(); await Promise.resolve(); ctx.key = 'NEW'; await pending;
  assert.equal(state.locked, false, 'old in-flight answer is ignored');
  ctx.key = 'NEW';
  for (let i = 0; i < 4; i++) { now += 60000; await ctx.check(); }
  assert.equal(ctx.calls, 1, 'at most one server call per five minutes');
  state.exp = new Date(now - 1000).toISOString(); now += 60000; await ctx.check(); assert.equal(ctx.calls, 2, 'known expiry triggers a check after one minute');
});

test('main navigation locks only for main-frame cross-document navigation', () => {
  const source = fs.readFileSync(new URL('../electron/main.js', import.meta.url), 'utf8');
  const match = source.match(/win\.webContents\.on\('did-start-navigation',[\s\S]*?\n  \}\);/);
  assert.ok(match, 'navigation lock listener');
  const callback = match[0].slice(match[0].indexOf('=> {') + 4, match[0].lastIndexOf('\n  }'));
  const results = [];
  const fn = vm.runInNewContext('(event, _url, _inPlace, isMainFrame) => {' + callback + '}', { cloudapi: { setLocked: (v) => results.push(v) } });
  fn({ isMainFrame: false, isSameDocument: false }, '', false, true); fn({ isMainFrame: true, isSameDocument: true }, '', false, true);
  fn({ isMainFrame: true, isSameDocument: false }, '', false, false);
  fn({}, '', true, true);
  fn({}, '', false, false);
  assert.deepEqual(results, [true]);
  assert.match(match[0], /cloudapi\.setLocked\(true\)/);
});
