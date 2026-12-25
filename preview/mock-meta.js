// Local-only Graph API and relay fixture for Electron integration previews.
'use strict';
const http = require('node:http');
const crypto = require('node:crypto');
const port = Number(process.env.MOCK_META_PORT || 8787);
const counters = new Map();
const state = { subscriptions: false, connected: true, mode: 'ok', events: [], nextEvent: 1, templates: [
  { id: 'tpl-1', name: 'welcome_offer', language: 'en_US', category: 'MARKETING', status: 'APPROVED', components: [{ type: 'BODY', text: 'Hello {{1}}, your offer is ready.' }] },
  { id: 'tpl-2', name: 'order_update', language: 'en_US', category: 'UTILITY', status: 'PENDING', components: [{ type: 'BODY', text: 'Your order is {{1}}.' }] },
] };
function send(res, code, body) { res.writeHead(code, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); res.end(JSON.stringify(body)); }
async function body(req) { let raw = ''; for await (const part of req) raw += part; try { return JSON.parse(raw || '{}'); } catch { return {}; } }
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`); const path = url.pathname;
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (path === '/__state') return send(res, 200, { counters: Object.fromEntries(counters), state });
  if (path === '/__control' && req.method === 'POST') {
    const data = await body(req);
    if (data.action === 'mode' && ['ok', 'timeout', '429', '500', 'payment'].includes(data.value)) state.mode = data.value;
    if (data.action === 'event') state.events.push({ eventId: state.nextEvent++, ts: Math.floor(Date.now() / 1000), ...data.event });
    return send(res, 200, { ok: true, mode: state.mode, queued: state.events.length });
  }
  if (path === '/mock-callback') {
    if (req.method === 'GET') return send(res, 200, { challenge: url.searchParams.get('hub.challenge') || 'preview-challenge' });
    const payload = await body(req); const action = payload.action;
    return send(res, 200, { ok: true, action, accepted: true });
  }
  if (path.startsWith('/api/cloudapi/')) {
    const data = await body(req);
    const action = path.split('/').pop();
    if (action === 'status') return send(res, 200, { connected: state.connected, webhookUrl: `http://127.0.0.1:${port}/mock-callback`, verifyToken: 'mock-verify-token', verifiedAt: Date.now(), lastEventAt: Date.now() });
    if (action === 'connect') { state.connected = true; return send(res, 200, { connected: true, webhookUrl: `http://127.0.0.1:${port}/mock-callback`, verifyToken: 'mock-verify-token' }); }
    if (action === 'disconnect') { state.connected = false; return send(res, 200, { ok: true }); }
    if (action === 'pull') return send(res, 200, { connected: state.connected, events: state.events.slice(0, 100), more: state.events.length > 100, webhookUrl: `http://127.0.0.1:${port}/mock-callback`, verifyToken: 'mock-verify-token', verifiedAt: Date.now() });
    if (action === 'ack') { const ids = new Set(data.eventIds || []); state.events = state.events.filter(e => !ids.has(e.eventId)); return send(res, 200, { ok: true }); }
    return send(res, 200, { ok: true, connected: true });
  }
  const failMode = url.searchParams.get('mode') || '';
  if (path.endsWith('/messages') && req.method === 'POST') {
    const data = await body(req); const recipient = String(data.to || 'unknown'); counters.set(recipient, (counters.get(recipient) || 0) + 1);
    const mode = String(data.__mode || failMode || state.mode);
    if (mode === 'timeout') return setTimeout(() => { if (!res.destroyed && !res.headersSent) send(res, 504, { error: { message: 'mock timeout' } }); }, 21000);
    if (mode === '429') return send(res, 429, { error: { message: 'rate limited', code: 4 } });
    if (mode === '500') return send(res, 500, { error: { message: 'server error' } });
    if (mode === 'payment') return send(res, 400, { error: { message: 'payment required', code: 131042 } });
    return send(res, 200, { messaging_product: 'whatsapp', messages: [{ id: 'wamid.mock.' + crypto.randomUUID() }] });
  }
  if (path === '/v26.0/debug_token') return send(res, 200, { data: { is_valid: true, scopes: ['whatsapp_business_messaging', 'whatsapp_business_management'] } });
  if (/\/phone_numbers$/.test(path)) return send(res, 200, { data: [{ id: '12345678901', display_phone_number: '+1 202 555 0142', verified_name: 'Preview Workshop' }] });
  if (/\/subscribed_apps$/.test(path)) { if (req.method === 'POST') state.subscriptions = true; return send(res, 200, { data: state.subscriptions ? [{ id: 'mock-app' }] : [] }); }
  if (/\/media$/.test(path) && req.method === 'POST') return send(res, 200, { id: 'mock-media-' + crypto.randomUUID() });
  if (/\/message_templates$/.test(path)) {
    if (req.method === 'POST') { const data = await body(req); const t = { ...data, id: 'tpl-' + crypto.randomUUID(), status: 'PENDING' }; state.templates.push(t); return send(res, 200, t); }
    return send(res, 200, { data: state.templates });
  }
  if (/\/12345678901$/.test(path)) return send(res, 200, { display_phone_number: '+1 202 555 0142', verified_name: 'Preview Workshop', status: 'CONNECTED', quality_rating: 'GREEN', messaging_limit_tier: 'TIER_1K', platform_type: 'CLOUD_API' });
  return send(res, 404, { error: { message: 'mock route not found', path } });
});
server.listen(port, '127.0.0.1', () => process.stdout.write(`mock-meta listening on 127.0.0.1:${port}\n`));
process.on('SIGINT', () => server.close(() => process.exit(0)));
