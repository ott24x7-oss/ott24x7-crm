// Safety rules of the Cloud API engine, tested from the outside with a fake Meta and a relay as strict as the real one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// The engine polls every few seconds and gives up after 20 s; run those clocks 100 times faster here.
const realSetTimeout = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms = 0, ...a) => realSetTimeout(fn, ms >= 1000 ? ms / 100 : ms, ...a);

const { createCloudApi } = createRequire(import.meta.url)('./cloudapi.js');
const TOKEN = 'EAAtokenSECRET123', APP_SECRET = 'appsecretSECRET4567890';
const storage = { isEncryptionAvailable: () => true,
  encryptString: (s) => Buffer.from(Buffer.from(s).map((b) => b ^ 0x5a)),
  decryptString: (b) => Buffer.from(Buffer.from(b).map((x) => x ^ 0x5a)).toString() };
const reply = (status, data) => new Response(data === undefined ? null : typeof data === 'string' ? data : JSON.stringify(data), { status });
const until = async (what, fn, ms = 4000) => {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) assert.fail('timed out waiting for: ' + what); await new Promise((r) => realSetTimeout(r, 5)); }
};
const num = (i) => '9190000' + String(i).padStart(5, '0');
const TEMPLATE = { id: '900', name: 'hello', language: 'en', category: 'MARKETING', status: 'APPROVED', parameter_format: 'POSITIONAL',
  components: [{ type: 'BODY', text: 'Hi {{1}}, sale today' }] };

function world(t, over = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-rules-'));
  const w = { dir, clock: Date.now(), sent: [], urls: [], events: [], acked: [], emitted: [], waits: [], template: structuredClone(TEMPLATE), engines: [],
    nextEvent: 1, connected: true, answer: () => null, wamid: (n) => 'wamid.' + n, ...over };
  w.fetch = async (url, opts = {}) => {
    url = String(url); w.urls.push(url);
    const body = typeof opts.body === 'string' ? JSON.parse(opts.body) : null;
    if (url.startsWith('https://relay.test/api/cloudapi/')) {
      const route = url.split('/').pop();
      if (w.relayDown) throw new TypeError('fetch failed');
      if (route === 'connect') return reply(200, { connected: true, phoneNumberId: body.phoneNumberId, wabaId: body.wabaId, webhookUrl: 'https://relay.test/w/x', verifyToken: 'v' });
      if (route === 'status') return reply(200, { connected: w.connected, verifiedAt: 1 });
      if (route === 'pull') return reply(200, { connected: w.connected, events: w.connected ? w.events.slice(0, body.limit || 100) : [], more: w.events.length > (body.limit || 100) });
      if (route === 'ack') {
        if (!Array.isArray(body.eventIds) || body.eventIds.length > 200 || body.eventIds.some((x) => !Number.isSafeInteger(x))) return reply(400, { error: 'bad_request' });
        if (w.ackDown) return reply(500, {});
        w.acked.push(...body.eventIds); w.events = w.events.filter((e) => !body.eventIds.includes(e.eventId)); return reply(200, { ok: true });
      }
      return reply(200, { ok: true });
    }
    if (url.includes('/phone_numbers')) return reply(200, { data: [{ id: '111111', display_phone_number: '+91 90000 99999', verified_name: 'Demo Shop' }, { id: '222222' }] });
    if (url.includes('/message_templates')) { if (w.templateGate) await w.templateGate; return reply(200, { data: [w.template] }); }
    if (url.endsWith('/messages')) {
      const n = w.sent.push(body); const custom = await w.answer(body, n, opts); if (custom) return custom;
      return reply(200, { messages: [{ id: w.wamid(n) }] });
    }
    return reply(200, { data: [] });
  };
  w.make = (extra = {}) => {
    const e = createCloudApi({ fetch: w.fetch, safeStorage: storage, dir, server: 'https://relay.test', getLicence: () => ({ key: 'k', deviceId: 'd' }),
      now: () => w.clock, wait: async (ms) => { w.waits.push(ms); if (w.waitGate && ms >= 1000) await w.waitGate; w.clock += ms; }, emit: (x) => w.emitted.push(x), ...extra });
    w.engines.push(e); return e;
  };
  w.push = (e) => { const x = { eventId: w.nextEvent++, receivedAt: w.clock, ts: Math.floor(w.clock / 1000), ...e }; w.events.push(x); return x; };
  w.drained = () => until('events acknowledged', () => !w.events.length);
  t.after(() => { for (const e of w.engines) e.stop(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }); });
  return w;
}
async function ready(w, people = 3, { list = [], words = ['stop'], on = true } = {}) {
  const c = w.make();
  const r = await c.call('connect', { phoneNumberId: '111111', wabaId: '333333', token: TOKEN, appSecret: APP_SECRET });
  assert.equal(r.ok, true, JSON.stringify(r));
  await c.call('optoutsSet', { list, words, on }); await c.call('templatesRefresh');
  const audience = Array.from({ length: people }, (_, i) => ({ number: num(i), name: `P${i} Test` }));
  await c.call('optinAdd', { people: audience, source: 'test form' });
  w.audience = audience; return c;
}
async function draft(w, c, over = {}) {
  const base = { name: 'Run', templateName: 'hello', language: 'en', params: ['{name}'], audience: w.audience };
  const p = await c.call('preview', { ...base, ...over }); assert.equal(p.ok, true, JSON.stringify(p));
  return { ...base, clientId: 'draft-' + Math.random(), confirm: { eligible: p.eligible, total: p.estimate }, ...over };
}
async function launch(w, c, over) { const r = await c.call('broadcastCreate', await draft(w, c, over)); assert.equal(r.ok, true, JSON.stringify(r)); return r.id; }
const get = (c, id) => c.call('broadcast', { id });
const inState = (c, id, s) => until('run ' + s, async () => { const b = await get(c, id); return b.state === s && b; });
const perPerson = (w) => w.sent.reduce((m, b) => m.set(b.to, (m.get(b.to) || 0) + 1), new Map());
const nobodyTwice = (w) => { for (const [n, k] of perPerson(w)) assert.equal(k, 1, `${n} got ${k} requests`); };
const metaError = (status, code) => reply(status, { error: { code, message: 'RAW META TEXT' } });

