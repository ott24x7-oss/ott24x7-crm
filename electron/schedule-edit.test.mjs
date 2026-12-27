// Editing a scheduled broadcast while it is sending must never message anyone twice or skip anyone.
// Runs the real Schedule code from renderer/app.js with a fake page and a fake WhatsApp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const src = fs.readFileSync(new URL('../renderer/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a >= 0 && b > a, from); return src.slice(a, b); };
const code = cut('const _schedRunning = new Set();', 'async function fireReminder(') + cut('RENDER.schedule = ', '// ================= STOP opt-out');
const tick = () => new Promise((r) => setImmediate(r));

function world(job) {
  const data = { ott_schedule: [{ id: 'j1', accId: 'a', accName: 'A', status: 'pending', message: 'Hi', delayMin: 1, delayMax: 1, dailyLimit: 0, hourlyLimit: 0, stopAfter: 0, night: false, optNote: '', idx: 0, ...job }] };
  const w = { sent: [], toasts: [], inputs: [], buttons: [], gate: null };
  const el = (tag, props = {}, ...kids) => {
    const n = { tag, style: {}, isConnected: true, ...props, kids, append(...k) { n.kids.push(...k); }, focus() {} };
    if (tag === 'button') w.buttons.push(n);
    if (tag === 'input' || tag === 'textarea') w.inputs.push(n);
    return n;
  };
  const ctx = vm.createContext({ console, RENDER: {}, el, licLocked: false, activeId: 'a', accounts: [{ id: 'a', name: 'A' }], pendingChatAction: null, BRAND: { name: 'X' }, FEATURES: [],
    store: { get: (k, d) => structuredClone(data[k] ?? d), set: (k, v) => { data[k] = structuredClone(v); } },
    digits: (s) => String(s).replace(/\D/g, ''), toast: (m) => w.toasts.push(m), refreshRailBadges() {}, optoutHas: () => false, isConnectedOn: async () => w.linked !== false,
    sleep: () => (w.pause ? new Promise((r) => { w.wake = r; }) : Promise.resolve()),
    sendTextOn: async (_a, n) => { if (w.gate) await w.gate; w.sent.push(n); return { ok: true }; },
    chk: (v) => ({ checked: v }), lbl: (_t, n) => n, chkRow: (n) => n, importBtn: () => ({}), emptyState: () => ({}), confirmModal: async () => true });
  vm.runInContext(code + '\nthis.runSchedule = runSchedule;', ctx);
  ctx.RENDER.schedule({ append() {}, scrollTop: 0 });
  w.job = () => data.ott_schedule[0];
  w.patch = (p) => Object.assign(data.ott_schedule[0], p);
  w.run = () => { w.patch({ status: 'sending' }); return ctx.runSchedule(w.job()); };
  w.click = (label) => { const b = w.buttons.filter((x) => x.kids[0] === label || x.textContent === label).pop(); assert.ok(b, label); return b.onclick(); };
  w.numbers = w.inputs.find((n) => n.tag === 'textarea');
  w.when = w.inputs.find((n) => n.type === 'datetime-local');
  return w;
}
const LIST = ['911', '912', '913', '914', '915', '916'];
const past = () => new Date(Date.now() - 60000).toISOString();

test('messages sent while the edit form is open are not sent again after saving', async () => {
  const w = world({ numbers: LIST, when: past(), hourlyLimit: 2 });
  w.click('Edit');
  await w.run();
  assert.deepEqual(w.sent, ['911', '912']);
  const next = w.job().when;
  w.click('Save changes');
  assert.deepEqual(w.job().numbers, ['913', '914', '915', '916']);
  assert.equal(w.job().prevSent, 2);
  assert.equal(w.job().when, next, 'an untouched time keeps the next run');
  assert.match(w.toasts.at(-1), /2 already sent/);
  w.patch({ hourlyLimit: 0 });
  await w.run();
  assert.deepEqual(w.sent, LIST);
});

test('saving waits while a message is going out, so nobody is skipped or repeated', async () => {
  const w = world({ numbers: LIST, when: past() });
  let open; w.gate = new Promise((r) => { open = r; });
  const run = w.run(); await tick();
  w.click('Pause'); w.click('Edit');
  w.click('Save changes');
  assert.match(w.toasts.at(-1), /going out right now/);
  assert.deepEqual(w.job().numbers, LIST);
  open(); await run; w.gate = null;
  w.click('Save changes');
  assert.equal(w.job().status, 'paused');
  w.click('Resume'); await w.run();
  assert.deepEqual(w.sent, LIST);
});

