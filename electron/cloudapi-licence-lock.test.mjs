import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { createCloudApi } = require('./cloudapi.js');
const { createCloudStore } = require('./cloudapi-store.js');
const storage = { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(s).toString('base64'),
  decryptString: b => Buffer.from(b.toString(), 'base64').toString() };
const json = (status, data) => ({ status, ok: status >= 200 && status < 300, body: null,
  arrayBuffer: async () => Buffer.from(JSON.stringify(data)), headers: { get: () => null } });

test('locked Cloud API refuses sends and creation calls', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloudapi-license-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const c = createCloudApi({ fetch: async () => json(200, {}), safeStorage: storage, dir, server: 'https://relay.test' });
  c.setLocked(true);
  return Promise.all(['broadcastCreate', 'broadcastResume', 'templateCreate', 'reply'].map(async method => {
    assert.equal((await c.call(method, {})).code, 'licence_locked');
  })).then(() => c.stop());
});

test('a Cloud API run stays running while locked and sends each recipient once after unlock', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cloudapi-license-run-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = createCloudStore(dir, storage); store.setWritable(true);
  store.saveAccount({ token: 'token', phoneNumberId: '123456', wabaId: '234567', id: 'saved' });
  const state = store.state(); state.optins['919876543210'] = true; state.optins['919876543211'] = true; store.saveState(state);
  store.snapshot('run-locked', { id: 'run-locked', name: 'Run', templateName: 'hello', template: { name: 'hello', language: 'en', components: [] },
    params: [], recipients: [{ number: '919876543210' }, { number: '919876543211' }], createdAt: Date.now(), clientId: 'client-locked' });
  store.journal('run-locked', { type: 'run', state: 'paused', reason: 'test' });
  let startedResolve, finishResolve; const started = new Promise(r => { startedResolve = r; });
  const finish = new Promise(r => { finishResolve = r; }); const requests = [];
  const c = createCloudApi({ fetch: async url => {
    if (String(url).endsWith('/messages')) {
      requests.push(String(url)); if (requests.length === 1) { startedResolve(); await finish; }
      return json(200, { messages: [{ id: 'wamid-' + requests.length }] });
    }
    return json(200, {});
  }, safeStorage: storage, dir, server: 'https://relay.test', wait: async () => {} });
  assert.equal(c.start(), true); c.setLocked(true);
  assert.equal((await c.call('broadcastResume', { id: 'run-locked' })).code, 'licence_locked');
  c.setLocked(false); await c.call('broadcastResume', { id: 'run-locked' });
  await Promise.race([started, new Promise((_, reject) => setTimeout(() => reject(new Error('broadcast did not start')), 1000))]);
  c.setLocked(true); finishResolve();
  for (let i = 0; i < 30; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(requests.length, 1);
  const paused = await c.call('broadcasts'); assert.equal(paused.broadcasts[0].state, 'running');
  c.setLocked(false);
  for (let i = 0; i < 60 && requests.length < 2; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(requests.length, 2);
  for (let i = 0; i < 20; i++) await new Promise(r => setTimeout(r, 5));
  assert.equal(requests.length, 2);
  const run = await c.call('broadcast', { id: 'run-locked' });
  assert.equal(run.state, 'complete'); assert.equal(run.counts.accepted, 2);
  c.stop();
});