test('happy path: one request each, personalised, then delivered, read and replied', async (t) => {
  const w = world(t), c = await ready(w), id = await launch(w, c);
  let b = await inState(c, id, 'complete');
  assert.equal(b.counts.accepted, 3); assert.equal(w.sent.length, 3); nobodyTwice(w);
  assert.deepEqual(w.sent[0].template.components, [{ type: 'body', parameters: [{ type: 'text', text: 'P0' }] }]);
  w.clock += 2000;
  w.push({ kind: 'status', id: 'wamid.1', status: 'read' }); w.push({ kind: 'status', id: 'wamid.1', status: 'delivered' });
  w.push({ kind: 'status', id: 'x', callback: w.sent[1].biz_opaque_callback_data, status: 'delivered' });
  w.push({ kind: 'message', id: 'in1', from: num(0), text: 'Nice' }); w.push({ kind: 'message', id: 'in2', from: num(0), text: 'More' });
  await w.drained(); b = await get(c, id);
  assert.equal(b.counts.read, 1); assert.equal(b.counts.delivered, 1); assert.equal(b.counts.accepted, 1); assert.equal(b.counts.replied, 1);
  assert.equal(w.acked.length, 5);
});

test('timeout: unconfirmed, not resent by Resume or restart, resolved by a webhook', async (t) => {
  const w = world(t); let c = await ready(w, 3);
  w.answer = (b, n, o) => n === 2 && new Promise((_, no) => o.signal.addEventListener('abort', () => no(new DOMException('x', 'AbortError'))));
  const id = await launch(w, c); let b = await inState(c, id, 'complete');
  assert.equal(b.counts.unconfirmed, 1); assert.equal(b.counts.accepted, 2);
  await c.call('broadcastResume', { id }); c.stop(); c = w.make(); await c.call('optoutsSet', { list: [], words: [], on: true }); c.start();
  await c.call('broadcastResume', { id }); w.push({ kind: 'status', id: 'late', callback: w.sent[1].biz_opaque_callback_data, status: 'sent' });
  await w.drained(); b = await get(c, id); assert.equal(b.counts.unconfirmed, 0); assert.equal(b.counts.sent, 1); assert.equal(w.sent.length, 3); nobodyTwice(w);
});

test('5xx, broken JSON and 200 without an id are unconfirmed; five in a row pause; Resume continues with the rest only', async (t) => {
  const w = world(t), c = await ready(w, 8), kinds = [() => metaError(500, 131000), () => reply(200, 'not json'), () => reply(200, {}), () => reply(200, {}), () => reply(200, {})];
  w.answer = (b, n) => kinds[n - 1]?.();
  const id = await launch(w, c), b = await inState(c, id, 'paused');
  assert.equal(b.reason, 'unconfirmed'); assert.equal(b.counts.unconfirmed, 5); assert.equal(b.counts.queued, 3);
  await c.call('broadcastResume', { id }); const d = await inState(c, id, 'complete');
  assert.equal(d.counts.accepted, 3); assert.equal(d.counts.unconfirmed, 5); nobodyTwice(w);
});

test('rate limit waits and retries the same person, in order', async (t) => {
  const w = world(t), c = await ready(w, 3); w.answer = (b, n) => n === 2 || n === 3 ? metaError(429, 130429) : null;
  const id = await launch(w, c), b = await inState(c, id, 'complete');
  assert.equal(b.counts.accepted, 3); assert.deepEqual(w.waits.filter((x) => x >= 1000), [5000, 30000]);
  assert.deepEqual(w.sent.map((x) => x.to), [num(0), num(1), num(1), num(1), num(2)]);
});

