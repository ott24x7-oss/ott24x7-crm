import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { createCloudApi } = require('./cloudapi.js');
const { createCloudStore } = require('./cloudapi-store.js');
const { createCloudLock } = require('./cloudapi-lock.js');
const storage = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s).toString('base64'),
   decryptString: b => Buffer.from(b.toString(), 'base64').toString() };
const json = (status, data) => ({ status, ok: status >= 200 && status < 300, body: null,
   arrayBuffer: async () => Buffer.from(JSON.stringify(data)), headers: { get: () => null } });
const fixture = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloudapi-'));
  return { dir, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
};
function make(dir, fetch, opts = {}) {
  return createCloudApi({ fetch, safeStorage: storage, dir, server: 'https://relay.test', getLicence: () => ({ key: 'license-key',
     deviceId: 'device-id' }), ...opts });
}
function fetchScript(handler) { return async (url, opts) => handler(String(url), opts); }

test('never connected means no directory, timer, fetch or write; prototype names are rejected', async t => {
  const f = fixture(); t.after(f.cleanup); let hits = 0;
  const c = make(f.dir, async () => { hits++; throw Error('unexpected'); });
  assert.equal((await c.call('status')).connected, false);
  for (const method of ['constructor', '__proto__', 'toString']) assert.equal((await c.call(method)).code, 'bad_method');
  assert.deepEqual(fs.readdirSync(f.dir), []); assert.equal(hits, 0); c.stop();
});

test('read methods do not emit changed events', async t => {
  const f = fixture(); t.after(f.cleanup);
  const store = createCloudStore(f.dir, storage);
  store.saveAccount({ token: 'secret', phoneNumberId: '123456', wabaId: '234567', id: 'saved' });
  const events = [];
  const c = createCloudApi({ fetch: async () => json(200, {}), safeStorage: storage, dir: f.dir,
    server: 'https://relay.test', getLicence: () => ({ key: 'license-key', deviceId: 'device-id' }), emit: event => events.push(event) });
  for (const method of ['templates', 'optins', 'rates', 'broadcasts', 'chats', 'chat', 'broadcast']) {
    await c.call(method, method === 'chat' ? { id: 'unknown' } : { id: 'unknown' });
  }
  assert.deepEqual(events.filter(event => event.type === 'changed'), []);
  c.stop();
});

test('connect verifies the number, keeps tokens encrypted, and failed replacement preserves old account', async t => {
  const f = fixture(); t.after(f.cleanup); let failRelay = false, listCalls = 0;
  const fetch = fetchScript(async (url, opts) => {
    if (url.includes('/phone_numbers')) { listCalls++; return json(200, { data: [{ id: '123456', display_phone_number: '+91 98765 43210',
       verified_name: 'Shop' }, { id: '123457' }], paging: {} }); }
    if (url.endsWith('/api/cloudapi/connect')) return failRelay ? json(404, {}) : json(200, { connected: true, verifyToken: 'verify' });
    if (url.endsWith('/api/cloudapi/status')) return json(200, { connected: true, verifiedAt: '' });
    return json(200, {});
  });
  const c = make(f.dir, fetch); const args = { phoneNumberId: '123456', wabaId: '234567', token: 'secret-token', appSecret: 'meta-secret-value-123' };
  assert.equal((await c.call('connect', args)).ok, true);
  const file = path.join(f.dir, 'account.bin'); assert.equal(fs.readFileSync(file, 'utf8').includes('secret-token'), false);
  assert.equal(JSON.stringify(await c.call('status')).includes('secret-token'), false);
  failRelay = true; const bad = await c.call('connect', { ...args, phoneNumberId: '123457', token: 'other-token' });
  assert.equal(bad.code, 'relay_unavailable'); assert.equal(listCalls, 2);
  assert.equal(JSON.parse(storage.decryptString(fs.readFileSync(file))).token, 'secret-token'); c.stop();
});

