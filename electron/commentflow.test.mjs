import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
const require = createRequire(import.meta.url);
const { createCommentFlow, KEY_RE } = require('./commentflow.js');
const key = 'cfw_live_abcdefghijklmnop1234';
const storage = { isEncryptionAvailable: () => true, encryptString: x => Buffer.from(x).toString('base64'), decryptString: x => Buffer.from(x.toString(), 'base64').toString() };
function fixture(handler) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfw-test-')); const filePath = path.join(dir, 'commentflow.bin');
  const server = http.createServer(handler); return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve({ dir, filePath, server, url: `http://127.0.0.1:${server.address().port}` })));
}
function api(f, opts = {}) { return createCommentFlow({ fetch: global.fetch, safeStorage: storage, filePath: f.filePath, devUrl: f.url, ...opts }); }
test('key validation, encrypted persistence, status and opt-out/page shape', async t => {
  const f = await fixture((req, res) => { assert.equal(req.headers.authorization, 'Bearer ' + key); if (req.url.includes('/leads')) { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ data: [{ id: 'a', phone: '919000000001', name: 'Test', optedOut: 1 }], nextCursor: '', hasMore: false })); } else { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"saved":1}'); } });
  t.after(() => { f.server.close(); fs.rmSync(f.dir, { recursive: true, force: true }); });
  const c = api(f); assert.equal(KEY_RE.test(key), true); assert.equal((await c.connect('bad')).code, 'bad_format');
  const connected = await c.connect(key); assert.equal(connected.ok, true); assert.ok(connected.connectionId); assert.equal(fs.readFileSync(f.filePath, 'utf8').includes(key), false);
  assert.equal(JSON.stringify(connected).includes(key), false); assert.deepEqual(fs.readdirSync(f.dir), ['commentflow.bin']);
  assert.equal(c.status().connectionId, connected.connectionId); const p = await c.page({}); assert.equal(p.data[0].optedOut, true); assert.equal(p.nextCursor, '');
  assert.deepEqual(await c.sendOptouts(['919000000001']), { ok: true, saved: 1 }); assert.equal((await c.test()).ok, true);
  c.disconnect(); assert.equal(c.status().connected, false);
});
test('safe storage unavailable does not write a key; packaged or remote dev URL is ignored', async t => {
  let hits = 0; const f = await fixture((_q, r) => { hits++; r.writeHead(200); r.end('{"data":[],"nextCursor":"","hasMore":false}'); });
  t.after(() => { f.server.close(); fs.rmSync(f.dir, { recursive: true, force: true }); });
  const no = createCommentFlow({ fetch: global.fetch, safeStorage: { isEncryptionAvailable: () => false }, filePath: f.filePath, devUrl: f.url });
  assert.equal((await no.connect(key)).code, 'no_secure_storage'); assert.equal(fs.existsSync(f.filePath), false);
  const packaged = createCommentFlow({ fetch: async () => { hits++; throw Error('should not be reached'); }, safeStorage: storage, filePath: f.filePath, isPackaged: true, devUrl: f.url });
  assert.equal((await packaged.page()).code, 'not_connected'); assert.equal(hits, 0);
});
test('redirects and malformed responses fail closed without exposing response bodies', async t => {
  const f = await fixture((_q, r) => { r.writeHead(302, { Location: 'http://127.0.0.1:1/secret' }); r.end('private body'); });
  t.after(() => { f.server.close(); fs.rmSync(f.dir, { recursive: true, force: true }); });
  const c = api(f); const r = await c.connect(key); assert.equal(r.ok, false); assert.ok(['offline','bad_response'].includes(r.code)); assert.equal(JSON.stringify(r).includes('private body'), false);
});
test('maps API status codes and rejects malformed, oversized and timed out replies', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cfw-status-')), filePath = path.join(dir, 'commentflow.bin');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(filePath, storage.encryptString(JSON.stringify({ key, id: 'fixed' })));
  let reply = { status: 429, ok: false, headers: { get: () => '7' }, body: null };
  const c = createCommentFlow({ fetch: async () => reply, safeStorage: storage, filePath });
  assert.deepEqual(await c.page(), { ok: false, code: 'rate_limited', retryAfterMs: 7000 });
  for (const [status, code] of [[401,'unauthorized'],[403,'not_eligible'],[404,'not_available'],[500,'server']]) { reply = { status, ok: false, headers: { get: () => null }, body: null }; assert.equal((await c.page()).code, code); }
  reply = { status: 200, ok: true, headers: { get: () => null }, body: null, arrayBuffer: async () => Buffer.from('{bad') };
  assert.equal((await c.page()).code, 'bad_response');
  reply = { status: 200, ok: true, headers: { get: () => null }, body: null, arrayBuffer: async () => Buffer.alloc(5 * 1024 * 1024 + 1) };
  assert.equal((await c.page()).code, 'bad_response');
  const timeout = createCommentFlow({ fetch: async () => { const e = new Error('opaque'); e.name = 'AbortError'; throw e; }, safeStorage: storage, filePath });
  assert.equal((await timeout.page()).code, 'timeout');
});
test('consent must be a real date', async t => {
  const rows = [false, 'false', '', null, 0, 'junk', '2026-01-02T03:04:05.000Z', 1767323045000].map((consentAt, i) => ({ id: 'l' + i, consentAt }));
  const f = await fixture((_q, r) => { r.writeHead(200); r.end(JSON.stringify({ data: rows, nextCursor: null, hasMore: false })); });
  t.after(() => { f.server.close(); fs.rmSync(f.dir, { recursive: true, force: true }); });
  const c = api(f); await c.connect(key);
  assert.deepEqual((await c.page()).data.map(x => !!x.consentAt), [false, false, false, false, false, false, true, true]);
});
test('a redirect is reported as a bad reply, not as being offline, and is not followed', async t => {
  let hits = 0; const f = await fixture((q, r) => { hits++; r.writeHead(302, { Location: '/elsewhere' }); r.end(); });
  t.after(() => { f.server.close(); fs.rmSync(f.dir, { recursive: true, force: true }); });
  assert.equal((await api(f).connect(key)).code, 'bad_response'); assert.equal(hits, 1);
});