test('rate limit that never ends pauses and keeps everyone queued; Pause ends a long wait at once', async (t) => {
  const w = world(t), c = await ready(w, 2); w.answer = () => metaError(400, 131056);
  const id = await launch(w, c), b = await inState(c, id, 'paused');
  assert.equal(b.reason, 'rate_limited'); assert.equal(b.counts.queued, 2);
  w.waitGate = new Promise(() => {}); await c.call('broadcastResume', { id }); await until('waiting', () => w.waits.length >= 5 && w.sent.length >= 6);
  await c.call('broadcastPause', { id }); w.answer = () => null; w.waitGate = null;
  assert.equal((await c.call('broadcastResume', { id })).ok, true); assert.equal((await inState(c, id, 'complete')).counts.accepted, 2);
});

test('account and template errors pause without losing anyone; other 4xx fail that person only', async (t) => {
  for (const [status, code, reason] of [[401, 190, 'account_error'], [400, 131042, 'account_error'], [400, 132000, 'template_error']]) {
    const w = world(t), c = await ready(w, 3); w.answer = (b, n) => n === 2 && metaError(status, code);
    const id = await launch(w, c), b = await inState(c, id, 'paused');
    assert.equal(b.reason, reason); assert.equal(b.code, code); assert.equal(b.counts.queued, 2);
    await c.call('broadcastResume', { id }); assert.equal((await inState(c, id, 'complete')).counts.accepted, 3);
  }
  const w = world(t), c = await ready(w, 3); w.answer = (b, n) => n === 2 && metaError(400, 131026);
  const d = await inState(c, await launch(w, c), 'complete'); assert.equal(d.counts.failed, 1); assert.equal(d.counts.accepted, 2);
  assert.equal(JSON.stringify(d).includes('RAW META'), false);
});

test('131050 blocks later marketing but not utility messages', async (t) => {
  const w = world(t), c = await ready(w, 2); w.answer = (b, n) => n === 1 && metaError(400, 131050);
  await inState(c, await launch(w, c), 'complete');
  const p = await c.call('preview', { templateName: 'hello', language: 'en', params: ['a'], audience: w.audience }); assert.equal(p.excluded.opted_out, 1);
  w.template.category = 'UTILITY'; await c.call('templatesRefresh');
  assert.equal((await c.call('preview', { templateName: 'hello', language: 'en', params: ['a'], audience: w.audience })).eligible, 2);
});

test('offline: certain failures go back to queued, uncertain ones are never resent', async (t) => {
  const w = world(t), c = await ready(w, 3); w.answer = (b, n) => { if (n === 1) throw new Error('net::ERR_NAME_NOT_RESOLVED'); };
  const id = await launch(w, c); let b = await inState(c, id, 'paused'); assert.equal(b.reason, 'offline'); assert.equal(b.counts.queued, 3);
  w.answer = (x, n) => { if (n === 2) throw new Error('net::ERR_INTERNET_DISCONNECTED'); };
  await c.call('broadcastResume', { id }); b = await inState(c, id, 'paused'); assert.equal(b.reason, 'offline'); assert.equal(b.counts.unconfirmed, 1); assert.equal(b.counts.queued, 2);
  w.answer = () => { throw new Error('net::ERR_CONNECTION_RESET'); }; await c.call('broadcastResume', { id });
  b = await inState(c, id, 'complete'); assert.equal(b.counts.unconfirmed, 3); assert.equal(w.sent.length, 4);
});

test('no internet before the claim: nothing is claimed or requested', async (t) => {
  const w = world(t); let online = true; const first = await ready(w, 2); first.stop();
  const c = w.make({ isOnline: () => online }); await c.call('optoutsSet', { list: [], words: [], on: true });
  const d = await draft(w, c); online = false; const r = await c.call('broadcastCreate', d);
  const b = await inState(c, r.id, 'paused'); assert.equal(b.reason, 'offline'); assert.equal(b.counts.queued, 2); assert.equal(w.sent.length, 0);
});

test('a webhook that beats the HTTP answer is not overwritten', async (t) => {
  for (const late of [(n) => reply(200, { messages: [{ id: 'wamid.' + n }] }), () => { throw new Error('net::ERR_CONNECTION_RESET'); }]) {
    const w = world(t), c = await ready(w, 1);
    w.answer = async (b, n) => { w.push({ kind: 'status', id: 'wamid.' + n, callback: b.biz_opaque_callback_data, status: 'delivered' }); await w.drained(); await new Promise((r) => realSetTimeout(r, 20)); return late(n); };
    const b = await inState(c, await launch(w, c), 'complete'); assert.equal(b.counts.delivered, 1); assert.equal(b.counts.unconfirmed, 0);
  }
});