test('preview uses opt-ins and longest rate prefix; sends are blocked until opt-outs arrive', async t => {
  const f = fixture(); t.after(f.cleanup); let connected = false;
  const fetch = fetchScript(async (url) => {
    if (url.includes('/phone_numbers')) return json(200, { data: [{ id: '123456' }] });
    if (url.endsWith('/api/cloudapi/connect')) { connected = true; return json(200, { connected: true }); }
    if (url.endsWith('/api/cloudapi/pull')) return json(200, { connected: true, events: [], more: false });
    if (url.includes('/message_templates')) return json(200, { data: [{ id: 't', name: 'hello', language: 'en', category: 'UTILITY',
       status: 'APPROVED', components: [{ type: 'BODY', text: 'Hi {{1}}' }] }] });
    return json(200, {});
  });
  const c = make(f.dir, fetch);
  await c.call('connect', { phoneNumberId: '123456', wabaId: '234567', token: 'token', appSecret: 'meta-secret-value-123' });
  await c.call('templatesRefresh');
  await c.call('optinAdd', { people: [{ number: '919876543210', name: 'A' }], source: 'form' });
  await c.call('ratesSet', { rates: { currency: 'INR', gst: 18,
    byPrefix: { '91': { utility: 0.115 }, '9198': { utility: 0.2 } } } });
  const audience = [{ number: '9876543210', name: 'A' }, { number: '9876543210' }, { number: '12345' }, { number: '919999999999' }];
  const p = await c.call('preview', { templateName: 'hello', language: 'en', params: ['A'], audience });
  assert.equal(p.eligible, 1); assert.deepEqual(p.excluded, { invalid: 1, duplicate: 1, no_optin: 1, opted_out: 0 });
  assert.equal(p.estimate.amountUnits, 2000); assert.equal(p.estimate.unpriced, 0);
  assert.equal((await c.call('broadcastCreate', { templateName: 'hello', language: 'en', clientId: 'blocked-client', audience, confirm: { eligible: 1,
     total: p.estimate } })).code, 'optouts_not_ready');
  await c.call('optoutsSet', { list: [], words: ['stop'], on: true });
  const created = await c.call('broadcastCreate', { templateName: 'hello', language: 'en', clientId: 'send-client', params: ['A'], audience,
    confirm: { eligible: 1, total: p.estimate } });
  assert.equal(created.ok, true, JSON.stringify(created));
  c.stop();
});

test('journal replay ignores torn records and appends the next record on a new line', t => {
  const f = fixture(); t.after(f.cleanup); const store = createCloudStore(f.dir, storage);
  store.journal('x', { index: 0, status: 'accepted' });
  fs.appendFileSync(path.join(f.dir, 'broadcasts', 'x.jsonl'), '{torn');
  assert.equal(store.lines(path.join(f.dir, 'broadcasts', 'x.jsonl')).length, 1);
  store.journal('x', { index: 1, status: 'failed' });
  const rows = store.lines(path.join(f.dir, 'broadcasts', 'x.jsonl'));
  assert.equal(rows.length, 2); assert.equal(rows[1].status, 'failed');
});

test('lock held by a live other process blocks data changes', async t => {
  const f = fixture(); t.after(f.cleanup); fs.mkdirSync(f.dir, { recursive: true });
  const store = createCloudStore(f.dir, storage); store.saveAccount({ token: 'token', phoneNumberId: '123456', wabaId: '234567', id: 'saved' });
  fs.writeFileSync(path.join(f.dir, 'lock'), JSON.stringify({ owner: 'other', pid: process.pid, ts: Date.now() }));
  const c = make(f.dir, async () => json(200, {}));
  assert.equal((await c.call('ratesSet', { rates: { byPrefix: {} } })).code, 'other_window'); c.stop();
});

test('a crash after the durable claim leaves an unconfirmed recipient and never resends it', async t => {
  const f = fixture(); t.after(f.cleanup); const store = createCloudStore(f.dir, storage);
  store.saveAccount({ token: 'secret', phoneNumberId: '123456', wabaId: '234567', id: 'saved' });
  const id = 'run-one';
  store.snapshot(id, { id, name: 'Run', templateName: 'hello', template: {}, params: [], recipients: [{ number: '919876543210' }],
     createdAt: Date.now(), clientId: 'client-one' });
  store.journal(id, { type: 'run', state: 'running' });
  store.journal(id, { index: 0, status: 'submitting', callback: 'callback-one' });
  let messageRequests = 0;
  const c = make(f.dir, fetchScript(async url => { if (url.endsWith('/messages')) messageRequests++; return json(200, {}); }));
  c.start();
  const result = await c.call('broadcast', { id });
  assert.equal(result.state, 'paused'); assert.equal(result.reason, 'app_closed');
  assert.equal(result.counts.unconfirmed, 1); assert.equal(messageRequests, 0); c.stop();
});

test('an unconfirmed claim can be resolved by a webhook status before the next poll ack', async t => {
  const f = fixture(); t.after(f.cleanup); const store = createCloudStore(f.dir, storage);
  store.saveAccount({ token: 'secret', phoneNumberId: '123456', wabaId: '234567', id: 'saved' });
  const id = 'run-two';
  store.snapshot(id, { id, name: 'Run', templateName: 'hello', template: {}, params: [], recipients: [{ number: '919876543210' }],
     createdAt: Date.now(), clientId: 'client-two' });
  store.journal(id, { type: 'run', state: 'running' });
  store.journal(id, { index: 0, status: 'submitting', callback: 'callback-two' });
  let acked;
  const ack = new Promise(resolve => { acked = resolve; });
  const fetch = fetchScript(async (url, opts) => {
    if (url.endsWith('/api/cloudapi/pull')) return json(200, { connected: true, events: [{ eventId: 781, kind: 'status',
       id: 'wamid-two', callback: 'callback-two', status: 'delivered', ts: Math.floor(Date.now() / 1000) }], more: false });
    if (url.endsWith('/api/cloudapi/ack')) { acked(); return json(200, {}); }
    return json(200, {});
  });
  const c = make(f.dir, fetch); c.start(); await c.call('optoutsSet', { list: [], words: ['stop'], on: true }); await ack; await new Promise(resolve => setTimeout(resolve, 10));
  const result = await c.call('broadcast', { id }); assert.equal(result.counts.delivered, 1); c.stop();
});

