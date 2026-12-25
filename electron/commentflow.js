'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const BASE = 'https://commentflow.in';
const API = Object.freeze({ leads: '/api/v1/wacrm/leads', optouts: '/api/v1/wacrm/optouts' });
const KEY_RE = /^cfw_live_[A-Za-z0-9_-]{16,200}$/;
const CODES = new Set(['bad_format','no_secure_storage','key_unreadable','not_connected','unauthorized','not_eligible','not_available','rate_limited','server','offline','timeout','bad_response']);
const clean = (v, n = 200) => typeof v === 'string' ? v.slice(0, n) : (v == null ? '' : String(v).slice(0, n));
// Consent must be a real date: `false`, junk or an empty value never counts as consent.
const consent = (v) => { const d = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN; return d > 0 && !Number.isNaN(new Date(d).getTime()) ? new Date(d).toISOString() : ''; };
async function readLimited(response, max) {
  if (!response.body?.getReader) { const b = Buffer.from(await response.arrayBuffer()); return b.length > max ? null : b; }
  const reader = response.body.getReader(); const chunks = []; let size = 0;
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > max) { try { await reader.cancel(); } catch {} return null; } chunks.push(Buffer.from(value)); }
  return Buffer.concat(chunks, size);
}
function createCommentFlow({ fetch: fetchFn = global.fetch, safeStorage, filePath, isPackaged = false, now = Date.now, devUrl = process.env.COMMENTFLOW_DEV_URL } = {}) {
  const base = (() => { if (!isPackaged && devUrl) { try { const u = new URL(devUrl); if (['http:','https:'].includes(u.protocol) && ['localhost','127.0.0.1'].includes(u.hostname)) return u.origin; } catch {} } return BASE; })();
  function read() {
    try {
      if (!fs.existsSync(filePath)) return { key: '', id: '' };
      const d = JSON.parse(safeStorage.decryptString(fs.readFileSync(filePath)));
      if (!KEY_RE.test(d.key) || !d.id) throw new Error('unreadable');
      return d;
    } catch { return { key: '', id: '', error: 'key_unreadable' }; }
  }
  async function request(route, { method = 'GET', key, body, query = '' } = {}) {
    const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), 20000);
    try {
      const r = await fetchFn(base + route + query, { method, redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: ctl.signal,
        headers: { Authorization: 'Bearer ' + key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}) });
      if (r.status === 401) return { ok: false, code: 'unauthorized' };
      if (r.status === 403) return { ok: false, code: 'not_eligible' };
      if (r.status === 404) return { ok: false, code: 'not_available' };
      if (r.status === 429) return { ok: false, code: 'rate_limited', retryAfterMs: Math.min(3600000, Math.max(0, Number(r.headers?.get?.('retry-after')) * 1000 || 0)) };
      if (r.status >= 500) return { ok: false, code: 'server' };
      if (!r.ok) return { ok: false, code: 'bad_response' };
      const buf = await readLimited(r, 5 * 1024 * 1024); if (!buf) return { ok: false, code: 'bad_response' };
      let j; try { j = JSON.parse(buf.toString('utf8')); } catch { return { ok: false, code: 'bad_response' }; }
      return { ok: true, data: j };
    } catch (e) { return { ok: false, code: ctl.signal.aborted || e?.name === 'AbortError' ? 'timeout' : /redirect/i.test(String(e?.message)) ? 'bad_response' : 'offline' }; }
    finally { clearTimeout(timer); }
  }
  async function check(key) { const r = await request(API.leads, { key, query: '?limit=1' }); if (!r.ok) return r; if (!r.data || !Array.isArray(r.data.data) || typeof r.data.hasMore !== 'boolean') return { ok: false, code: 'bad_response' }; return r; }
  return {
    status() { const d = read(); return d.key ? { ok: true, connected: true, connectionId: d.id } : { ok: true, connected: false, ...(d.error ? { code: d.error } : {}) }; },
    async connect(key) {
      key = String(key || '').trim(); if (!KEY_RE.test(key)) return { ok: false, code: 'bad_format' };
      if (!safeStorage?.isEncryptionAvailable?.()) return { ok: false, code: 'no_secure_storage' };
      const test = await check(key); if (!test.ok) return test;
      const tmp = filePath + '.tmp';
      try { const data = safeStorage.encryptString(JSON.stringify({ key, id: crypto.randomUUID(), createdAt: now() })); fs.mkdirSync(path.dirname(filePath), { recursive: true }); fs.writeFileSync(tmp, data); fs.renameSync(tmp, filePath); return { ok: true, connectionId: JSON.parse(safeStorage.decryptString(data)).id }; } catch { try { fs.unlinkSync(tmp); } catch {} return { ok: false, code: 'no_secure_storage' }; }
    },
    async test() { const d = read(); if (!d.key) return { ok: false, code: d.error || 'not_connected' }; const r = await check(d.key); return r.ok ? { ok: true } : r; },
    async page({ cursor = '', limit = 100 } = {}) { const d = read(); if (!d.key) return { ok: false, code: d.error || 'not_connected' }; const q = new URLSearchParams({ cursor: clean(cursor, 500), limit: String(Math.min(100, Math.max(1, Number(limit) || 100))) }); const r = await request(API.leads, { key: d.key, query: '?' + q }); if (!r.ok) return r; const x = r.data; if (!x || !Array.isArray(x.data) || typeof x.hasMore !== 'boolean' || (x.hasMore && !clean(x.nextCursor, 500))) return { ok: false, code: 'bad_response' }; return { ok: true, data: x.data.slice(0, 100).map(v => ({ id: clean(v?.id, 120), name: clean(v?.name, 200), phone: v?.phone == null ? null : clean(v.phone, 32), igUsername: clean(v?.igUsername, 100), stage: clean(v?.stage, 80), status: clean(v?.status, 80), consentAt: consent(v?.consentAt), updatedAt: clean(v?.updatedAt, 80), optedOut: v?.optedOut === true || v?.optedOut === 1 || v?.optedOut === 'true' })).filter(v => v.id), nextCursor: clean(x.nextCursor, 500), hasMore: x.hasMore }; },
    async sendOptouts(phones) { const d = read(); if (!d.key) return { ok: false, code: d.error || 'not_connected' }; const p = Array.isArray(phones) ? phones.slice(0, 100).map(x => clean(x, 20)).filter(x => /^\d{10,15}$/.test(x)) : []; if (!p.length) return { ok: true, saved: 0 }; const r = await request(API.optouts, { method: 'POST', key: d.key, body: { phones: p } }); return r.ok && Number.isFinite(Number(r.data?.saved)) ? { ok: true, saved: Number(r.data.saved) } : (r.ok ? { ok: false, code: 'bad_response' } : r); },
    disconnect() { try { fs.unlinkSync(filePath); } catch {} try { fs.unlinkSync(filePath + '.tmp'); } catch {} return { ok: true }; },
  };
}
module.exports = { createCommentFlow, API, BASE, KEY_RE, CODES };
