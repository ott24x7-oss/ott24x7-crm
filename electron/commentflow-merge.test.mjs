import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const CF = require('../renderer/commentflow.js');
const remote = (id, phone, extra = {}) => ({ id, phone, name: `Remote ${id}`, igUsername: '', stage: 'new', status: 'open', consentAt: '2026-01-01', updatedAt: '2026-01-02', optedOut: false, ...extra });
const state = { deleted: [] };
test('normalises supported phone formats and merges repeated ids and phones', () => {
  assert.equal(CF.phone('09876543210'), '919876543210'); assert.equal(CF.phone('00919876543210'), '919876543210');
  let r = CF.mergePage([], [remote('a', '9876543210'), remote('a', '919876543210'), remote('b', '919876543210')], state, () => 1);
  assert.equal(r.leads.length, 1); assert.equal(r.leads[0].cf.id, 'b'); assert.equal(r.leads[0].number, '919876543210');
});
test('preserves local edits, fills late phone and keeps local work on phone collision', () => {
  const local = [{ id: 'work', number: '919876543210', name: 'My customer', notes: 'keep', status: 'proposal', source: 'chat', logs: [{ text: 'x' }] }];
  let r = CF.mergePage(local, [remote('cf1', null), remote('cf1', '919876543210', { name: 'New remote name' })], state, () => 2);
  assert.equal(r.leads.length, 1); assert.equal(r.leads[0].name, 'My customer'); assert.equal(r.leads[0].notes, 'keep'); assert.equal(r.leads[0].status, 'proposal'); assert.equal(r.leads[0].cf.id, 'cf1');
  const later = CF.mergePage([], [remote('cf2', null)], state, () => 2).leads;
  const filled = CF.mergePage(later, [remote('cf2', '919999999999')], state, () => 3).leads;
  assert.equal(filled[0].number, '919999999999');
});
test('same page phone duplicate produces one lead; deleted local ids stay deleted', () => {
  const s = { deleted: ['gone'] }; const r = CF.mergePage([], [remote('one', '919000000001'), remote('two', '919000000001'), remote('gone', '919000000002')], s, () => 4);
  assert.equal(r.leads.length, 1); assert.equal(r.leads[0].cf.id, 'two');
});
test('remote consent, lost status and completed full reconciliation', () => {
  const r = CF.mergePage([], [remote('a', '919000000001', { consentAt: '', status: 'lost' }), remote('b', null)], state, () => 5);
  assert.equal(r.leads[0].number, ''); assert.equal(r.leads[1].cf.status, 'lost');
  const done = CF.reconcileFull(r.leads, ['a']); assert.equal(done.find(x => x.cf.id === 'b').cf.gone, true);
  assert.equal(done.find(x => x.cf.id === 'a').cf.gone, false);
});
test('large merge is linear enough for 5000 rows', () => {
  const rows = Array.from({ length: 5000 }, (_, i) => remote('bulk-' + i, String(919000000000 + i)));
  const start = Date.now(); const r = CF.mergePage([], rows, state, () => 6); assert.equal(r.leads.length, 5000); assert.ok(Date.now() - start < 5000);
});
function engineFixture(pages, options = {}) {
  let leads = options.leads || [], state = { connectionId: 'c1', cursor: '', fullCursor: '', fullStartedAt: 0, fullSeen: [], lastFullAt: 0, deleted: [] };
  let calls = 0;
  const engine = CF.createSyncEngine({ status: async () => ({ connected: true, connectionId: options.connectionId || 'c1' }),
    page: async q => { calls++; return pages(q, calls); }, getState: () => ({ ...state, fullSeen: [...state.fullSeen] }), setState: x => { state = { ...x }; },
    getLeads: () => leads, setLeads: x => { leads = x; }, wait: async () => {}, maxPages: 500, ...options.io });
  return { engine, get leads() { return leads; }, get state() { return state; }, calls: () => calls };
}
test('completed full sync marks absent records; partial full sync preserves all', async () => {
  const old = CF.mergePage([], [remote('old', '919000000001')], state).leads;
  const good = engineFixture(() => ({ ok: true, data: [], nextCursor: '', hasMore: false }), { leads: old });
  assert.equal((await good.engine.run()).full, true); assert.equal(good.leads[0].cf.gone, true);
  const bad = engineFixture((_q, n) => n === 1 ? ({ ok: true, data: [remote('new', '919000000002')], nextCursor: 'p2', hasMore: true }) : ({ ok: false, code: 'offline' }), { leads: old });
  assert.equal((await bad.engine.run()).code, 'offline'); assert.equal(bad.leads.some(x => x.cf.id === 'old'), true); assert.notEqual(bad.leads.find(x => x.cf.id === 'old').cf.gone, true);
});
test('full pages persist the final nextCursor for the next incremental run', async () => {
  const f = engineFixture(() => ({ ok: true, data: [], nextCursor: 'high-water', hasMore: false }));
  assert.equal((await f.engine.run()).ok, true); assert.equal(f.state.cursor, 'high-water');
});
test('cursor follows durable page storage and retries a page safely after a cursor-save crash', async () => {
  let leads = [], state = { connectionId: 'c1', cursor: '', lastFullAt: 1, fullCursor: '', fullStartedAt: 0, fullSeen: [] }, saved = false;
  const io = { status: async () => ({ connected: true, connectionId: 'c1' }), page: async () => ({ ok: true, data: [remote('id', '919000000001')], nextCursor: 'next', hasMore: false }), getState: () => ({ ...state }), setState: x => { if (!saved && leads.length && x.fullCursor === 'next') { saved = true; throw new Error('simulated crash'); } state = { ...x }; }, getLeads: () => leads, setLeads: x => { leads = x; }, wait: async () => {} };
  const first = CF.createSyncEngine(io); await assert.rejects(first.run(), /simulated crash/); assert.equal(leads.length, 1); assert.equal(state.cursor, '');
  const second = CF.createSyncEngine(io); assert.equal((await second.run()).ok, true); assert.equal(leads.length, 1); assert.equal(state.lastFullAt > 0, true);
});
test('one run at a time, disconnect invalidates a page, and connection changes force full sync', async () => {
  let unblock, entered; const waitPage = new Promise(r => { unblock = r; }), gotPage = new Promise(r => { entered = r; });
  const f = engineFixture(async () => { entered(); await waitPage; return { ok: true, data: [], nextCursor: '', hasMore: false }; });
  const running = f.engine.run(); await gotPage; assert.equal((await f.engine.run()).code, 'busy'); f.engine.cancel(); unblock(); assert.equal((await running).code, 'cancelled');
  const changed = engineFixture(() => ({ ok: true, data: [], nextCursor: '', hasMore: false }), { state: { connectionId: 'old', lastFullAt: Date.now() }, connectionId: 'new' });
  assert.equal((await changed.engine.run()).full, true); assert.equal(changed.state.connectionId, 'new');
});
test('sync engine does not call any send or sequence hooks', async () => {
  let sends = 0, sequences = 0;
  const f = engineFixture(() => ({ ok: true, data: [remote('quiet', null)], nextCursor: '', hasMore: false }), { io: { send: () => sends++, startSequence: () => sequences++ } });
  await f.engine.run(); assert.equal(sends, 0); assert.equal(sequences, 0);
});
test('foreign 10-digit numbers are never turned into Indian ones', () => {
  const r = CF.mergePage([{ id: 'in', number: '916591234567', name: 'Indian', source: 'chat' }], [remote('sg', '6591234567')], state, () => 1);
  assert.equal(r.leads.length, 2); assert.equal(r.leads.find(x => x.cf?.id === 'sg').number, '6591234567');
  assert.deepEqual(CF.audienceItems(r.leads, []).map(x => x.jid), ['6591234567@c.us']);
});
test('a late phone that belongs to another lead keeps notes, logs and follow-up of both', () => {
  const start = CF.mergePage([], [remote('late', null)], state, () => 1).leads;
  Object.assign(start[0], { notes: 'asked for price', logs: [{ ts: 5, text: 'b' }], seqId: 's', seqActive: true, seqStep: 1, seqNextTs: 9 });
  const other = { id: 'L1', number: '919876543210', name: 'Ravi', source: 'chat', status: 'proposal', notes: 'VIP', logs: [{ ts: 7, text: 'a' }] };
  const r = CF.mergePage([...start, other], [remote('late', '919876543210'), remote('late', '919876543210')], state, () => 2);
  assert.equal(r.leads.length, 1); const l = r.leads[0];
  assert.equal(l.id, 'L1'); assert.equal(l.name, 'Ravi'); assert.equal(l.status, 'proposal');
  assert.match(l.notes, /VIP[\s\S]*asked for price/); assert.deepEqual(l.logs.map(x => x.text), ['a', 'b']); assert.equal(l.seqActive, true); assert.equal(l.seqId, 's');
  const plain = CF.mergePage([], [remote('x', null), remote('y', '919000000005')], state, () => 1).leads;
  const both = CF.mergePage(plain, [remote('x', '919000000005'), remote('z', '919000000005')], state, () => 2).leads;
  assert.equal(both.length, 1); assert.deepEqual(CF.cfIds(both[0]).sort(), ['x', 'y', 'z']);
});
test('a corrected CommentFlow number is followed, a number from anywhere else is not', () => {
  const l = CF.mergePage([], [remote('a', '919000000001')], state).leads;
  assert.equal(CF.mergePage(l, [remote('a', '919000000002')], state).leads[0].number, '919000000002');
  assert.equal(CF.mergePage([{ ...l[0], source: 'chat' }], [remote('a', '919000000002')], state).leads[0].number, '919000000001');
  assert.equal(CF.mergePage([{ ...l[0], seqActive: true }], [remote('a', '919000000002')], state).leads[0].number, '919000000001');
});
test('audience holds only consenting, reachable, wanted leads', () => {
  const leads = CF.mergePage([{ id: 'own', number: '919000000050', name: 'Mine', source: 'chat' }], [
    remote('ok', '919000000001'), remote('noconsent', '919000000002', { consentAt: '' }), remote('lost', '919000000003', { status: 'LOST' }),
    remote('out', '919000000004', { optedOut: true }), remote('nophone', null), remote('stopped', '919000000006'), remote('local', '919000000007')], state).leads;
  leads.find(x => x.cf?.id === 'local').status = 'lost';
  assert.deepEqual(CF.audienceItems(leads, [{ number: '9000000006', word: 'stop' }]).map(x => x.jid), ['919000000001@c.us']);
});
test('only unsent local STOPs of CommentFlow leads are uploaded', () => {
  const leads = CF.mergePage([{ id: 'own', number: '919000000050', source: 'chat' }], [remote('a', '919000000001'), remote('b', '919000000002'), remote('c', '919000000003', { optedOut: true }), remote('d', '919000000004')], state).leads;
  const list = [{ number: '919000000050', word: 'stop' }, { number: '9000000001', word: 'stop' }, { number: '919000000002', word: 'CommentFlow' }, { number: '919000000003', word: 'stop' }, { number: '919000000004', word: 'manual' }];
  assert.deepEqual(CF.optoutsToSend(leads, list, { sentOptouts: ['919000000004'] }), ['919000000001']);
  assert.deepEqual(CF.optoutsToSend(leads, [], {}), []);
});
test('work done while a page is loading is not undone by it', async () => {
  let leads = CF.mergePage([], [remote('a', '919000000001'), remote('b', '919000000002')], state).leads, s = { connectionId: 'c1', lastFullAt: Date.now(), cursor: 'x', deleted: [] };
  const e = CF.createSyncEngine({ status: async () => ({ connected: true, connectionId: 'c1' }), getState: () => ({ ...s }), setState: x => { s = x; }, getLeads: () => leads, setLeads: x => { leads = x; },
    page: async () => { leads = leads.filter(x => x.cf.id !== 'a').map(x => ({ ...x, notes: 'typed now' })); s = { ...s, deleted: ['a'] }; return { ok: true, data: [remote('a', '919000000001'), remote('b', '919000000002')], nextCursor: '', hasMore: false }; } });
  assert.equal((await e.run()).ok, true);
  assert.deepEqual(leads.map(x => [x.cf.id, x.notes]), [['b', 'typed now']]); assert.deepEqual(s.deleted, ['a']); assert.equal(s.cursor, 'x', 'an empty last cursor keeps the old one');
});
test('interrupted full sync resumes where it stopped and does not mark stored leads as removed', async () => {
  const seen = []; let fail = true;
  const f = engineFixture(q => { seen.push(q.cursor); if (!q.cursor) return { ok: true, data: [remote('p1', '919000000001')], nextCursor: 'c2', hasMore: true }; if (fail) return { ok: false, code: 'server' }; return { ok: true, data: [remote('p2', '919000000002')], nextCursor: 'c3', hasMore: false }; });
  assert.equal((await f.engine.run()).code, 'server'); fail = false; assert.equal((await f.engine.run()).ok, true);
  assert.deepEqual(seen, ['', 'c2', 'c2']); assert.equal(f.leads.some(x => x.cf.gone), false); assert.equal(f.state.cursor, 'c3');
});