test('pausing and editing during the gap between two messages loses nobody', async () => {
  const w = world({ numbers: LIST, when: past() });
  w.pause = true;
  const run = w.run(); await tick(); await tick();
  assert.deepEqual(w.sent, ['911']);
  w.click('Pause'); w.click('Edit'); w.click('Save changes');
  w.pause = false; w.wake(); await run;
  w.click('Resume'); await w.run();
  assert.deepEqual(w.sent, LIST);
});

test('normal edits still work: new numbers, a new time, a number written differently', async () => {
  const w = world({ numbers: LIST, when: past(), hourlyLimit: 1 });
  w.click('Edit');
  w.numbers.value = '+91 1\n912\n999';
  w.when.value = '2099-01-02T10:30';
  await w.run();
  w.click('Save changes');
  assert.deepEqual(w.job().numbers, ['912', '999']);
  assert.equal(w.job().when, new Date('2099-01-02T10:30').toISOString());
  assert.equal(w.job().firstWhen, w.job().when);
});

test('nothing is saved when everyone left in the form already got the message', async () => {
  const w = world({ numbers: ['911', '912'], when: past(), hourlyLimit: 1 });
  w.click('Edit'); w.numbers.value = '911';
  await w.run();
  const before = w.job();
  w.click('Save changes');
  assert.match(w.toasts.at(-1), /already got the message/);
  assert.deepEqual(w.job(), before);
});

const mins = (iso) => (new Date(iso).getTime() - Date.now()) / 60000;

test('a long gap is saved in the job, so restarting the app does not send early', async () => {
  const w = world({ numbers: ['911', '912'], when: past(), delayMin: 1200, delayMax: 1500 });
  await w.run();
  assert.deepEqual(w.sent, ['911']);
  assert.equal(w.job().status, 'pending', 'not left as "sending", which a restart would pick up at once');
  assert.ok(mins(w.job().when) > 19.9 && mins(w.job().when) <= 25, w.job().when);
  assert.match(w.job().note, /next message at/);
  await w.run();
  assert.deepEqual(w.sent, ['911', '912']);
  assert.equal(w.job().status, 'sent');
});

test('pausing while a message goes out keeps the pause and the long gap', async () => {
  const w = world({ numbers: LIST, when: past(), delayMin: 1200, delayMax: 1500 });
  let open; w.gate = new Promise((r) => { open = r; });
  const run = w.run(); await tick();
  w.click('Pause'); open(); await run;
  assert.equal(w.job().status, 'paused');
  w.click('Resume');
  assert.equal(w.job().status, 'pending');
  assert.ok(mins(w.job().when) > 19.9);
  assert.deepEqual(w.sent, ['911']);
});

test('limits still apply with a long gap', async () => {
  const w = world({ numbers: LIST, when: past(), delayMin: 1200, delayMax: 1500, dailyLimit: 2 });
  await w.run(); await w.run(); await w.run();
  assert.deepEqual(w.sent, ['911', '912']);
  assert.match(w.job().note, /daily limit 2/);
});

test('a part-sent schedule waits for WhatsApp instead of failing; a new one still fails', async () => {
  const w = world({ numbers: LIST, idx: 2, when: past() });
  w.linked = false; await w.run(); await w.run();
  assert.equal(w.job().status, 'pending');
  assert.ok(mins(w.job().when) > 1.9 && mins(w.job().when) <= 2);
  assert.equal(w.toasts.length, 1, 'says it once, not every 2 minutes');
  w.linked = true; await w.run();
  assert.deepEqual(w.sent, LIST.slice(2));
  const n = world({ numbers: LIST, when: past() });
  n.linked = false; await n.run();
  assert.equal(n.job().status, 'failed');
});

test('gap buttons fill in the times, start at 20 minutes and never go below it', async () => {
  const w = world({ numbers: LIST, when: past(), delayMin: 30, delayMax: 60, hourlyLimit: 4 });
  const on = () => w.buttons.filter((b) => b.ariaPressed === 'true').map((b) => b.kids[0]);
  assert.deepEqual(on(), ['20 min']);
  w.click('Edit');
  assert.deepEqual(on(), [], 'an old gap is shown as it is');
  for (const [label, hourly] of [['30 min', 2], ['45 min', 2], ['1 hour', 1], ['20 min', 3]]) {
    w.click('Edit'); w.click(label); assert.deepEqual(on(), [label]);
    w.click('Save changes');
    assert.ok(w.job().delayMin >= 1200 && w.job().delayMax > w.job().delayMin);
    assert.equal(w.job().hourlyLimit, hourly);
  }
  assert.deepEqual([w.job().delayMin, w.job().delayMax], [1200, 1500]);
  assert.deepEqual(w.job().numbers, LIST);
});