test('STOP, list change and opt-in removal during a run stop the next message', async (t) => {
  const w = world(t), c = await ready(w, 5);
  w.answer = async (b, n) => {
    if (n !== 1) return;
    w.push({ kind: 'message', id: 's1', from: num(1), name: 'Q', text: ' Stop! ' }); await w.drained();
    await c.call('optoutsSet', { list: ['0' + num(2).slice(2)], words: ['stop'], on: true }); await c.call('optinRemove', { numbers: [num(3)] });
  };
  const b = await inState(c, await launch(w, c), 'complete');
  assert.deepEqual(w.sent.map((x) => x.to), [num(0), num(4)]); assert.equal(b.counts.skipped, 3); assert.equal(b.counts.replied, 0);
  assert.deepEqual(b.rows.filter((r) => r.status === 'skipped').map((r) => r.reason), ['opted_out', 'opted_out', 'no_optin']);
  assert.ok(w.emitted.some((e) => e.type === 'stop' && e.number === num(1) && e.word === 'stop'));
});

test('STOP life cycle: blocks until shared, then the shared list decides; old START ignored, new START clears', async (t) => {
  const w = world(t), c = await ready(w, 1), blocked = async () => (await c.call('preview', { templateName: 'hello', language: 'en', params: ['a'], audience: w.audience })).excluded.opted_out;
  const set = (list) => c.call('optoutsSet', { list, words: ['stop'], on: true });
  w.push({ kind: 'message', id: 'a', from: num(0), text: 'STOP' }); await w.drained(); assert.equal(await blocked(), 1);
  await set([]); assert.equal(await blocked(), 1, 'not in the shared list yet: still blocked');
  await set([num(0)]); assert.equal(await blocked(), 1); await set([]); assert.equal(await blocked(), 0, 'removed by the user in the STOP panel');
  w.clock += 5000; w.push({ kind: 'message', id: 'b', from: num(0), text: 'button text', buttonId: 'stop' }); await w.drained(); assert.equal(await blocked(), 1, 'button id counts');
  w.push({ kind: 'message', id: 'c', from: num(0), text: 'START', ts: Math.floor(w.clock / 1000) - 60 }); await w.drained(); assert.equal(await blocked(), 1, 'old START');
  w.clock += 5000; w.push({ kind: 'message', id: 'd', from: num(0), text: 'start' }); await w.drained(); assert.equal(await blocked(), 0);
});

test('STOP survives a crash and is announced again when the window was closed', async (t) => {
  const w = world(t); let c = await ready(w, 1); w.push({ kind: 'message', id: 'a', from: num(0), text: 'stop' }); await w.drained(); c.stop();
  w.emitted.length = 0; c = w.make(); c.start(); await c.call('optoutsSet', { list: [], words: ['stop'], on: true });
  assert.ok(w.emitted.some((e) => e.type === 'stop' && e.number === num(0)));
  assert.equal((await c.call('preview', { templateName: 'hello', language: 'en', params: ['a'], audience: w.audience })).excluded.opted_out, 1);
});

test('STOP from a hidden number applies once the number becomes known, in one chat', async (t) => {
  const w = world(t), c = await ready(w, 1);
  w.push({ kind: 'message', id: 'a', userId: 'IN.77', name: 'Hidden', text: 'stop' }); await w.drained();
  assert.equal((await c.call('chats')).chats[0].userId, 'IN.77');
  w.clock += 1000; w.push({ kind: 'message', id: 'b', userId: 'IN.77', from: num(0), text: 'hello' }); await w.drained();
  assert.equal((await c.call('preview', { templateName: 'hello', language: 'en', params: ['a'], audience: w.audience })).excluded.opted_out, 1);
  assert.ok(w.emitted.some((e) => e.type === 'stop' && e.number === num(0)));
  const list = await c.call('chats'); assert.equal(list.chats.length, 1); assert.equal((await c.call('chat', { id: list.chats[0].id })).messages.length, 2);
});

test('events: a failed ack or a restart before the ack changes nothing twice', async (t) => {
  const w = world(t); let c = await ready(w, 1); w.ackDown = true; w.push({ kind: 'message', id: 'a', from: num(0), text: 'hi' });
  await until('stored', async () => (await c.call('chats')).chats.length === 1); await new Promise((r) => realSetTimeout(r, 200)); c.stop();
  c = w.make(); w.ackDown = false; c.start(); await c.call('optoutsSet', { list: [], words: ['stop'], on: true }); await w.drained();
  const chats = await c.call('chats'); assert.equal(chats.chats[0].unread, 1); assert.equal((await c.call('chat', { id: chats.chats[0].id })).messages.length, 1);
});

test('24 hour window: open at 23:59:59, closed at 24:00:00, late old messages do not close it', async (t) => {
  const w = world(t), c = await ready(w, 1); w.clock = Math.floor(w.clock / 1000) * 1000; const at = w.clock;
  w.push({ kind: 'message', id: 'a', from: num(0), text: 'hi' }); w.push({ kind: 'message', id: 'z', from: num(0), text: 'old', ts: at / 1000 - 86000 }); await w.drained();
  const id = (await c.call('chats')).chats[0].id; assert.equal((await c.call('chat', { id })).windowUntil, at + 86400000);
  w.clock = at + 86399000; assert.equal((await c.call('reply', { id, text: 'one', clientId: 'r1' })).ok, true);
  w.clock = at + 86400000; assert.equal((await c.call('reply', { id, text: 'two', clientId: 'r2' })).code, 'window_closed'); assert.equal(w.sent.length, 1);
  assert.equal((await c.call('reply', { id: num(5), text: 'x', clientId: 'r3' })).code, 'window_closed');
});

