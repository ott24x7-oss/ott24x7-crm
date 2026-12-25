'use strict';
// Local only: node preview/mock-commentflow.js. This server never calls CommentFlow.
const http = require('node:http');
const url = require('node:url');
const state = { leads: Array.from({ length: 12 }, (_, i) => ({ id: `test-${i + 1}`, name: `Test Lead ${i + 1}`, phone: `9190000000${String(i + 1).padStart(2, '0')}`, igUsername: `test${i + 1}`, stage: 'new', status: 'open', consentAt: new Date().toISOString(), updatedAt: new Date(Date.now() + i).toISOString(), optedOut: false })), optouts: new Set(), mode: 'ok', delay: 0 };
function send(res, code, data, headers = {}) { const b = JSON.stringify(data); res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b), ...headers }); res.end(b); }
const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
  if (u.pathname === '/_mock' && req.method === 'POST') { let b = ''; for await (const c of req) b += c; let d = {}; try { d = JSON.parse(b); } catch {} if (d.action === 'mode') state.mode = d.value || 'ok'; if (d.action === 'delay') state.delay = Math.max(0, Math.min(30000, Number(d.value) || 0)); if (d.action === 'add') state.leads.push({ id: `test-${Date.now()}`, name: 'Test Lead Added', phone: null, igUsername: 'added', stage: 'new', status: 'open', consentAt: new Date().toISOString(), updatedAt: new Date().toISOString(), optedOut: false }); if (d.action === 'remove') state.leads = state.leads.filter(x => x.id !== d.id); if (d.action === 'optout') state.leads.forEach(x => { if (d.id === x.id) x.optedOut = true; }); return send(res, 200, { ok: true }); }
  if (!req.url.startsWith('/api/v1/wacrm/')) return send(res, 404, { error: 'not found' });
  if (!/^Bearer cfw_live_[A-Za-z0-9_-]{16,200}$/.test(String(req.headers.authorization || ''))) return send(res, 401, { error: 'unauthorized' });
  if (state.delay) await new Promise(r => setTimeout(r, state.delay));
  if (state.mode === 'slow') await new Promise(r => setTimeout(r, 30000));
  if (state.mode === '401') return send(res, 401, {}); if (state.mode === '403') return send(res, 403, {}); if (state.mode === '404') return send(res, 404, {}); if (state.mode === '429') return send(res, 429, {}, { 'Retry-After': '30' }); if (state.mode === '500') return send(res, 500, {});
  if (req.method === 'GET' && u.pathname.endsWith('/leads')) { const lim = Math.min(100, Number(u.searchParams.get('limit')) || 100); const at = Number(u.searchParams.get('cursor')) || 0; const data = state.leads.slice(at, at + lim).map(x => ({ ...x, optedOut: x.optedOut || state.optouts.has(x.phone) })); const next = at + data.length; return send(res, 200, { data, nextCursor: String(next), hasMore: next < state.leads.length }); }
  if (req.method === 'POST' && u.pathname.endsWith('/optouts')) { let b = ''; for await (const c of req) b += c; let d = {}; try { d = JSON.parse(b); } catch {} for (const p of (d.phones || []).slice(0, 100)) state.optouts.add(p); return send(res, 200, { saved: (d.phones || []).length }); }
  return send(res, 404, {});
});
server.listen(Number(process.env.PORT) || 0, '127.0.0.1', () => console.log(`mock CommentFlow listening on http://127.0.0.1:${server.address().port}`));
module.exports = { server, state };
