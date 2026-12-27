'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const core = require('./cloudapi-core.js');
const { createCloudStore } = require('./cloudapi-store.js');
const { createCloudLock } = require('./cloudapi-lock.js');
const runCore = require('./cloudapi-runs.js');
const inboxCore = require('./cloudapi-inbox.js');

const GRAPH = 'https://graph.facebook.com/v26.0';
const MAX = 5 * 1024 * 1024;
const RATE_WAIT = [5000, 30000, 120000, 600000];
async function readLimited(res, max = MAX) {
  if (!res.body?.getReader) { const b = Buffer.from(await res.arrayBuffer()); return b.length <= max ? b : null; }
  const rd = res.body.getReader(), parts = []; let size = 0;
  while (true) { const x = await rd.read(); if (x.done) break; size += x.value.byteLength; if (size > max) { try { await rd.cancel();
     } catch {} return null; } parts.push(Buffer.from(x.value)); }
  return Buffer.concat(parts, size);
}
const safeResult = (code, extra = {}) => ({ ok: false, code, ...extra });

function createCloudApi({ fetch: fetchFn = global.fetch, safeStorage, dir, getLicence = () => ({}), server, isPackaged = false, now = Date.now,
   wait = ms => new Promise(r => setTimeout(r, ms)), emit = () => {}, pickFile = async () => null, graphUrl,
   isOnline = () => true } = {}) {
  const store = createCloudStore(dir, safeStorage);
  store.setWritable(false);
  let batchingWebhookWrites = false;
  let pendingMessageFlush = false;
  const pendingJournalFlush = new Set();
  let timer = null, lockTimer = null, busy = false, started = false, lastUiCall = 0, lastSend = 0, lastEmit = {}, lockOwner = crypto.randomUUID();
  let optoutsPushed = false, stopped = false, relayMoved = false, lastPullAt = 0, lastError = '', relayInfo = {}, lockHeld = false;
  let licLocked = false;
  let sessionOptouts = { list: [], words: [], on: false };
  let sharedOptoutSet = new Set();
  let sharedStopNumbers = new Set();
  const baseGraph = (() => { if (!isPackaged && graphUrl) { try { const u = new URL(graphUrl); if (['http:',
     'https:'].includes(u.protocol) && ['localhost', '127.0.0.1'].includes(u.hostname)) return u.origin + '/v26.0'; } catch {} } return GRAPH; })();
  const relayBase = String(server || '').replace(/\/$/, '');
  const account = () => store.account();
  const state = () => store.state();
  function assertOwner() {
    if (!lockHeld || !lock.verify()) throw new Error('other_window');
  }
  const save = s => {
    assertOwner();
    store.saveState(s);
  };
  function writeMessage(row, durable = true) {
    assertOwner();
    store.message(row, durable && !batchingWebhookWrites);
    if (durable && batchingWebhookWrites) pendingMessageFlush = true;
  }
  function writeJournal(id, row, durable = false) {
    assertOwner();
    store.journal(id, row, durable && !batchingWebhookWrites);
    if (durable && batchingWebhookWrites) pendingJournalFlush.add(id);
  }
  function flushWebhookWrites() {
    assertOwner();
    for (const id of pendingJournalFlush) store.flushJournal(id);
    pendingJournalFlush.clear();
    if (pendingMessageFlush) store.flushMessages();
    pendingMessageFlush = false;
  }
  function writeSnapshot(id, row) {
    assertOwner();
    store.snapshot(id, row);
  }
  function saveAccount(data) {
    assertOwner();
    store.saveAccount(data);
  }
  function removeAccount() {
    assertOwner();
    store.removeAccount();
  }
  const emitTimers = {};
  const ping = what => {
    const t = now();
    if (t - (lastEmit[what] || 0) >= 500) {
      lastEmit[what] = t;
      try { emit({ type: 'changed', what }); } catch {}
      return;
    }
    if (emitTimers[what]) return;
    const timerId = setTimeout(() => {
      delete emitTimers[what];
      lastEmit[what] = now();
      try { emit({ type: 'changed', what }); } catch {}
    }, Math.max(1, 500 - (t - (lastEmit[what] || 0))));
    timerId.unref?.();
    emitTimers[what] = timerId;
  };
  const lic = () => { const x = getLicence() || {}; return { key: String(x.key || ''), deviceId: String(x.deviceId || '') }; };
  function graphPath(p) { return baseGraph + (String(p).startsWith('/') ? p : '/' + p); }
  async function request(url, { method = 'GET', token, body, query = '' } = {}) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetchFn(url + query, { method, redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: ctl.signal,
        headers: { Accept: 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}),
           ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
      const b = await readLimited(r); if (!b) return { ok: false, code: 'bad_response' };
      let j; try { j = JSON.parse(b.toString('utf8')); } catch { return { ok: false, code: 'bad_response' }; }
      return { ok: r.ok, status: r.status, data: j, ...(r.ok ? {} : { metaCode: Number(j?.error?.code) || undefined }) };
    } catch (e) {
      const code = String(e?.cause?.code || e?.code || '');
      const message = String(e?.message || '');
      const knownOffline = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'net::ERR_NAME_NOT_RESOLVED',
        'net::ERR_CONNECTION_REFUSED', 'net::ERR_PROXY_CONNECTION_FAILED'];
      const maybeOffline = ['net::ERR_INTERNET_DISCONNECTED', 'ERR_ADDRESS_UNREACHABLE', 'ERR_NETWORK_CHANGED',
        'ENETUNREACH', 'EHOSTUNREACH'];
      if (ctl.signal.aborted) return { ok: false, code: 'timeout' };
      if (knownOffline.some(x => code === x || message.includes(x))) return { ok: false, code: 'offline' };
      if (maybeOffline.some(x => code === x || message.includes(x))) return { ok: false, code: 'offline_uncertain' };
      return { ok: false, code: 'uncertain' };
    }
    finally { clearTimeout(t); }
  }
  async function graph(p, opts = {}) { const a = account(); return request(graphPath(p), { ...opts, token: opts.token || a?.token }); }
  async function relay(route, body = {}) {
    if (!relayBase) return { ok: false, code: 'relay_unavailable' };
    const l = lic();
    if (!l.key || !l.deviceId) return { ok: false, code: 'unauthorized' };
    const r = await request(relayBase + '/api/cloudapi/' + route, { method: 'POST', body: { ...body, key: l.key, deviceId: l.deviceId } });
    if (r.status === 401) return { ok: false, code: 'unauthorized' };
    if (r.status === 404) return { ok: false, code: 'relay_unavailable' };
    if (!r.ok) return { ok: false, code: r.code || 'server' };
    return { ok: true, data: r.data || {} };
  }
  function loadRuns(recover = false) {
    const runs = new Map();
    for (const id of store.broadcastIds()) {
      const snap = store.readSnapshot(id); if (!snap) continue;
      const run = { ...snap, rows: new Map(), state: 'queued_run', reason: '' };
      for (const e of store.lines(path.join(dir, 'broadcasts', id + '.jsonl'))) {
        if (e.type === 'run') { run.state = e.state; run.reason = e.reason || ''; run.code = e.code; }
        else if (e.index >= 0 && e.index < run.recipients.length) run.rows.set(e.index, { ...(run.rows.get(e.index) || {}), ...e });
      }
      for (const [i, row] of run.rows) if (recover && row.status === 'submitting') {
        const recovered = { ...row, status: 'unconfirmed', ts: now(), reason: 'app_closed' };
        writeJournal(id, recovered, true);
        run.rows.set(i, recovered);
      }
      run.unknownInRow = 0;
      for (let i = 0; i < run.recipients.length; i++) {
        if (run.rows.get(i)?.status === 'unconfirmed') run.unknownInRow++;
        else run.unknownInRow = 0;
      }
      if (recover && ['running', 'queued_run'].includes(run.state)) {
        writeJournal(id, { type: 'run', state: 'paused', reason: 'app_closed', ts: now() }, true);
        run.state = 'paused';
        run.reason = 'app_closed';
      }
      runs.set(id, run);
    }
    return runs;
  }
  let runs = new Map();
  let processedEvents = new Set();
  let callbackRows = new Map();
  let wamidRows = new Map();
  let numberRows = new Map();
  let userContact = new Map();
  let readRunsStamp = '';
  function indexRun(run) {
    for (const [index, row] of run.rows) indexRow(run, index, row);
    for (let index = 0; index < run.recipients.length; index++) {
      const recipient = run.recipients[index];
      for (const key of [recipient.number, recipient.userId ? 'u:' + recipient.userId : ''].filter(Boolean)) {
        if (!numberRows.has(key)) numberRows.set(key, new Set());
        numberRows.get(key).add(`${run.id}:${index}`);
      }
    }
  }
  function indexRow(run, index, row) {
    if (row.callback) callbackRows.set(String(row.callback), { run, index });
    if (row.wamid) wamidRows.set(String(row.wamid), { run, index });
  }
  function reloadOwnedData() {
    store.reload();
    runs = loadRuns(true);
    processedEvents = new Set(store.lines(path.join(dir, 'messages.jsonl')).map(x => String(x.eventId || '')).filter(Boolean));
    callbackRows = new Map();
    wamidRows = new Map();
    numberRows = new Map();
    userContact = new Map();
    for (const [key, contact] of Object.entries(state().contacts || {})) {
      if (!key.startsWith('u:') && contact.userId) userContact.set(String(contact.userId), key);
    }
    for (const run of runs.values()) indexRun(run);
    readRunsStamp = '';
  }
  function diskRunsStamp() {
    const parts = [];
    for (const id of store.broadcastIds()) {
      for (const suffix of ['.json', '.jsonl']) {
        const file = path.join(dir, 'broadcasts', id + suffix);
        try {
          const stat = fs.statSync(file);
          parts.push(`${id}${suffix}:${stat.mtimeMs}:${stat.size}`);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          parts.push(`${id}${suffix}:missing`);
        }
      }
    }
    return parts.join('|');
  }
  function ensureRunsRead() {
    if (lockHeld) return;
    const stamp = diskRunsStamp();
    if (stamp === readRunsStamp) return;
    runs = loadRuns(false);
    callbackRows = new Map();
    wamidRows = new Map();
    numberRows = new Map();
    for (const run of runs.values()) indexRun(run);
    readRunsStamp = stamp;
  }
  function loseLock() {
    lockHeld = false;
    store.setWritable(false);
    for (const run of runs.values()) {
      if (run.state === 'running') {
        run.state = 'paused';
        run.reason = 'other_window';
      }
    }
  }
  const lock = createCloudLock({ dir, owner: lockOwner, now, stopped: () => stopped,
    onAcquire: regained => {
      lockHeld = true;
      store.setWritable(true);
      if (regained) {
        reloadOwnedData();
        relayMoved = false;
        if (started) schedulePoll(0);
      }
    },
    onLose: loseLock,
  });
  const ownLock = () => lock.acquire();
  const refreshLock = () => lock.refresh();
  const changing = new Set(['connect', 'subscribe', 'health', 'disconnect', 'templatesRefresh', 'templateCreate', 'optinAdd', 'optinRemove',
     'ratesSet', 'broadcastCreate', 'broadcastPause', 'broadcastResume', 'broadcastCancel', 'markRead', 'reply']);
  function blocked(method) {
    if (!changing.has(method) || !connected()) return null;
    const held = lockHeld ? refreshLock() : ownLock();
    return held ? null : safeResult('other_window');
  }
  function tokenSaved() { return !!account()?.token; }
  function connected() { return !!account(); }
  function fallbackName(value) {
    const text = typeof value === 'string' ? value : 'there';
    return text;
  }
  function validFallback(value) {
    return value === undefined || (typeof value === 'string' && value.length <= 40);
  }
  function releaseLock() {
    lock.release();
  }
  function broadcastSummary() {
    ensureRunsRead();
    const run = [...runs.values()].find(item => item.state === 'running' || item.state === 'queued_run');
    return run ? { id: run.id, name: run.name, state: run.state } : null;
  }
  function status() {
    const a = account(), s = state();
    const total = Object.values(s.unread || {}).reduce((n, x) => n + Number(x || 0), 0);
    return { ok: true, connected: !!a && !relayMoved, tokenSaved: !!a?.token, accountUnreadable: store.accountUnreadable(), phoneNumberId: a?.phoneNumberId || '', wabaId: a?.wabaId || '',
       displayNumber: s.displayNumber || '', verifiedName: s.verifiedName || '', webhookUrl: relayInfo.webhookUrl || '',
       verifyToken: relayInfo.verifiedAt ? '' : (relayInfo.verifyToken || ''), verifiedAt: relayInfo.verifiedAt || '',
       lastEventAt: relayInfo.lastEventAt || '', lastPullAt, lastError, lockOwner: !!lockHeld, unread: total, running: broadcastSummary() };
  }
  async function phoneList(waba, token) {
    const all = []; let after = '', seen = new Set();
    for (let i = 0; i < 100; i++) {
      const q = new URLSearchParams({ fields: 'id,display_phone_number,verified_name' }); if (after) q.set('after', after);
      const r = await request(graphPath('/' + waba + '/phone_numbers'), { token, query: '?' + q });
      if (!r.ok) return r;
      all.push(...(Array.isArray(r.data?.data) ? r.data.data : []));
      const next = r.data?.paging?.cursors?.after; if (!next || seen.has(next)) break; seen.add(next); after = next;
    }
    return { ok: true, data: all };
  }
  async function connect(args = {}) {
    const phoneNumberId = String(args.phoneNumberId || ''), wabaId = String(args.wabaId || ''), prev = account();
    if (!core.validId(phoneNumberId) || !core.validId(wabaId)) return safeResult('bad_format');
    const token = String(args.token || ''), appSecret = String(args.appSecret || '');
    if ((token && (token.length > 4096 || /\s/.test(token)))
        || (appSecret && !/^\S{16,256}$/.test(appSecret))) return safeResult('bad_format');
    const useToken = token || (prev?.phoneNumberId === phoneNumberId && prev?.wabaId === wabaId ? prev.token : '');
    if (!useToken) return safeResult('bad_format');
    const sameIds = prev?.phoneNumberId === phoneNumberId && prev?.wabaId === wabaId;
    if (!appSecret && !(sameIds && prev?.appSecretSet)) return safeResult('bad_format');
    if (!safeStorage?.isEncryptionAvailable?.()) return safeResult('no_secure_storage');
    if (broadcastSummary() && (prev?.phoneNumberId !== phoneNumberId || prev?.wabaId !== wabaId)) return safeResult('broadcast_running');
    const list = await phoneList(wabaId, useToken); if (!list.ok) return safeResult(list.code || 'meta_error',
       list.metaCode ? { metaCode: list.metaCode } : {});
    const found = list.data.find(x => String(x.id) === phoneNumberId); if (!found) return safeResult('number_not_in_waba');
    if (!ownLock()) return safeResult('other_window');
    const rr = await relay('connect', { phoneNumberId, wabaId, ...(appSecret ? { appSecret } : {}) });
    if (!rr.ok) {
      if (!prev) releaseLock();
      return rr;
    }
    const data = { token: useToken, phoneNumberId, wabaId, appSecretSet: !!(appSecret || (sameIds && prev?.appSecretSet)),
      connectedAt: now(), id: prev?.id || crypto.randomUUID() };
    try { saveAccount(data); const s = state(); s.displayNumber = String(found.display_phone_number || '');
       s.verifiedName = String(found.verified_name || ''); save(s); relayInfo = rr.data; relayMoved = false; }
    catch (error) { return safeResult(error?.message === 'other_window' ? 'other_window' : 'no_secure_storage'); }
    start(); ping('status'); return { ok: true, connected: true, phoneNumberId, wabaId };
  }
  async function subscribe() { const a = account(); if (!a) return safeResult('not_connected');
     const r = await graph('/' + a.wabaId + '/subscribed_apps', { method: 'POST', body: {} });
     return r.ok ? { ok: true } : safeResult(r.code || 'meta_error', r.metaCode ? { metaCode: r.metaCode } : {}); }
  async function templatesRefresh() {
    const a = account(); if (!a) return safeResult('not_connected'); let after = '', seen = new Set(), rows = [];
    for (let i = 0; i < 100; i++) {
      const q = new URLSearchParams({ fields: 'id,name,status,category,language,components,rejected_reason,parameter_format,quality_score',
         limit: '100' }); if (after) q.set('after', after);
      const r = await graph('/' + a.wabaId + '/message_templates', { query: '?' + q }); if (!r.ok) return safeResult(r.code || 'meta_error',
         r.metaCode ? { metaCode: r.metaCode } : {});
      rows.push(...(r.data?.data || [])); const n = r.data?.paging?.cursors?.after; if (!n || seen.has(n)) break; seen.add(n); after = n;
    }
    const mapped = rows.map(t => ({ id: String(t.id || ''), name: String(t.name || ''), status: String(t.status || ''),
       category: String(t.category || ''), language: String(t.language || ''), components: Array.isArray(t.components) ? t.components : [],
       rejected_reason: String(t.rejected_reason || ''), parameter_format: t.parameter_format,
       quality_score: t.quality_score, ...core.templateSendability(t) }));
    const s = state(); s.templates = mapped; save(s); ping('templates'); return { ok: true, templates: mapped };
  }
  function templates() { return { ok: true, templates: state().templates || [] }; }
  async function templateCreate(args = {}) {
    const a = account(); if (!a) return safeResult('not_connected'); const v = core.templatePayload(args); if (v.errors) return { ok: false,
       code: 'validation', errors: v.errors };
    const r = await graph('/' + a.wabaId + '/message_templates', { method: 'POST', body: v.payload });
    return r.ok ? { ok: true, id: String(r.data?.id || ''), status: String(r.data?.status || '') } : safeResult(r.code || 'meta_error',
       r.metaCode ? { metaCode: r.metaCode } : {});
  }
  function rates() { return { ok: true, rates: state().rates }; }
  function ratesSet(args = {}) {
    const x = args.rates || args;
    if (!x || typeof x !== 'object' || !x.byPrefix) return safeResult('bad_format');
    const previous = state().rates;
    const gst = x.gst === undefined ? Number(previous.gst) : Number(x.gst);
    const currency = String(x.currency || previous.currency || 'INR');
    const badRate = Object.keys(x.byPrefix).some(p => !/^\d{1,6}$/.test(p)
      || Object.values(x.byPrefix[p] || {}).some(v => !Number.isFinite(v) || v < 0 || v > 1000));
    if (badRate || !Number.isFinite(gst) || gst < 0 || gst > 100 || !/^[A-Z]{3}$/.test(currency)) return safeResult('bad_format');
    const s = state(); s.rates = { asOf: String(x.asOf || previous.asOf || ''), currency, gst,
       byPrefix: x.byPrefix }; save(s); return { ok: true, rates: s.rates };
  }
  function audiencePreview(template, params, audience, nameFallback = 'there') {
    const s = state(), seen = new Set(), eligible = [], excluded = { invalid: 0, duplicate: 0, no_optin: 0, opted_out: 0 };
    const optins = s.optins || {}, shared = sharedOptoutSet;
    const localStops = s.localMarketingStops || {};
    const marketing = String(template?.category || '').toLowerCase() === 'marketing';
    for (const person of audience || []) {
      const n = core.phone(person.number); if (!n) { excluded.invalid++; continue; }
      if (seen.has(n)) { excluded.duplicate++; continue; } seen.add(n);
      const userId = String(person.userId || s.contacts?.[n]?.userId || '');
      if (shared.has(core.tail(n)) || (marketing && Object.hasOwn(localStops, n))
          || stopBlocks(s.stops?.[n]) || (userId && stopBlocks(s.stops?.['u:' + userId]))) {
        excluded.opted_out++;
        continue;
      }
      if (!optins[n]) { excluded.no_optin++; continue; }
      eligible.push({ number: n, name: core.clean(person.name, 100), userId });
    }
    const cat = template?.category?.toLowerCase() || 'marketing', estimate = core.rateEstimate(eligible.map(x => x.number), cat, s.rates);
    const sample = eligible.slice(0, 3).map(p => ({ number: p.number, name: p.name,
       text: core.renderText(template?.components?.find(c => c.type === 'BODY')?.text, params, p, nameFallback,
         template?.parameter_format) }));
    return { eligible: eligible.length, excluded, sample, estimate, recipients: eligible };
  }
  function templateBy(name, language) { return (state().templates || []).find(t => t.name === name && t.language === language); }
  function preview(args = {}) {
    if (!Array.isArray(args.audience) || args.audience.length > 100000) return safeResult('bad_format');
    if (!validFallback(args.nameFallback)) return safeResult('bad_format');
    const t = templateBy(args.templateName, args.language); if (!t) return safeResult('template_not_found');
    const body = t.components?.find(c => c.type === 'BODY')?.text || '';
    const invalid = core.validateParams(body, args.params, args.audience, fallbackName(args.nameFallback), t.parameter_format);
    if (invalid) return safeResult(invalid.code, { fields: invalid.fields });
    const p = audiencePreview(t, args.params, args.audience, fallbackName(args.nameFallback));
    delete p.recipients;
    return { ok: true, ...p };
  }
  function journalRun(run, stateName, reason = '', code) {
    const event = { type: 'run', state: stateName, reason, ...(code ? { code } : {}), ts: now() };
    writeJournal(run.id, event, stateName === 'paused' && reason === 'app_closed');
    run.state = stateName;
    run.reason = reason;
    run.code = code;
    ping('broadcast');
  }
  function rowStatus(run, i, status, extra = {}) {
    const old = run.rows.get(i) || { index: i };
    const next = forwardStatus(old, status, extra);
    if (!next) return old;
    const durable = status === 'submitting' || extra.durable === true;
    delete next.durable;
    writeJournal(run.id, next, durable);
    run.rows.set(i, next);
    indexRow(run, i, next);
    if (status === 'unconfirmed' && old.status !== 'unconfirmed') run.unknownInRow = (run.unknownInRow || 0) + 1;
    else if (status !== 'submitting' && status !== 'unconfirmed') run.unknownInRow = 0;
    ping('broadcast');
    return next;
  }
  function forwardStatus(old, status, extra = {}) {
    return runCore.forwardStatus(old, status, extra, now());
  }
  function shouldSkip(run, p) {
    const s = state(), n = p.number, id = p.userId || s.contacts?.[p.number]?.userId || '';
    if (!s.optins?.[n]) return 'no_optin';
    const marketing = String(run.template?.category || '').toLowerCase() === 'marketing';
    if (sharedOptoutSet.has(core.tail(n)) || (marketing && s.localMarketingStops?.[n])
        || stopBlocks(s.stops?.[n]) || (id && stopBlocks(s.stops?.['u:' + id]))) return 'opted_out';
    return '';
  }
  function stopBlocks(record) {
    return !!record && !(record.number && (record.shared === true || sharedStopNumbers.has(core.tail(record.number))));
  }
  function methodUrl(id, token) { return graphPath('/' + id); }
  async function uploadMedia(run) {
    if (!run.media || !run.media.localId) return '';
    const saved = state().media?.[run.media.localId];
    if (saved?.metaId && saved.phoneNumberId === account()?.phoneNumberId && now() - saved.uploadedAt < 25 * 86400000) {
      run.media.metaId = saved.metaId;
      run.media.uploadedAt = saved.uploadedAt;
      return saved.metaId;
    }
    if (run.media.metaId && now() - run.media.uploadedAt < 25 * 86400000) return run.media.metaId;
    const media = saved;
    if (!media?.path) return '';
    if (stopped || !refreshLock()) return '';
    const a = account(), ctl = new AbortController(), timerId = setTimeout(() => ctl.abort(), 5 * 60 * 1000);
    try {
      const form = new FormData(); form.append('messaging_product', 'whatsapp');
      const mime = media.kind === 'image' ? (path.extname(media.name).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg')
        : media.kind === 'video' ? (path.extname(media.name).toLowerCase() === '.3gp' ? 'video/3gpp' : 'video/mp4') : 'application/pdf';
      form.append('type', mime);
      form.append('file', new Blob([fs.readFileSync(media.path)], { type: mime }), media.name);
      const res = await fetchFn(graphPath('/' + a.phoneNumberId + '/media'), {
        method: 'POST', redirect: 'manual', credentials: 'omit', signal: ctl.signal,
        headers: { Authorization: 'Bearer ' + a.token, Accept: 'application/json' }, body: form });
      const b = await readLimited(res); if (!res.ok || !b) return '';
      const j = JSON.parse(b.toString('utf8')), id = String(j.id || '');
      if (stopped || !lockHeld || !refreshLock()) return '';
      if (id) { media.metaId = id; media.phoneNumberId = a.phoneNumberId; media.uploadedAt = now(); run.media.metaId = id; run.media.uploadedAt = media.uploadedAt; const s = state();
         s.media[run.media.localId] = media; save(s); }
      return id;
    } catch { return ''; } finally { clearTimeout(timerId); }
  }
  function payloadFor(run, person, mediaId) {
    const t = run.template, params = run.params;
    const components = [];
    for (const c of t.components || []) {
      if (c.type === 'BODY') {
        const keys = core.variableKeys(c.text, t.parameter_format);
        const parameters = keys.map(key => ({
          type: 'text', text: core.parameterValue(params, key, person, run.nameFallback),
          ...(t.parameter_format === 'NAMED' ? { parameter_name: key } : {}),
        }));
        if (parameters.length) components.push({ type: 'body', parameters });
      }
      if (c.type === 'HEADER' && c.format !== 'TEXT' && mediaId) {
        const mediaType = c.format.toLowerCase();
        const mediaValue = { id: mediaId };
        if (c.format === 'DOCUMENT') mediaValue.filename = state().media?.[run.media?.localId]?.name || '';
        components.push({ type: 'header', parameters: [{ type: mediaType, [mediaType]: mediaValue }] });
      }
    }
    return { messaging_product: 'whatsapp', recipient_type: 'individual', to: person.number, type: 'template', template: { name: t.name,
       language: { code: t.language }, ...(components.length ? { components } : {}) } };
  }
  function appendMessage(row, durable = false) {
    writeMessage(row, durable);
    ping('chats');
  }
  function recordAcceptance(run, i, data) {
    const id = String(data?.messages?.[0]?.id || '');
    const current = run.rows.get(i);
    if (current?.status && current.status !== 'submitting') {
      if (id && !current.wamid) rowStatus(run, i, current.status, { wamid: id });
      return true;
    }
    if (id) {
      rowStatus(run, i, 'accepted', { wamid: id, sentAt: current?.sentAt || current?.ts || now() });
      appendMessage({ type: 'out', broadcastId: run.id, number: run.recipients[i].number,
        text: core.renderText(run.template?.components?.find(c => c.type === 'BODY')?.text, run.params,
          run.recipients[i], run.nameFallback, run.template?.parameter_format), wamid: id, ts: now() });
      return true;
    }
    return false;
  }
  async function sendOne(run, index, mediaId) {
    if (licLocked) return;
    const person = run.recipients[index];
    if (stopped || !refreshLock()) return;
    if (run.state !== 'running') return;
    if (!isOnline()) return journalRun(run, 'paused', 'offline');
    const skip = shouldSkip(run, person);
    if (skip) return rowStatus(run, index, 'skipped', { reason: skip });
    const callback = crypto.randomUUID();
    rowStatus(run, index, 'submitting', { callback, sentAt: now() });
    const sendingAccount = account();
    if (!sendingAccount) { run.state = 'paused'; run.reason = 'disconnected'; return; }
    const payload = payloadFor(run, person, mediaId);
    payload.biz_opaque_callback_data = callback;
    const result = await request(graphPath('/' + sendingAccount.phoneNumberId + '/messages'), {
      method: 'POST', token: sendingAccount.token, body: payload,
    });
    if (stopped || !lockHeld || !refreshLock()) return;
    await recordSendResult(run, index, person, callback, result);
  }
  async function recordSendResult(run, index, person, callback, result) {
    if (result.ok) {
      if (!recordAcceptance(run, index, result.data)) {
        rowStatus(run, index, 'unconfirmed', { callback, reason: 'missing_message_id' });
        if (run.unknownInRow >= 5) journalRun(run, 'paused', 'unconfirmed');
      } else run.unknownInRow = 0;
      run.rateHits = 0;
      return;
    }
    const code = Number(result.metaCode || result.data?.error?.code || 0);
    const certainlyOffline = result.code === 'offline' && !result.status;
    if (certainlyOffline) return pauseOffline(run, index);
    if (result.code === 'offline_uncertain') return pauseUncertainOffline(run, index, callback);
    if (result.status >= 400 && result.status < 500 && code) {
      await handleMetaSendError(run, index, person, code);
      return;
    }
    rowStatus(run, index, 'unconfirmed', { callback, reason: result.code || 'uncertain' });
    if (run.unknownInRow >= 5) journalRun(run, 'paused', 'unconfirmed');
  }
  function pauseOffline(run, index) {
    rowStatus(run, index, 'queued', { reason: 'offline' });
    journalRun(run, 'paused', 'offline');
  }
  function pauseUncertainOffline(run, index, callback) {
    rowStatus(run, index, 'unconfirmed', { callback, reason: 'offline' });
    journalRun(run, 'paused', 'offline');
  }
  async function handleMetaSendError(run, index, person, code) {
    if ([4, 80007, 130429, 131056].includes(code)) {
      rowStatus(run, index, 'queued', { reason: 'rate_limited', code });
      run.rateHits = (run.rateHits || 0) + 1;
      if (run.rateHits > RATE_WAIT.length) journalRun(run, 'paused', 'rate_limited', code);
      else await waitForRun(run, RATE_WAIT[run.rateHits - 1]);
      return;
    }
    if (code === 131050) {
      rowStatus(run, index, 'failed', { code });
      const s = state();
      s.localMarketingStops[person.number] = now();
      save(s);
      return;
    }
    if ([132000, 132005, 132007, 132012, 132018].includes(code)) {
      rowStatus(run, index, 'queued', { reason: 'template_error', code });
      journalRun(run, 'paused', 'template_error', code);
      return;
    }
    const accountError = code === 190 || code === 10 || (code >= 200 && code <= 299)
      || [368, 131031, 131042, 131045, 132001, 132015, 132016, 133010].includes(code);
    if (accountError) {
      rowStatus(run, index, 'queued', { reason: 'account_error', code });
      journalRun(run, 'paused', 'account_error', code);
      return;
    }
    rowStatus(run, index, 'failed', { code });
  }
  async function waitForRun(run, ms) {
    const until = now() + ms;
    while (!stopped && run.state === 'running' && now() < until) {
      let wake;
      const interrupted = new Promise(resolve => { wake = resolve; run.wake = resolve; });
      await Promise.race([wait(until - now()), interrupted]);
      if (run.wake === wake) run.wake = null;
    }
  }
  function wakeRun(run) {
    if (run.wake) run.wake();
    run.wake = null;
  }
  async function runBroadcasts() {
    if (licLocked || busy || !account() || relayMoved || !ownLock()) return;
    const all = [...runs.values()];
    const run = all.find(x => x.state === 'running') || all.find(x => x.state === 'queued_run');
    if (!run) return;
    if (run.state === 'queued_run' && [...runs.values()].some(x => x !== run && x.state === 'paused')) return;
    busy = true;
    try {
      if (run.state === 'queued_run') journalRun(run, 'running');
      const mediaId = run.media ? await uploadMedia(run) : '';
      if (run.media && !mediaId) { journalRun(run, 'paused', 'media_unavailable'); return; }
      for (let i = 0; i < run.recipients.length && run.state === 'running' && !stopped; i++) {
        if (licLocked) break;
        const status = run.rows.get(i)?.status;
        if (status && status !== 'queued') continue;
        const delay = Math.max(0, 100 - (now() - lastSend));
        if (delay) await waitForRun(run, delay);
        if (stopped || licLocked || run.state !== 'running') break;
        lastSend = now();
        await sendOne(run, i, mediaId);
        if (run.state === 'running' && run.rows.get(i)?.status === 'queued'
            && run.rows.get(i)?.reason === 'rate_limited') i--;
      }
      const done = [...Array(run.recipients.length).keys()].every(i => run.rows.get(i)?.status && run.rows.get(i).status !== 'queued');
      if (run.state === 'running' && done) journalRun(run, 'complete');
    } catch {
      if (!stopped && lockHeld && refreshLock() && run.state === 'running') {
        try { journalRun(run, 'paused', 'storage'); }
        catch { run.state = 'paused'; run.reason = 'storage'; }
      }
    } finally {
      busy = false;
      // Another broadcast may have been resumed while this one was still sending.
      const states = [...runs.values()].filter(x => x !== run).map(x => x.state);
      const next = run.state === 'running' || states.includes('running')
        || (!states.includes('paused') && [...states, run.state].includes('queued_run'));
      if (!stopped && !licLocked && next) {
        queueMicrotask(() => runBroadcasts().catch(() => {}));
      }
    }
  }
  const createsInFlight = new Map();
  async function refreshTemplateForCreate(name, language, wabaId) {
    const query = new URLSearchParams({ name: String(name || ''), limit: '100',
      fields: 'id,name,status,category,language,components,rejected_reason,parameter_format,quality_score' });
    const response = await graph('/' + wabaId + '/message_templates', { query: '?' + query });
    if (!response.ok) return { error: safeResult(response.code || 'meta_error',
      response.metaCode ? { metaCode: response.metaCode } : {}) };
    const raw = (response.data?.data || []).find(item => item.name === name && item.language === language);
    if (!raw) return { error: safeResult('template_not_found') };
    const template = {
      id: String(raw.id || ''),
      name: String(raw.name || ''),
      status: String(raw.status || ''),
      category: String(raw.category || ''),
      language: String(raw.language || ''),
      components: Array.isArray(raw.components) ? raw.components : [],
      rejected_reason: String(raw.rejected_reason || ''),
      parameter_format: raw.parameter_format,
      quality_score: raw.quality_score,
      ...core.templateSendability(raw),
    };
    const s = state();
    s.templates = (s.templates || []).map(item => item.id === template.id ? template : item);
    save(s);
    return { template };
  }
  function startBroadcast(args, template, preview, accountData) {
    const params = Array.isArray(args.params) ? args.params.map(value => String(value))
      : args.params && typeof args.params === 'object'
        ? Object.fromEntries(Object.entries(args.params).map(([key, value]) => [key, String(value)])) : [];
    const id = crypto.randomUUID();
    const snapshot = {
      id,
      name: core.clean(args.name, 100) || 'Broadcast',
      templateName: template.name,
      template: JSON.parse(JSON.stringify(template)),
      params,
      nameFallback: fallbackName(args.nameFallback),
      phoneNumberId: accountData.phoneNumberId,
      wabaId: accountData.wabaId,
      media: args.mediaId ? { localId: String(args.mediaId) } : null,
      recipients: preview.recipients,
      estimate: preview.estimate,
      rate: state().rates,
      createdAt: now(),
      clientId: String(args.clientId),
    };
    writeSnapshot(id, snapshot);
    const running = [...runs.values()].some(run => run.state === 'running');
    const run = { ...snapshot, rows: new Map(), state: running ? 'queued_run' : 'running', reason: '' };
    runs.set(id, run);
    indexRun(run);
    writeJournal(id, { type: 'run', state: run.state, ts: now() });
    runBroadcasts().catch(() => {});
    return { ok: true, id, state: run.state };
  }
  async function performBroadcastCreate(args = {}) {
    if (!args.clientId) return safeResult('bad_format');
    const prior = [...runs.values()].find(x => x.clientId === args.clientId);
    if (prior) return { ok: true, id: prior.id, state: prior.state, existing: true };
    if (!optoutsPushed) return safeResult('optouts_not_ready');
    if (!validFallback(args.nameFallback) || !Array.isArray(args.audience) || args.audience.length > 100000) {
      return safeResult('bad_format');
    }
    const template = templateBy(args.templateName, args.language); if (!template) return safeResult('template_not_found');
    if (!template.sendable) return safeResult('template_not_sendable');
    const bodyText = template.components?.find(c => c.type === 'BODY')?.text || '';
    const invalid = core.validateParams(bodyText, args.params, args.audience || [], fallbackName(args.nameFallback), template.parameter_format);
    if (invalid) return safeResult(invalid.code, { fields: invalid.fields });
    const aud = args.audience;
    const a = account();
    const refreshed = await refreshTemplateForCreate(args.templateName, args.language, a.wabaId);
    if (refreshed.error) return refreshed.error;
    const fresh = refreshed.template;
    const p = audiencePreview(fresh, args.params, aud, fallbackName(args.nameFallback)), conf = args.confirm || {};
    if (!p.eligible) return safeResult('nobody');
    if (!fresh.sendable || JSON.stringify(stripExamples(fresh.components)) !== JSON.stringify(stripExamples(template.components))) {
      const v = { ...p }; delete v.recipients; return { ok: false, code: 'changed', preview: v };
    }
    const mediaHeader = fresh.components.find(c => c.type === 'HEADER' && c.format !== 'TEXT');
    if (mediaHeader) {
      const media = state().media?.[String(args.mediaId || '')];
      if (!media || media.kind !== mediaHeader.format.toLowerCase()) return safeResult('media_required');
    }
    if (Number(conf.eligible) !== p.eligible || JSON.stringify(conf.total) !== JSON.stringify(p.estimate)) { const v = { ...p };
       delete v.recipients; return { ok: false, code: 'changed', preview: v }; }
    return startBroadcast(args, fresh, p, a);
  }
  function broadcastCreate(args = {}) {
    const clientId = String(args.clientId || '');
    if (!clientId) return Promise.resolve(safeResult('bad_format'));
    if (createsInFlight.has(clientId)) return createsInFlight.get(clientId);
    const task = performBroadcastCreate({ ...args, clientId });
    createsInFlight.set(clientId, task);
    task.finally(() => createsInFlight.delete(clientId)).catch(() => {});
    return task;
  }
  function stripExamples(components) {
    return JSON.parse(JSON.stringify(components || [])).map(component => {
      if (component.example) delete component.example;
      return component;
    });
  }
  function broadcasts() {
    ensureRunsRead();
    return { ok: true, broadcasts: [...runs.values()].map(r => ({ id: r.id, name: r.name, state: r.state,
      reason: r.reason, ...(r.code ? { code: r.code } : {}), createdAt: r.createdAt, counts: runCore.countRows(r) })) };
  }
  function broadcast(args = {}) {
    ensureRunsRead();
    const r = runs.get(String(args.id || '')); if (!r) return safeResult('not_found');
    const offset = Math.max(0, Number(args.offset) || 0), limit = Math.max(1, Math.min(200, Number(args.limit) || 100));
    const rows = [];
    let total = 0;
    for (let i = 0; i < r.recipients.length; i++) {
      const row = r.rows.get(i) || { index: i, status: 'queued' };
      if (args.filter && row.status !== args.filter && !(args.filter === 'replied' && row.replied)) continue;
      if (args.filter === 'replied' && !row.replied) continue;
      total++;
      if (total > offset && rows.length < limit) rows.push({ ...row, recipient: r.recipients[i] });
    }
    return { ok: true, id: r.id, state: r.state, reason: r.reason, ...(r.code ? { code: r.code } : {}),
      counts: runCore.countRows(r), rows, total, offset, limit };
  }
  function broadcastPause(args = {}) {
    const r = runs.get(String(args.id || ''));
    if (!r) return safeResult('not_found');
    if (!['running', 'queued_run'].includes(r.state)) return safeResult('bad_state');
    journalRun(r, 'paused', 'user');
    wakeRun(r);
    return { ok: true, id: r.id, state: r.state };
  }
  async function broadcastResume(args = {}) { const r = runs.get(String(args.id || '')); if (!r) return safeResult('not_found');
     if (!['paused', 'queued_run'].includes(r.state)) return safeResult('bad_state');
     if (r.phoneNumberId && (r.phoneNumberId !== account()?.phoneNumberId || r.wabaId !== account()?.wabaId)) return safeResult('other_number');
     if ([...runs.values()].some(x => x !== r && x.state === 'running')) {
       journalRun(r, 'queued_run');
       return { ok: true, id: r.id, state: r.state };
     }
     if (!ownLock()) return safeResult('other_window');
     r.unknownInRow = 0;
     journalRun(r, 'running');
     runBroadcasts().catch(() => {});
     return { ok: true, id: r.id, state: r.state };
  }
  function broadcastCancel(args = {}) {
    const r = runs.get(String(args.id || '')); if (!r) return safeResult('not_found');
    if (['complete', 'cancelled'].includes(r.state)) return safeResult('bad_state');
    journalRun(r, 'cancelled', 'user'); runBroadcasts().catch(() => {});
    wakeRun(r);
    return { ok: true, id: r.id, state: r.state };
  }
  function chatKey(e, s) {
    const n = core.waId(e.from || e.recipient || ''); const u = String(e.userId || '');
    if (n) {
      const old = s.contacts[n] || {};
      s.contacts[n] = { ...old, number: n, ...(u ? { userId: u } : {}),
        ...(e.name ? { name: core.clean(e.name, 100) } : {}),
        ...(e.username ? { username: core.clean(e.username, 100) } : {}) };
      if (u) {
        s.contacts['u:' + u] = s.contacts[n];
        userContact.set(u, n);
      }
      return n;
    }
    if (u) {
      const linked = userContact.get(u);
      const id = linked || 'u:' + u;
      const old = s.contacts[id] || {};
      s.contacts[id] = { ...old, userId: u, ...(e.name ? { name: core.clean(e.name, 100) } : {}),
        ...(e.username ? { username: core.clean(e.username, 100) } : {}) };
      if (linked) s.contacts['u:' + u] = s.contacts[id];
      return id;
    }
    return '';
  }
  function applyStatus(e) {
    const callback = String(e.callback || ''), wamid = String(e.id || ''), status = String(e.status || '').toLowerCase();
    const match = (callback && callbackRows.get(callback)) || (wamid && wamidRows.get(wamid));
    if (match && ['sent', 'delivered', 'read', 'failed'].includes(status)) {
      rowStatus(match.run, match.index, status, { wamid: wamid || match.run.rows.get(match.index)?.wamid,
        errorCode: Number(e.errorCode) || undefined, durable: true });
    }
    writeMessage({ type: 'status', eventId: String(e.eventId ?? ''), wamid, status,
      callback, ts: Math.min(now(), Number(e.ts) * 1000 || now()), errorCode: Number(e.errorCode) || undefined });
    if (Number.isInteger(e.eventId)) processedEvents.add(String(e.eventId));
    ping('chats');
  }
  function stopEvent(e, s, key, word, start) {
    const n = key.startsWith('u:') ? '' : key, uid = e.userId ? 'u:' + e.userId : (key.startsWith('u:') ? key : '');
    const eventTs = Number(e.ts) > 0 ? Math.min(now(), Number(e.ts) * 1000) : now();
    if (start) {
      const current = [n, uid].filter(Boolean).map(k => s.stops[k]?.ts || 0).reduce((a, b) => Math.max(a, b), 0);
      if (current && eventTs <= current) return;
      for (const k of [n, uid].filter(Boolean)) delete s.stops[k];
      if (n) sharedStopNumbers.delete(core.tail(n));
      emit({ type: 'start', number: n, userId: e.userId || '', name: core.clean(e.name, 100), word, ts: eventTs }); return;
    }
    const rec = { number: n, userId: e.userId || '', name: core.clean(e.name, 100), word, ts: eventTs };
    if (n) sharedStopNumbers.delete(core.tail(n));
    if (n) s.stops[n] = rec; if (uid) s.stops[uid] = rec;
    emit({ type: 'stop', ...rec });
  }
  function applyTemplateEvent(e, s, eventId, ts) {
    const template = (s.templates || []).find(item => item.id === String(e.templateId));
    if (template) {
      template.status = String(e.status || template.status);
      template.rejected_reason = String(e.reason || '');
      Object.assign(template, core.templateSendability(template));
    }
    save(s);
    writeMessage({ type: 'event', eventId, kind: 'template', ts });
    if (Number.isInteger(e.eventId)) processedEvents.add(eventId);
    ping('templates');
  }
  function applyUnknownEvent(e, eventId, ts) {
    if (!Number.isInteger(e.eventId)) return;
    writeMessage({ type: 'event', eventId, kind: String(e.kind || ''), ts });
    processedEvents.add(eventId);
  }
  function markReplied(e, row, number, ts) {
    if (row.replyTo) {
      const match = wamidRows.get(row.replyTo);
      const current = match?.run.rows.get(match.index);
      if (match && current && ['accepted', 'sent', 'delivered', 'read'].includes(current.status) && !current.replied) {
        rowStatus(match.run, match.index, current.status, { replied: true, durable: true });
      }
      return;
    }
    const byNumber = number ? numberRows.get(number) || [] : [];
    const byUser = e.userId ? numberRows.get('u:' + e.userId) || [] : [];
    if (!byNumber.size && !byUser.size) return;
    const candidates = new Set([...byNumber, ...byUser]);
    let latest = null;
    for (const keyValue of candidates) {
      const [runId, rawIndex] = keyValue.split(':');
      const run = runs.get(runId), index = Number(rawIndex), current = run?.rows.get(index);
      const sentAt = Number(current?.sentAt || 0);
      if (!current || current.replied || !['accepted', 'sent', 'delivered', 'read'].includes(current.status)) continue;
      if (ts < sentAt || ts - sentAt > 7 * 86400000) continue;
      if (!latest || sentAt > latest.sentAt) latest = { run, index, current, sentAt };
    }
    if (latest) rowStatus(latest.run, latest.index, latest.current.status, { replied: true, durable: true });
  }
  function applyMessageEvent(e, s, key, eventId, ts) {
    const text = core.clean(e.text, 4096), buttonId = core.clean(e.buttonId, 4096);
    const words = sessionOptouts.on ? sessionOptouts.words : [];
    const normal = core.optoutNorm(text);
    const stop = core.stopMatch(text, words) || core.stopMatch(buttonId, words);
    const isStart = ['start', 'subscribe'].includes(normal) || ['start', 'subscribe'].includes(core.optoutNorm(buttonId));
    const n = key.startsWith('u:') ? '' : key;
    if (stop) stopEvent(e, s, key, stop, false);
    if (isStart) stopEvent(e, s, key, normal, true);
    const row = { type: 'in', id: String(e.id || ''), number: n, userId: String(e.userId || ''),
      name: core.clean(e.name, 100), username: core.clean(e.username, 100), text, media: e.media || null,
      replyTo: String(e.replyTo || ''), ts, eventId: String(e.eventId ?? '') };
    if (n) { s.lastInbound[n] = Math.max(Number(s.lastInbound[n] || 0), ts); s.unread[n] = Number(s.unread[n] || 0) + 1; }
    if (e.userId) {
      const userKey = 'u:' + e.userId;
      s.lastInbound[userKey] = Math.max(Number(s.lastInbound[userKey] || 0), ts);
      if (!n) s.unread[userKey] = Number(s.unread[userKey] || 0) + 1;
    }
    if (e.userId && n && s.stops['u:' + e.userId] && !s.stops[n]) {
      sharedStopNumbers.delete(core.tail(n));
      s.stops[n] = { ...s.stops['u:' + e.userId], number: n };
      emit({ type: 'stop', ...s.stops[n] });
    }
    markReplied(e, row, n, ts);
    save(s);
    appendMessage(row, true);
    if (Number.isInteger(e.eventId)) processedEvents.add(eventId);
    ping('chats');
  }
  async function applyEvent(e) {
    const eventId = String(e.eventId ?? '');
    if (eventId && processedEvents.has(eventId)) return;
    const s = state();
    const ts = Number(e.ts) > 0 ? Math.min(now(), Number(e.ts) * 1000) : now();
    if (e.kind === 'template') return applyTemplateEvent(e, s, eventId, ts);
    if (e.kind === 'status') return applyStatus(e);
    const key = chatKey(e, s);
    if (e.kind !== 'message' || !key) return applyUnknownEvent(e, eventId, ts);
    return applyMessageEvent(e, s, key, eventId, ts);
  }
  function markMoved() {
    relayMoved = true;
    relayInfo.connected = false;
    lastError = 'moved';
    stopPolling();
    if (!lockHeld || !refreshLock()) return;
    for (const run of runs.values()) {
      if (['complete', 'cancelled'].includes(run.state) || (run.state === 'paused' && run.reason === 'moved')) continue;
      journalRun(run, 'paused', 'moved');
      wakeRun(run);
    }
  }
  let pulling = false;
  async function pull() {
    // STOP words come from the renderer. Reading replies before they arrive would
    // acknowledge a STOP without recognising it; the relay keeps events until then.
    if (pulling || stopped || !optoutsPushed || !account() || !lockHeld || !refreshLock()) return;
    pulling = true;
    try {
      let more = true;
      while (more && !stopped && !relayMoved) {
      const r = await relay('pull', { limit: 100 });
      if (!r.ok) { lastError = r.code; throw Error('relay'); }
      lastError = '';
      if (r.data.connected === false) {
        markMoved(); ping('status'); return;
      }
      const events = Array.isArray(r.data.events) ? r.data.events : [], ids = [];
      batchingWebhookWrites = true;
      try {
        for (const e of events) {
          if (!Number.isInteger(e?.eventId)) continue;
          await applyEvent(e);
          ids.push(e.eventId);
        }
      } finally {
        batchingWebhookWrites = false;
        flushWebhookWrites();
      }
      if (ids.length) {
        if (!refreshLock()) return;
        const ack = await relay('ack', { eventIds: ids });
        if (!ack.ok) throw Error('ack');
      }
      lastPullAt = now(); lastError = ''; schedulePoll.errors = 0; relayInfo = { ...relayInfo, ...r.data };
      more = r.data.more === true;
      }
    } catch { lastError = lastError || 'offline'; }
    finally { pulling = false; ping('status'); }
  }
  function stopPolling() { if (timer) clearTimeout(timer); timer = null; }
  function schedulePoll(delay) {
    if (stopped || !account() || relayMoved) return;
    const due = now() + Math.max(0, delay);
    if (timer && timer._cloudDue <= due) return;
    stopPolling();
    timer = setTimeout(async () => {
      timer = null;
      await pull();
      const backoff = lastError ? Math.min(300000, 15000 * (2 ** Math.min(5, schedulePoll.errors = (schedulePoll.errors || 0) + 1))) : 0;
      const active = [...runs.values()].some(run => run.state === 'running');
      const fast = active || now() - lastUiCall < 60000;
      schedulePoll(backoff || (fast ? 4000 : 15000));
    }, delay);
    timer._cloudDue = due;
    timer.unref?.();
  }
  function start() {
    if (stopped) return false;
    try {
      if (!account()) return false;
      started = true;
      fs.mkdirSync(dir, { recursive: true });
      ownLock();
    } catch { return false; }
    if (lockTimer) clearInterval(lockTimer);
    lockTimer = setInterval(() => { try { refreshLock(); } catch {} }, 20000);
    lockTimer.unref?.();
    if (lockHeld && !timer) schedulePoll(0); return true;
  }
  async function health() {
    const a = account(); if (!a) return safeResult('not_connected');
    const numberPromise = graph('/' + a.phoneNumberId,
      { query: '?fields=display_phone_number,verified_name,status,quality_rating,messaging_limit_tier,'
        + 'whatsapp_business_manager_messaging_limit,platform_type' });
    const [rr, debug, n, sub] = await Promise.all([
      relay('status'),
      graph('/debug_token', { method: 'POST', token: a.token, body: { method: 'GET', input_token: a.token } }),
      numberPromise,
      graph('/' + a.wabaId + '/subscribed_apps', {}),
    ]);
    const rows = [{ id: 'relay', state: rr.ok ? 'ok' : 'bad', code: rr.ok ? 'reachable' : rr.code }];
    if (rr.ok) {
      lastError = '';
      relayInfo = rr.data;
      if (rr.data.connected === false) markMoved();
      rows.push({ id: 'webhook', state: rr.data.verifiedAt ? 'ok' : 'warn',
       code: rr.data.verifiedAt ? 'verified' : 'unverified' });
      rows.push({ id: 'last_event', state: rr.data.lastEventAt ? 'ok' : 'unknown', code: rr.data.lastEventAt ? 'received' : 'none',
         value: rr.data.lastEventAt || '' });
      rows.push({ id: 'app_secret',
        state: rr.data.lastBadSignatureAt && (!rr.data.lastEventAt || rr.data.lastBadSignatureAt > rr.data.lastEventAt)
          ? 'bad' : 'ok', code: 'signature' });
    }
    const d = debug.data?.data || {}, scopes = new Set(d.scopes || []), needed = ['whatsapp_business_messaging', 'whatsapp_business_management'];
    const tokenValid = debug.ok && d.is_valid === true;
    rows.push({ id: 'token', state: !debug.ok ? (n.ok ? 'ok' : 'bad')
      : tokenValid && needed.every(x => scopes.has(x)) ? 'ok' : tokenValid ? 'warn' : 'bad',
      code: !debug.ok ? (n.ok ? 'works' : 'unavailable') : tokenValid ? 'scopes' : 'invalid' });
    const expiry = Number(d.expires_at || 0) * 1000;
    if (!debug.ok) rows.push({ id: 'expiry', state: 'unknown', code: 'unknown' });
    else if (!expiry) rows.push({ id: 'expiry', state: 'ok', code: 'permanent' });
    else rows.push({ id: 'expiry', state: expiry > now() ? 'warn' : 'bad', code: 'temporary',
      value: new Date(expiry).toISOString() });
    rows.push({ id: 'number_status', state: n.ok ? 'ok' : 'bad', code: n.ok ? String(n.data?.status || 'unknown') : 'meta_error',
       ...(n.ok ? { value: n.data?.status || '' } : {}) });
    rows.push({ id: 'quality', state: n.ok ? 'ok' : 'unknown', code: 'quality_rating',
       ...(n.ok && n.data?.quality_rating ? { value: n.data.quality_rating } : {}) });
    const tier = n.data?.messaging_limit_tier || n.data?.whatsapp_business_manager_messaging_limit;
    rows.push({ id: 'messaging_limit', state: !n.ok ? 'unknown' : tier ? 'ok' : 'unknown', code: 'limit', ...(tier ? { value: tier } : {}) });
    rows.push({ id: 'platform', state: !n.ok ? 'unknown' : n.data?.platform_type === 'CLOUD_API' ? 'ok' : 'warn',
       code: String(n.data?.platform_type || 'unknown') });
    const hasSub = Array.isArray(sub.data?.data) && sub.data.data.length > 0;
    rows.push({ id: 'subscribed', state: hasSub ? 'ok' : sub.ok ? 'warn' : 'bad', code: hasSub ? 'subscribed' : 'not_subscribed' });
    const s = state(); s.health = rows; if (n.ok) { s.displayNumber = n.data.display_phone_number || s.displayNumber;
       s.verifiedName = n.data.verified_name || s.verifiedName; } save(s); ping('status'); return { ok: true, rows };
  }
  async function disconnect(args = {}) {
    if (!account()) return { ok: true, relay_pending: false };
    for (const r of runs.values()) if (['running', 'queued_run'].includes(r.state)) journalRun(r, 'paused', 'disconnected');
    const r = await relay('disconnect');
    removeAccount();
    stopPolling();
    relayInfo = {};
    relayMoved = false;
    lastError = '';
    if (args.wipe === true) {
      const s = state();
      s.optins = {};
      s.contacts = {};
      s.unread = {};
      s.lastInbound = {};
      save(s);
      assertOwner();
      store.wipeHistory();
      runs = new Map();
      callbackRows = new Map();
      wamidRows = new Map();
      numberRows = new Map();
      userContact = new Map();
    }
    ping('status'); return { ok: true, relay_pending: !r.ok };
  }
  function optins() { const s = state(); return { ok: true, people: Object.entries(s.optins || {}).map(([number, p]) => ({ number, ...p })) }; }
  function optinAdd(args = {}) {
    if (!Array.isArray(args.people) || typeof args.source !== 'string' || !args.source.trim()
        || args.source.length > 120) return safeResult('bad_format');
    const s = state(), invalid = [], added = [];
    for (const p of args.people) { const n = core.phone(p?.number); if (!n) { invalid.push(String(p?.number || '')); continue;
       } s.optins[n] = { name: core.clean(p.name, 100), source: args.source.trim(), ts: now() }; added.push(n); }
    save(s); return { ok: true, added: added.length, invalid };
  }
  function optinRemove(args = {}) {
    const nums = Array.isArray(args.numbers) ? args.numbers : [], s = state(), removed = [];
    for (const x of nums) { const n = core.phone(x); if (n && Object.hasOwn(s.optins, n)) { delete s.optins[n]; removed.push(n); } }
    save(s); return { ok: true, removed };
  }
  function optoutsSet(args = {}) {
    const firstPush = !optoutsPushed;
    const list = Array.isArray(args.list) ? args.list : [];
    const digits = list.map(core.digits).filter(value => value.length >= 7);
    sessionOptouts = { list: [...new Set(digits)],
      words: Array.isArray(args.words) ? [...new Set(args.words.map(core.optoutNorm).filter(Boolean))] : [],
      on: args.on === true };
    sharedOptoutSet = new Set(sessionOptouts.list.map(core.tail).filter(value => value.length >= 7));
    optoutsPushed = true;
    const stopState = state();
    const emitted = new Set();
    for (const record of Object.values(stopState.stops || {})) {
      if (!record.number) continue;
      const tail = core.tail(record.number);
      if (sharedOptoutSet.has(tail)) sharedStopNumbers.add(tail);
      if (!firstPush || sharedOptoutSet.has(tail) || record.shared || emitted.has(record.number)) continue;
      emitted.add(record.number);
      emit({ type: 'stop', number: record.number, userId: record.userId || '', name: record.name || '',
        word: record.word || '', ts: record.ts });
    }
    if (connected() && lockHeld && refreshLock()) {
      const s = stopState;
      s.optouts = sessionOptouts;
      for (const record of Object.values(s.stops || {})) {
        if (record.number && sharedStopNumbers.has(core.tail(record.number))) record.shared = true;
      }
      save(s);
    }
    if (firstPush && started && lockHeld) schedulePoll(0);
    return { ok: true, count: sessionOptouts.list.length };
  }
  async function mediaPick(args = {}) {
    const kind = String(args.kind || ''), limits = { image: 5 * 1024 * 1024, video: 16 * 1024 * 1024, document: 100 * 1024 * 1024 };
    if (!Object.hasOwn(limits, kind)) return safeResult('bad_format');
    const picked = await pickFile({ kind }); if (!picked?.path) return safeResult('cancelled');
    try {
      const st = fs.statSync(picked.path); if (st.size > limits[kind]) return safeResult('file_too_large');
      const fd = fs.openSync(picked.path, 'r'), head = Buffer.alloc(16); fs.readSync(fd, head, 0, 16, 0); fs.closeSync(fd);
      const ext = path.extname(picked.path).toLowerCase();
      const ok = kind === 'image'
        ? ((ext === '.jpg' || ext === '.jpeg') && head[0] === 0xff && head[1] === 0xd8
          || ext === '.png' && head.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])))
        : kind === 'video' ? ((ext === '.mp4' || ext === '.3gp') && head.toString('ascii', 4, 8) === 'ftyp')
          : ext === '.pdf' && head.toString('ascii', 0, 5) === '%PDF-';
      if (!ok) return safeResult('bad_file');
      const id = crypto.randomUUID(); const s = state(); s.media = s.media || {}; s.media[id] = { path: picked.path,
         name: path.basename(picked.path), size: st.size, kind, ts: now() }; save(s);
      return { ok: true, id, name: path.basename(picked.path), size: st.size };
    } catch { return safeResult('bad_file'); }
  }
  function messageRows() { return store.lines(path.join(dir, 'messages.jsonl')); }
  function contactIndexes(s) { return inboxCore.contactIndex(s.contacts || {}); }
  function contactDetails(s, id, messages = []) {
    const number = id.startsWith('u:') ? '' : id;
    const userId = id.startsWith('u:') ? id.slice(2) : s.contacts?.[number]?.userId || '';
    const contact = s.contacts?.[number] || s.contacts?.['u:' + userId] || {};
    const inbound = inboxCore.lastInbound(s, number, userId);
    return { number, userId, name: contact.name || messages.find(m => m.name)?.name || '',
      username: contact.username || messages.find(m => m.username)?.username || '',
      windowUntil: inbound ? inbound + 24 * 3600000 : 0,
      optedOut: sharedOptoutSet.has(core.tail(number)) || stopBlocks(s.stops?.[number]) || stopBlocks(s.stops?.['u:' + userId]) };
  }
  function statusesByWamid(messages) { return inboxCore.statusesByWamid(messages, runCore.ordered); }
  function chats(args = {}) {
    const s = state(), messages = messageRows(), byUser = contactIndexes(s), ids = new Set();
    const canonical = message => inboxCore.canonicalId(message, byUser);
    for (const message of messages) if (message.type === 'in') {
      const id = canonical(message);
      if (id) ids.add(id);
    }
    const map = new Map([...ids].map(id => [id, []]));
    for (const message of messages) {
      if (!['in', 'out'].includes(message.type)) continue;
      const id = canonical(message);
      if (map.has(id)) map.get(id).push(message);
    }
    const q = String(args.q || '').toLowerCase();
    const all = [...map].map(([id, history]) => {
      const detail = contactDetails(s, id, history);
      const last = history.reduce((best, message) => Number(message.ts) >= Number(best?.ts || 0) ? message : best, null);
      const unread = Number(s.unread?.[id] || 0) + (detail.userId ? Number(s.unread?.['u:' + detail.userId] || 0) : 0);
      return { id, ...detail, unread, lastAt: Number(last?.ts || 0), lastText: last?.text || '' };
    });
    const filtered = all.filter(row => !q || `${row.name} ${row.number} ${row.userId} ${row.username} ${row.lastText}`.toLowerCase().includes(q))
      .sort((a, b) => b.lastAt - a.lastAt);
    const limit = Math.max(1, Math.min(500, Number(args.limit) || 200));
    return { ok: true, chats: filtered.slice(0, limit), total: filtered.length };
  }
  function chat(args = {}) {
    const id = String(args.id || ''), s = state(), all = messageRows(), before = Number(args.before) || Infinity;
    const limit = Math.max(1, Math.min(200, Number(args.limit) || 100));
    const contact = id.startsWith('u:') ? s.contacts?.[id] || {} : s.contacts?.[id] || {};
    const number = id.startsWith('u:') ? contact.number || '' : id;
    const userId = id.startsWith('u:') ? id.slice(2) : contact.userId || '';
    const matching = all.filter(message => ['in', 'out'].includes(message.type)
      && (message.number === number || (userId && message.userId === userId)) && Number(message.ts) < before);
    const statuses = statusesByWamid(all);
    const output = matching.map(message => ({ ...message,
      ...(message.type === 'out' ? { status: statuses.get(message.wamid) || message.status || 'accepted' } : {}) }));
    const claims = all.filter(message => message.type === 'reply_claim'
      && (message.number === number || (userId && message.userId === userId)) && Number(message.ts) < before);
    for (const claim of claims) {
      if (output.some(message => message.id === claim.clientId || message.callback === claim.callback)) continue;
      const result = all.findLast(message => message.type === 'reply_result' && message.clientId === claim.clientId);
      const statusEvent = all.findLast(message => message.type === 'status' && message.callback === claim.callback);
      const status = statusEvent ? (forwardStatus({ status: 'submitting' }, statusEvent.status)?.status || 'unconfirmed')
        : result ? (result.result?.ok ? 'accepted' : result.result?.code === 'unconfirmed' ? 'unconfirmed' : 'failed')
          : repliesInFlight.has(claim.clientId) ? 'sending' : 'unconfirmed';
      output.push({ type: 'out', id: claim.clientId, number: claim.number || '', userId: claim.userId || '',
        text: claim.text || '', status, ts: claim.ts });
    }
    for (const run of runs.values()) {
      for (let index = 0; index < run.recipients.length; index++) {
        const recipient = run.recipients[index], row = run.rows.get(index);
        if ((recipient.number !== number && !(userId && recipient.userId === userId)) || !row) continue;
        if (!['submitting', 'unconfirmed', 'accepted', 'sent', 'delivered', 'read', 'failed'].includes(row.status)) continue;
        if (row.sentAt >= before) continue;
        if (row.wamid && output.some(message => message.wamid === row.wamid)) continue;
        output.push({ type: 'out', broadcastId: run.id, number: recipient.number, userId: recipient.userId || '',
          text: core.renderText(run.template?.components?.find(component => component.type === 'BODY')?.text,
            run.params, recipient, run.nameFallback, run.template?.parameter_format),
          wamid: row.wamid || '', callback: row.callback || '', status: row.status, ts: row.sentAt || row.ts || run.createdAt });
      }
    }
    output.sort((a, b) => Number(a.ts) - Number(b.ts));
    const detail = contactDetails(s, number || 'u:' + userId, matching);
    return { ok: true, id, messages: output.slice(-limit), ...detail };
  }
  function markRead(args = {}) {
    const s = state(), id = String(args.id || '');
    const number = id.startsWith('u:') ? s.contacts?.[id]?.number : id;
    const userId = id.startsWith('u:') ? id.slice(2) : s.contacts?.[number]?.userId;
    const hadUnread = !!(s.unread[id] || (number && s.unread[number]) || (userId && s.unread['u:' + userId]));
    delete s.unread[id];
    if (number) delete s.unread[number];
    if (userId) delete s.unread['u:' + userId];
    save(s);
    if (hadUnread) ping('chats');
    return { ok: true };
  }
  const repliesInFlight = new Map();
  function existingReply(clientId) {
    const messages = messageRows();
    const claim = messages.find(message => message.type === 'reply_claim' && message.clientId === clientId);
    if (!claim) return null;
    const result = messages.findLast(message => message.type === 'reply_result' && message.clientId === clientId);
    return result?.result || safeResult('unconfirmed');
  }
  function replyWebhookStatus(callback, wamid) {
    const webhook = messageRows().findLast(message => message.type === 'status'
      && ((message.callback && message.callback === callback) || (wamid && message.wamid === wamid)));
    return webhook ? { status: forwardStatus({ status: 'submitting' }, webhook.status)?.status || '',
      wamid: webhook.wamid || '', errorCode: webhook.errorCode } : null;
  }
  function replyAnswer(response, callback) {
    const answerId = String(response.data?.messages?.[0]?.id || '');
    const webhook = replyWebhookStatus(callback, answerId);
    if (webhook?.status === 'failed') {
      return { result: { ok: false, code: 'failed', ...(webhook.errorCode ? { metaCode: webhook.errorCode } : {}) },
        wamid: answerId || webhook.wamid, status: 'failed' };
    }
    if ((response.ok && answerId) || webhook?.status) {
      return { result: { ok: true, status: 'accepted' }, wamid: answerId || webhook.wamid,
        status: webhook?.status || 'accepted' };
    }
    if (response.code === 'offline') return { result: { ok: false, code: 'offline' }, wamid: '', status: 'failed' };
    const uncertain = response.ok || !response.status || response.status >= 500 || response.code === 'timeout'
      || response.code === 'uncertain' || response.code === 'offline_uncertain';
    if (uncertain) return { result: safeResult('unconfirmed'), wamid: '', status: 'unconfirmed' };
    return { result: { ok: false, code: 'failed', ...(response.metaCode ? { metaCode: response.metaCode } : {}) },
      wamid: '', status: 'failed' };
  }
  async function sendReplyRequest(sendingAccount, number, userId, text, callback) {
    const payload = {
      messaging_product: 'whatsapp',
      ...(number ? { to: number } : { recipient: userId }),
      type: 'text',
      text: { body: text },
      biz_opaque_callback_data: callback,
    };
    const response = await request(graphPath('/' + sendingAccount.phoneNumberId + '/messages'), {
      method: 'POST', token: sendingAccount.token, body: payload,
    });
    if (stopped || !lockHeld || !refreshLock()) return safeResult('unconfirmed');
    const answer = replyAnswer(response, callback);
    if (answer.wamid || answer.status === 'accepted') {
      appendMessage({ type: 'out', number, userId, text, wamid: answer.wamid, callback, status: answer.status, ts: now() });
    }
    return answer.result;
  }
  async function performReply(args = {}) {
    if (!optoutsPushed) return safeResult('optouts_not_ready');
    const id = String(args.id || ''), text = String(args.text || ''), clientId = String(args.clientId || '');
    if (!clientId || !text.trim() || text.length > 4096) return safeResult('bad_format');
    const prior = existingReply(clientId);
    if (prior) return prior;
    const s = state();
    const n = id.startsWith('u:') ? core.waId(s.contacts[id]?.number || '') : core.waId(id);
    const userId = id.startsWith('u:') ? id.slice(2) : (s.contacts[n]?.userId || '');
    if (!n && !userId) return safeResult('bad_format');
    const contact = n || id, tail = core.tail(n);
    if (sharedOptoutSet.has(tail) || stopBlocks(s.stops[n]) || (userId && stopBlocks(s.stops['u:' + userId]))) return safeResult('opted_out');
    const last = inboxCore.lastInbound(s, contact, userId);
    if (!core.inWindow(last, now())) return safeResult('window_closed');
    if (!ownLock()) return safeResult('other_window');
    const callback = crypto.randomUUID();
    appendMessage({ type: 'reply_claim', clientId, contact, number: n, userId, text, callback, ts: now() }, true);
    const sendingAccount = account();
    if (!sendingAccount) return safeResult('unconfirmed');
    const result = await sendReplyRequest(sendingAccount, n, userId, text, callback);
    appendMessage({ type: 'reply_result', clientId, result, ts: now() }, true);
    ping('chats');
    return result;
  }
  function reply(args = {}) {
    const clientId = String(args.clientId || '');
    if (!clientId) return Promise.resolve(safeResult('bad_format'));
    if (repliesInFlight.has(clientId)) return repliesInFlight.get(clientId);
    const task = performReply({ ...args, clientId });
    repliesInFlight.set(clientId, task);
    task.finally(() => repliesInFlight.delete(clientId)).catch(() => {});
    return task;
  }
  async function statusMethod() { if (account()) { const r = await relay('status'); if (r.ok) { lastError = ''; relayInfo = r.data;
       if (r.data.connected === false) markMoved(); }
     else lastError = r.code || 'offline'; } return status(); }
  const methods = Object.freeze({
    status: statusMethod, connect, subscribe, health, disconnect, templates, templatesRefresh, templateCreate, mediaPick,
    optins, optinAdd, optinRemove, optoutsSet, preview, rates, ratesSet, broadcastCreate, broadcasts, broadcast,
    broadcastPause, broadcastResume, broadcastCancel, chats, chat, markRead, reply,
  });
  async function call(method, args = {}) {
    try {
      if (typeof method !== 'string' || !Object.hasOwn(methods, method)) return safeResult('bad_method');
      if (licLocked && ['connect', 'subscribe', 'health', 'disconnect', 'templatesRefresh', 'templateCreate', 'optinAdd', 'optinRemove',
        'ratesSet', 'broadcastCreate', 'broadcastPause', 'broadcastResume', 'broadcastCancel', 'markRead', 'reply'].includes(method)) return safeResult('licence_locked');
      const lock = blocked(method); if (lock) return lock;
      if (!['status', 'connect', 'optoutsSet'].includes(method) && !account()) return safeResult('not_connected');
      if (relayMoved && ['subscribe', 'health', 'templatesRefresh', 'templateCreate', 'broadcastCreate',
        'broadcastResume', 'reply'].includes(method)) {
        return safeResult('moved');
      }
      lastUiCall = now(); const out = await methods[method](args && typeof args === 'object' ? args : {});
      if (out?.ok && ['connect', 'subscribe', 'health', 'disconnect', 'templatesRefresh', 'templateCreate', 'optinAdd', 'optinRemove',
        'optoutsSet', 'ratesSet', 'broadcastCreate', 'broadcastPause', 'broadcastResume', 'broadcastCancel', 'reply'].includes(method)) {
        const what = method.startsWith('broadcast') ? 'broadcast'
          : ['chats', 'reply'].includes(method) ? 'chats'
            : ['templatesRefresh', 'templateCreate'].includes(method) ? 'templates' : 'status';
        ping(what);
      }
      if (started && account() && method !== 'status' && !stopped && !relayMoved) schedulePoll(4000);
      return out && typeof out === 'object' ? out : { ok: true };
    } catch (e) {
      if (e?.message === 'no_secure_storage') return safeResult('no_secure_storage');
      if (e?.message === 'other_window') return safeResult('other_window');
      if (e?.code || e instanceof SyntaxError) return safeResult('storage');
      return safeResult('server');
    }
  }
  function stop() {
    stopped = true; stopPolling(); if (lockTimer) clearInterval(lockTimer); lockTimer = null;
    if (lockHeld && refreshLock()) {
      for (const run of runs.values()) {
        wakeRun(run);
        if (run.state === 'running' || run.state === 'queued_run') {
          try { journalRun(run, 'paused', 'app_closed'); }
          catch { run.state = 'paused'; run.reason = 'app_closed'; }
        }
      }
      releaseLock();
    } else releaseLock();
  }
  function setLocked(value) {
    const wasLocked = licLocked;
    licLocked = value !== false;
    if (wasLocked && !licLocked) runBroadcasts().catch(() => {});
    return licLocked;
  }
  return { call, start, stop, setLocked };
}

module.exports = { createCloudApi, GRAPH, readLimited };