test('reply: same clientId is one request, also in parallel and after a restart; opted out is refused', async (t) => {
  const w = world(t); let c = await ready(w, 1); w.push({ kind: 'message', id: 'a', from: num(0), text: 'hi' }); await w.drained();
  const id = (await c.call('chats')).chats[0].id, r = { id, text: 'yes', clientId: 'same' };
  await Promise.all([c.call('reply', r), c.call('reply', r)]); assert.equal(w.sent.length, 1); assert.equal(w.sent[0].text.body, 'yes');
  w.answer = () => reply(200, {}); assert.equal((await c.call('reply', { ...r, clientId: 'lost' })).code, 'unconfirmed'); c.stop();
  c = w.make(); await c.call('optoutsSet', { list: [], words: [], on: true });
  assert.equal((await c.call('reply', r)).ok, true); assert.equal((await c.call('reply', { ...r, clientId: 'lost' })).code, 'unconfirmed'); assert.equal(w.sent.length, 2);
  assert.deepEqual((await c.call('chat', { id })).messages.filter((m) => m.type === 'out').map((m) => m.status), ['accepted', 'unconfirmed']);
  await c.call('optoutsSet', { list: [num(0)], words: [], on: true }); assert.equal((await c.call('reply', { ...r, clientId: 'n' })).code, 'opted_out'); assert.equal(w.sent.length, 2);
});

test('same draft clicked twice makes one broadcast; two Resumes make one worker', async (t) => {
  const w = world(t), c = await ready(w, 4), d = await draft(w, c); let open; w.templateGate = new Promise((r) => { open = r; });
  const both = [c.call('broadcastCreate', d), c.call('broadcastCreate', d)]; realSetTimeout(open, 20); const [a, b] = await Promise.all(both);
  assert.equal(a.id, b.id); assert.equal((await c.call('broadcasts')).broadcasts.length, 1); await c.call('broadcastPause', { id: a.id });
  await Promise.all([c.call('broadcastResume', { id: a.id }), c.call('broadcastResume', { id: a.id })]); await inState(c, a.id, 'complete');
  assert.equal(w.sent.length, 4); nobodyTwice(w); assert.equal((await c.call('broadcastCreate', { ...d, clientId: '' })).code, 'bad_format');
});

test('confirm must match, a changed template asks again, a new example URL does not', async (t) => {
  const w = world(t), c = await ready(w, 2), d = await draft(w, c);
  assert.equal((await c.call('broadcastCreate', { ...d, clientId: 'x1', confirm: { ...d.confirm, eligible: 1 } })).code, 'changed');
  w.template.components[0].example = { body_text: [['new']] }; assert.equal((await c.call('broadcastCreate', d)).ok, true);
  w.template.components[0].text = 'Other {{1}} text'; const r = await c.call('broadcastCreate', { ...d, clientId: 'x2' }); assert.equal(r.code, 'changed'); assert.match(r.preview.sample[0].text, /^Other/);
});

test('parameters: missing or broken values are refused; order follows the number', async (t) => {
  const w = world(t); w.template.components[0].text = 'A {{2}} b {{1}} c {{2}} d'; const c = await ready(w, 1), p = (params) => c.call('preview', { templateName: 'hello', language: 'en', params, audience: w.audience });
  assert.equal((await p(['x'])).code, 'params_missing'); assert.equal((await p(['x', 'a\nb'])).code, 'params_invalid');
  const id = await launch(w, c, { params: ['one', 'two'] }); await inState(c, id, 'complete');
  assert.deepEqual(w.sent[0].template.components[0].parameters.map((x) => x.text), ['one', 'two']);
});

test('queue: the second waits, starts after completion, not after a user pause; finished runs stay finished', async (t) => {
  const w = world(t), c = await ready(w, 2); let go; w.answer = (b, n) => n === 1 && new Promise((r) => { go = () => r(null); });
  const a = await launch(w, c), b = await launch(w, c); assert.equal((await get(c, b)).state, 'queued_run'); await until('first request', () => go);
  await c.call('broadcastPause', { id: a }); go(); await new Promise((r) => realSetTimeout(r, 60)); assert.equal((await get(c, b)).state, 'queued_run'); assert.equal(w.sent.length, 1);
  await c.call('broadcastResume', { id: a }); await inState(c, a, 'complete'); await inState(c, b, 'complete'); assert.equal(w.sent.length, 4);
  for (const m of ['broadcastPause', 'broadcastResume', 'broadcastCancel']) assert.equal((await c.call(m, { id: a })).code, 'bad_state');
  const x = await launch(w, c); await c.call('broadcastPause', { id: x }); const y = await launch(w, c); await inState(c, y, 'complete');
});

