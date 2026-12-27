// Auto Offer Post and the macOS window/update rules. Nothing here sends a real message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { EventEmitter } from 'node:events';
import mac from './mac.js';

const src = fs.readFileSync(new URL('../renderer/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };
const code = cut('function gbShouldStop', 'function gbLogResult') + cut('function lockSig(parts)', 'let _gbBusy = false;') + cut('function sendAttachmentKind(', 'async function sendErrorReport(') + cut('function hourInTz', 'async function sendToJidOn(');
const MIN = 60000;

function world(cfg) {
  const w = { now: Date.parse('2026-12-26T06:00:00Z'), sent: [], awake: [], during: null };
  let db = JSON.stringify({ on: true, accId: 'a', timezone: 'Asia/Kolkata', startHour: 9, endHour: 22, intervalMin: 60, targets: ['g1', 'g2'], offers: [{ text: 'A' }, { text: 'B' }], nextIndex: 0, lastPostTs: w.now, logs: [], ...cfg });
  class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(w.now); } static now() { return w.now; } }
  const ctx = vm.createContext({ Date: FakeDate, Intl, licLocked: false, activeId: 'a', openFeatureId: null, document: { querySelector: () => ({}) },
    store: { get: () => JSON.parse(db), set: (_k, v) => { db = JSON.stringify(v); } }, ott: { keepAwake: async (on) => { w.awake.push(on); } },
    gbLoad: () => ({ accId: 'a', groups: {} }), gbTopReason: () => '', jidNumber: (j) => j, toast() {}, refreshPanel() {}, isConnectedOn: async () => true,
    sleep: async () => { if (w.during) w.during(); }, sendToJidOn: async (_a, j, t) => { w.sent.push(j + t); return { ok: true }; } });
  vm.runInContext(code + '\nthis.tick = autopostTick;', ctx);
  w.tick = () => ctx.tick(); w.cfg = () => JSON.parse(db); w.edit = (p) => { db = JSON.stringify({ ...JSON.parse(db), ...p }); };
  return w;
}

test('posts once per interval and rotates offers', async () => {
  const w = world();
  w.now += 59 * MIN; await w.tick(); assert.deepEqual(w.sent, []);
  w.now += 2 * MIN; await w.tick(); await w.tick(); assert.deepEqual(w.sent, ['g1A', 'g2A']);
  w.now += 61 * MIN; await w.tick(); assert.deepEqual(w.sent.slice(2), ['g1B', 'g2B']);
});

test('switching off or editing during a post is kept', async () => {
  const w = world({ lastPostTs: 1 });
  w.during = () => w.edit({ on: false, offers: [{ text: 'C' }] });
  await w.tick();
  assert.equal(w.cfg().on, false);
  assert.deepEqual(w.cfg().offers, [{ text: 'C' }]);
  assert.equal(w.cfg().nextIndex, 0);
  assert.equal(w.cfg().lastPostTs, w.now);
  assert.equal(w.cfg().logs[0].ok, 2);
});

test('asks to stay awake only while auto-post can run', async () => {
  const w = world();
  await w.tick(); w.edit({ on: false }); await w.tick(); w.edit({ on: true, targets: [] }); await w.tick();
  assert.deepEqual(w.awake, [true, false, false]);
});

test('keep-awake starts one blocker and releases it', () => {
  const calls = []; const keep = mac.createKeepAwake({ start: (t) => { calls.push(t); return 0; }, stop: (i) => calls.push('stop' + i) });
  keep(true); keep(true); keep(false); keep(false);
  assert.deepEqual(calls, ['prevent-app-suspension', 'stop0']);
});

test('closing hides the window, quitting closes it', () => {
  let quitting = false, full = false, hidden = 0, stopped = 0;
  const win = Object.assign(new EventEmitter(), { hide: () => hidden++, isFullScreen: () => full, setFullScreen: (v) => { full = v; } });
  mac.hideOnClose(win, () => quitting);
  const close = () => win.emit('close', { preventDefault: () => stopped++ });
  close(); assert.deepEqual([hidden, stopped], [1, 1]);
  full = true; close(); assert.equal(hidden, 1); win.emit('leave-full-screen'); assert.equal(hidden, 2);
  quitting = true; close(); assert.deepEqual([hidden, stopped], [2, 2]);
});

test('a release without this computer\'s file is not offered', () => {
  const name = 'WA-CRM-0.45.12-mac-arm64.dmg';
  assert.equal(mac.hasAsset({ assets: [{ name: 'WA-CRM-mac-arm64.dmg' }, { name: 'WA-CRM-Setup-0.45.12.exe' }] }, name), false);
  assert.equal(mac.hasAsset({}, name), false);
  assert.equal(mac.hasAsset({ assets: [{ name, state: 'uploaded' }] }, name), true);
});