test('relay moved state stops polling and pauses an active broadcast', async t => {
  const f = fixture(); t.after(f.cleanup); let c;
  t.after(() => c?.stop()); const store = createCloudStore(f.dir, storage);
  store.saveAccount({ token: 'secret', phoneNumberId: '123456', wabaId: '234567', id: 'saved' });
  store.snapshot('run-moved', { id: 'run-moved', name: 'Run', templateName: 'hello', template: {}, params: [],
    recipients: [{ number: '919876543210' }], createdAt: Date.now() });
  store.journal('run-moved', { type: 'run', state: 'running' });
  let pulled;
  const didPull = new Promise(resolve => { pulled = resolve; });
  const fetch = fetchScript(async url => {
    if (url.endsWith('/api/cloudapi/pull')) { pulled(); return json(200, { connected: false, events: [], more: false }); }
    if (url.endsWith('/api/cloudapi/status')) return json(200, { connected: false });
    return json(200, {});
  });
  c = make(f.dir, fetch); c.start(); await c.call('optoutsSet', { list: [], words: ['stop'], on: true }); await didPull; await new Promise(resolve => setTimeout(resolve, 10));
  const result = await c.call('status'); assert.equal(result.connected, false); assert.equal(result.lastError, 'moved');
  assert.equal((await c.call('broadcast', { id: 'run-moved' })).reason, 'moved'); c.stop();
});

test('preview pages 20000 opted-in people without quadratic duplicate work', async t => {
  const f = fixture(); t.after(f.cleanup); const store = createCloudStore(f.dir, storage);
  store.saveAccount({ token: 'secret', phoneNumberId: '123456', wabaId: '234567', id: 'saved' });
  const s = store.state();
  s.templates = [{ id: 'template', name: 'hello', language: 'en', category: 'UTILITY', status: 'APPROVED', sendable: true,
     components: [{ type: 'BODY', text: 'Hi {{1}} today' }] }];
  const audience = [];
  for (let i = 0; i < 20000; i++) {
    const number = '91' + String(6000000000 + i);
    audience.push({ number }); s.optins[number] = { source: 'form' };
  }
  store.saveState(s); const c = make(f.dir, async () => json(200, {}));
  const start = Date.now(); const result = await c.call('preview', { templateName: 'hello', language: 'en', params: ['A'], audience });
  assert.equal(result.eligible, 20000); assert.ok(Date.now() - start < 2000); c.stop();
});

test('opt-outs can be pushed before connect without creating files', async t => {
  const f = fixture(); t.after(f.cleanup);
  const c = make(f.dir, async () => { throw Error('unexpected'); });
  assert.deepEqual(await c.call('optoutsSet', { list: ['bad digits 1234567'], words: ['stop'], on: true }), { ok: true, count: 1 });
  assert.deepEqual(fs.readdirSync(f.dir), []);
  c.stop();
});

test('fresh half-written locks are held and stale locks can be claimed', t => {
  const f = fixture(); t.after(f.cleanup); fs.mkdirSync(f.dir, { recursive: true });
  const file = path.join(f.dir, 'lock'); fs.writeFileSync(file, '{half');
  const first = createCloudLock({ dir: f.dir, owner: 'first' });
  assert.equal(first.acquire(), false);
  const old = new Date(Date.now() - 100000);
  fs.utimesSync(file, old, old);
  const second = createCloudLock({ dir: f.dir, owner: 'second' });
  assert.equal(second.acquire(), true);
  second.release();
});

test('reply waits for acceptance and a repeated clientId never sends twice', async t => {
  const f = fixture(); t.after(f.cleanup);
  const store = createCloudStore(f.dir, storage);
  store.saveAccount({ token: 'secret', phoneNumberId: '123456', wabaId: '234567', id: 'saved' });
  const s = store.state(); s.lastInbound['919876543210'] = Date.now();
  s.contacts['919876543210'] = { number: '919876543210', name: 'A' }; store.saveState(s);
  store.message({ type: 'in', number: '919876543210', text: 'Hi', ts: Date.now() });
  let sends = 0;
  const c = make(f.dir, fetchScript(async url => {
    if (url.endsWith('/messages')) { sends++; return json(200, { messages: [{ id: 'wamid-reply' }] }); }
    return json(200, {});
  }));
  await c.call('optoutsSet', { list: [], words: ['stop'], on: true });
  const args = { id: '919876543210', text: 'Thanks', clientId: 'reply-once' };
  assert.deepEqual(await c.call('reply', args), { ok: true, status: 'accepted' });
  assert.deepEqual(await c.call('reply', args), { ok: true, status: 'accepted' });
  assert.equal(sends, 1);
  const claim = store.lines(path.join(f.dir, 'messages.jsonl')).find(row => row.type === 'reply_claim');
  assert.equal(claim.text, 'Thanks');
  c.stop();
});