test('killed at any point: a second engine on the same folder never repeats a request', async (t) => {
  for (const point of ['before answer', 'after answer']) {
    const w = world(t), c = await ready(w, 4); let hit; const reached = new Promise((r) => { hit = r; });
    w.answer = (b, n) => { if (n === 2 && point === 'before answer') { hit(); return new Promise(() => {}); } if (n === 3 && point === 'after answer') { hit(); return new Promise(() => {}); } };
    const id = await launch(w, c); await reached;
    // A crash leaves the files exactly as they are: copy them, and let a new process start there.
    const copy = fs.mkdtempSync(path.join(os.tmpdir(), 'ca-crash-')); fs.cpSync(w.dir, copy, { recursive: true }); fs.rmSync(path.join(copy, 'lock'), { force: true });
    fs.appendFileSync(path.join(copy, 'broadcasts', id + '.jsonl'), '{"index":3,"sta');
    c.stop(); w.answer = () => null; const d = w.make({ dir: copy }); d.start(); await d.call('optoutsSet', { list: [], words: [], on: true });
    let b = await get(d, id); assert.equal(b.state, 'paused'); assert.equal(b.reason, 'app_closed'); assert.equal(b.counts.unconfirmed, 1);
    const before = w.sent.length; await new Promise((r) => realSetTimeout(r, 60)); assert.equal(w.sent.length, before, 'does not start by itself');
    await d.call('broadcastResume', { id }); b = await inState(d, id, 'complete'); assert.equal(w.sent.length, 4); nobodyTwice(w); d.stop(); fs.rmSync(copy, { recursive: true, force: true, maxRetries: 5 });
  }
});

test('two windows: the second one only reads, and takes over with fresh data', async (t) => {
  const w = world(t), a = await ready(w, 6); let go; w.answer = (b, n) => n === 3 && new Promise((r) => { go = () => r(null); });
  const id = await launch(w, a); await until('third request', () => go);
  const file = path.join(w.dir, 'broadcasts', id + '.jsonl'), was = fs.readFileSync(file, 'utf8'), b = w.make(); b.start(); await b.call('optoutsSet', { list: [], words: [], on: true });
  assert.equal(fs.readFileSync(file, 'utf8'), was, 'second window must not write'); assert.equal((await b.call('broadcastResume', { id })).code, 'other_window');
  assert.equal((await get(b, id)).counts.accepted, 2); go(); await inState(a, id, 'complete'); a.stop();
  assert.equal((await get(b, id)).counts.accepted, 6); const second = await launch(w, b); await inState(b, second, 'complete'); assert.equal(w.sent.length, 12);
});

test('closing the app stops the run, and nothing is claimed afterwards', async (t) => {
  const w = world(t), c = await ready(w, 5); let go; w.answer = (b, n) => n === 2 && new Promise((r) => { go = () => r(null); });
  const id = await launch(w, c); await until('second request', () => go); c.stop(); go(); await new Promise((r) => realSetTimeout(r, 80));
  assert.equal(w.sent.length, 2); assert.equal(fs.existsSync(path.join(w.dir, 'lock')), false);
  const d = w.make(); assert.equal((await get(d, id)).state, 'paused'); await d.call('optoutsSet', { list: [], words: [], on: true }); await d.call('broadcastResume', { id }); await inState(d, id, 'complete'); nobodyTwice(w);
});

test('number changed or moved: old broadcasts cannot continue', async (t) => {
  const w = world(t), c = await ready(w, 2); let go; w.answer = (b, n) => n === 1 && new Promise((r) => { go = () => r(null); }); const id = await launch(w, c); await until('request', () => go);
  await c.call('broadcastPause', { id }); go();
  assert.equal((await c.call('connect', { phoneNumberId: '222222', wabaId: '333333', token: TOKEN, appSecret: APP_SECRET })).ok, true); assert.equal((await c.call('broadcastResume', { id })).code, 'other_number');
  w.connected = false; await until('moved', async () => (await c.call('status')).lastError === 'moved'); assert.equal((await c.call('broadcastCreate', await draft(w, c))).code, 'moved'); assert.equal(w.sent.length, 1);
});

test('secrets never leave: files, answers, events, URLs and console', async (t) => {
  const seen = [], keep = {}; for (const k of ['log', 'warn', 'error', 'info']) { keep[k] = console[k]; console[k] = (...a) => seen.push(a.join(' ')); }
  t.after(() => Object.assign(console, keep)); const w = world(t), c = await ready(w, 1), out = [];
  for (const m of ['status', 'health', 'templates', 'broadcasts', 'chats', 'optins', 'rates']) out.push(await c.call(m)); await inState(c, await launch(w, c), 'complete');
  const files = fs.readdirSync(w.dir, { recursive: true }).map((f) => path.join(w.dir, f)).filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, 'latin1'));
  for (const text of [JSON.stringify(out), JSON.stringify(w.emitted), w.urls.join(), seen.join(), ...files]) { assert.equal(text.includes(TOKEN), false); assert.equal(text.includes(APP_SECRET), false); }
});

test('a read error never wipes permissions; corrupt state means nobody gets a message', async (t) => {
  const w = world(t), c = await ready(w, 2); c.stop(); const file = path.join(w.dir, 'state.json'); fs.writeFileSync(file, '{broken');
  const d = w.make(); await d.call('optoutsSet', { list: [], words: [], on: true }); await d.call('templatesRefresh');
  assert.equal((await d.call('preview', { templateName: 'hello', language: 'en', params: ['a'], audience: w.audience })).eligible, 0); assert.equal(fs.readFileSync(path.join(w.dir, 'state.corrupt.json'), 'utf8'), '{broken');
});

test('failed first connect leaves no files; opt-outs pushed before connecting count', async (t) => {
  const w = world(t), c = w.make(); w.relayDown = true; assert.equal((await c.call('optoutsSet', { list: [num(0)], words: ['stop'], on: true })).ok, true);
  assert.equal((await c.call('connect', { phoneNumberId: '111111', wabaId: '333333', token: TOKEN, appSecret: APP_SECRET })).ok, false); assert.deepEqual(fs.readdirSync(w.dir), []);
  w.relayDown = false; await c.call('connect', { phoneNumberId: '111111', wabaId: '333333', token: TOKEN, appSecret: APP_SECRET }); await c.call('templatesRefresh');
  await c.call('optinAdd', { people: [{ number: num(0) }, { number: num(1) }], source: 'x' });
  assert.equal((await c.call('preview', { templateName: 'hello', language: 'en', params: ['a'], audience: [{ number: num(0) }, { number: num(1) }] })).eligible, 1);
});

test('frequent screen refreshes do not starve polling', async (t) => {
  const w = world(t), c = await ready(w, 1); w.push({ kind: 'message', id: 'a', from: num(0), text: 'hi' });
  const timer = setInterval(() => c.call('broadcasts'), 10); t.after(() => clearInterval(timer)); await w.drained();
});

test('disconnect with wipe deletes history but keeps STOP', async (t) => {
  const w = world(t), c = await ready(w, 1); w.push({ kind: 'message', id: 'a', from: num(0), text: 'stop' }); await w.drained(); await c.call('disconnect', { wipe: true });
  assert.equal(fs.existsSync(path.join(w.dir, 'messages.jsonl')), false); assert.equal(fs.existsSync(path.join(w.dir, 'account.bin')), false);
  assert.equal(Object.keys(JSON.parse(fs.readFileSync(path.join(w.dir, 'state.json'), 'utf8')).stops).includes(num(0)), true);
});

test('5000 people with statuses stay fast', { timeout: 60000 }, async (t) => {
  const w = world(t), c = await ready(w, 5000), at = Date.now(), id = await launch(w, c);
  await until('all sent', async () => (await get(c, id)).state === 'complete', 50000); const sentIn = Date.now() - at;
  for (let i = 1; i <= 5000; i++) w.push({ kind: 'status', id: 'wamid.' + i, status: 'delivered' }); const s = Date.now();
  await until('all statuses', () => !w.events.length, 40000); t.diagnostic(`send ${sentIn} ms, statuses ${Date.now() - s} ms`);
  assert.equal((await get(c, id)).counts.delivered, 5000); nobodyTwice(w);
});

// ---- found in review ----
const pushOptouts = (c, list = []) => c.call('optoutsSet', { list, words: ['stop'], on: true });

test('a STOP that arrived while the app was closed is not read before the STOP words are loaded', async (t) => {
  const w = world(t); let c = await ready(w, 2); c.stop();
  w.push({ kind: 'message', id: 'night', from: num(0), text: 'STOP' });
  c = w.make(); c.start(); await new Promise((r) => realSetTimeout(r, 300));
  assert.equal(w.acked.length, 0); await pushOptouts(c); await w.drained();
  assert.ok(w.emitted.some((e) => e.type === 'stop' && e.number === num(0)));
  const p = await c.call('preview', { templateName: 'hello', language: 'en', params: ['{name}'], audience: w.audience });
  assert.equal(p.eligible, 1); assert.equal(p.excluded.optedOut ?? p.excluded.opted_out, 1);
});

test('a foreign 10-digit number is never turned into an Indian one', async (t) => {
  const w = world(t), c = await ready(w, 1), sg = '6591234567';
  w.push({ kind: 'message', id: 'sg', from: sg, text: 'hello' }); await w.drained();
  const [row] = (await c.call('chats')).chats; assert.equal(row.number, sg);
  assert.equal((await c.call('reply', { id: row.id, text: 'hi', clientId: 'sg1' })).ok, true); assert.equal(w.sent.at(-1).to, sg);
  await c.call('optinAdd', { people: [{ number: '+65 9123 4567', name: 'SG' }, { number: '9123456789', name: 'IN' }], source: 'form' });
  const saved = (await c.call('optins')).people.map((p) => p.number); assert.ok(saved.includes(sg)); assert.ok(saved.includes('919123456789'));
});

test('a reply to someone known only by user id goes to that id, even when it is full of digits', async (t) => {
  const w = world(t), c = await ready(w, 1);
  w.push({ kind: 'message', id: 'u', userId: 'IN.919876543210', text: 'hello' }); await w.drained();
  const id = (await c.call('chats')).chats[0].id; assert.equal(id, 'u:IN.919876543210');
  assert.equal((await c.call('reply', { id, text: 'hi', clientId: 'u1' })).ok, true);
  assert.equal(w.sent[0].to, undefined); assert.equal(w.sent[0].recipient, 'IN.919876543210');
});

test('after erasing history, new messages and broadcasts are still on disk after a restart', async (t) => {
  const w = world(t); let c = await ready(w, 1);
  w.push({ kind: 'message', id: 'old', from: num(0), text: 'old' }); await w.drained(); await inState(c, await launch(w, c), 'complete');
  assert.equal((await c.call('disconnect', { wipe: true })).ok, true);
  await c.call('connect', { phoneNumberId: '111111', wabaId: '333333', token: TOKEN, appSecret: APP_SECRET });
  assert.equal((await c.call('chats')).chats.length, 0); assert.equal((await c.call('broadcasts')).broadcasts.length, 0);
  await c.call('optinAdd', { people: w.audience, source: 'form' });
  w.push({ kind: 'message', id: 'new', from: num(0), text: 'new' }); await w.drained(); await inState(c, await launch(w, c), 'complete');
  c.stop(); c = w.make();
  assert.deepEqual((await c.call('chats')).chats.map((x) => x.unread), [1]); assert.equal((await c.call('broadcasts')).broadcasts[0].state, 'complete');
});

test('a broadcast resumed while another is still finishing its last send does not get stuck', async (t) => {
  const w = world(t), c = await ready(w, 2); const b = await launch(w, c);
  await inState(c, b, 'complete'); w.sent.length = 0; let open; const gate = new Promise((r) => { open = r; });
  w.answer = async (body, n) => { if (n === 1) await gate; return null; };
  const one = await launch(w, c), two = await launch(w, c); await until('first send', () => w.sent.length === 1);
  await c.call('broadcastPause', { id: two }); await c.call('broadcastPause', { id: one });
  assert.equal((await c.call('broadcastResume', { id: two })).state, 'running'); open();
  assert.equal((await inState(c, two, 'complete')).counts.accepted, 2); assert.equal((await get(c, one)).state, 'paused');
  await c.call('broadcastResume', { id: one }); await inState(c, one, 'complete'); assert.equal(w.sent.length, 4);
});

test('a category Meta changed to marketing is the one used for marketing stops', async (t) => {
  const w = world(t), c = await ready(w, 1); w.template.category = 'UTILITY'; await c.call('templatesRefresh');
  const args = await draft(w, c); w.template.category = 'MARKETING';
  const r = await c.call('broadcastCreate', args); const id = r.ok ? r.id : await launch(w, c); await inState(c, id, 'complete');
  const file = JSON.parse(fs.readFileSync(path.join(w.dir, 'broadcasts', id + '.json'), 'utf8')); assert.equal(file.template.category, 'MARKETING');
});

test('a saved login this PC cannot open does not stop the app and can be replaced', async (t) => {
  const w = world(t); let c = await ready(w, 1); c.stop(); const file = path.join(w.dir, 'account.bin'), sealed = fs.readFileSync(file);
  c = w.make({ safeStorage: { ...storage, decryptString: () => { throw new Error('dpapi'); } } });
  assert.equal(c.start(), false); const s = await c.call('status'); assert.equal(s.connected, false); assert.equal(s.accountUnreadable, true);
  assert.deepEqual(fs.readFileSync(file), sealed);
  assert.equal((await c.call('connect', { phoneNumberId: '111111', wabaId: '333333', token: TOKEN, appSecret: APP_SECRET })).ok, true);
  assert.equal((await c.call('status')).accountUnreadable, false);
});

test('moving the number to another PC pauses each broadcast once, however often it is checked', async (t) => {
  const w = world(t), c = await ready(w, 1); w.template.components[0].text = 'Hi {{1}}, sale today';
  w.answer = () => metaError(401, 190); const id = await launch(w, c); await inState(c, id, 'paused');
  w.connected = false; for (let i = 0; i < 4; i++) await c.call('status');
  assert.equal((await get(c, id)).reason, 'moved');
  const rows = fs.readFileSync(path.join(w.dir, 'broadcasts', id + '.jsonl'), 'utf8').match(/"moved"/g); assert.equal(rows.length, 1);
});
