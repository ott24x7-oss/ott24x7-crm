// UI preview only: stands in for electron/preload.js so the renderer runs in a plain browser.
// ?gate=1 shows the licence gate instead of entering the app.
(function () {
  const q = new URLSearchParams(location.search);
  const gate = q.has('gate');
  const known = {
    deviceId: async () => 'preview-device-0000',
    licenseLoad: async () => (gate ? null : 'PREVIEW-KEY'),
    licenseValidate: async () => ({ valid: true, trusted: true, expiresAt: '2027-12-31' }),
    licenseActivate: async () => ({ valid: true, trusted: true }),
    licenseTrial: async () => ({ ok: true, key: 'TRIAL-PREVIEW' }),
    licenseSave: async () => true,
    licenseClear: async () => true,
    config: async () => ({ server: 'https://wa-crm.in', product: 'wa-crm', version: '0.43.4-preview', brand: { name: 'WA-CRM', company: 'WA-CRM', slug: 'wa-crm', site: 'https://wa-crm.in', buyUrl: 'https://wa-crm.in/#pricing', logoMark: 'logo-mark.png', hasUpdates: true } }),
    getEngine: async () => '',
    persistLoad: async () => null,
    persistSave: async () => true,
    translate: async (t) => ({ text: t }),
    openExternal: async (u) => window.open(u, '_blank'),
  };
  // Browser preview stub for the CommentFlow card; it never performs network requests.
  let cfConnected = false, cfId = 'preview-commentflow', cfCursor = 0;
  const cloudMode = q.get('cloud') || 'off';
  let cloudConnected = cloudMode === 'on' || cloudMode === 'error' || cloudMode === 'other';
  let cloudEvents = [];
  const cloudTemplates = [
    { id: 'mock-a0', name: 'hello_plain', language: 'en_US', category: 'UTILITY', status: 'APPROVED', sendable: true, components: [{ type: 'BODY', text: 'A quick update from Preview Workshop.' }] },
    { id: 'mock-a1', name: 'welcome_offer', language: 'en_US', category: 'MARKETING', status: 'APPROVED', sendable: true, components: [{ type: 'BODY', text: 'Hello {{1}}, your offer is ready.' }] },
    { id: 'mock-a2', name: 'order_update', language: 'en_US', category: 'UTILITY', status: 'APPROVED', sendable: true, components: [{ type: 'BODY', text: 'Hello {{1}}, order {{2}} is ready.' }] },
    { id: 'mock-img', name: 'photo_offer', language: 'en_US', category: 'MARKETING', status: 'APPROVED', sendable: true, components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Hello {{1}}, see this offer.' }] },
    { id: 'mock-pending', name: 'pending_notice', language: 'en_US', category: 'UTILITY', status: 'PENDING', sendable: false, why: 'not_approved', components: [{ type: 'BODY', text: 'Your order is {{1}}.' }] },
    { id: 'mock-rejected', name: 'rejected_notice', language: 'en_US', category: 'UTILITY', status: 'REJECTED', sendable: false, rejected_reason: 'INVALID_FORMAT', components: [{ type: 'BODY', text: 'Please review {{1}}.' }] },
    { id: 'mock-blocked', name: 'interactive_flow', language: 'en_US', category: 'UTILITY', status: 'APPROVED', sendable: false, why: 'buttons', components: [{ type: 'BODY', text: 'Open the flow.' }] },
  ];
  let cloudPeople = [{ number: '919000000001', name: 'Preview Asha', source: 'Preview consent', ts: Date.now() - 86400000 }, { number: '919000000002', name: 'Preview Ravi', source: 'Preview signup', ts: Date.now() - 3600000 }];
  let cloudRuns = cloudConnected ? [
    { id: 'preview-app-closed', name: 'Closed-app run', state: 'paused', reason: 'app_closed', total: 4, counts: { queued: 4, submitting: 0, accepted: 0, sent: 0, delivered: 0, read: 0, failed: 0, unconfirmed: 0, skipped: 0 } },
    { id: 'preview-waiting', name: 'Waiting run', state: 'queued_run', total: 2, counts: { queued: 2, submitting: 0, accepted: 0, sent: 0, delivered: 0, read: 0, failed: 0, unconfirmed: 0, skipped: 0 } },
    { id: 'preview-complete', name: 'Finished run', state: 'complete', total: 3, counts: { queued: 0, submitting: 0, accepted: 1, sent: 0, delivered: 1, read: 0, failed: 0, unconfirmed: 1, skipped: 0 } },
  ] : [];
  let cloudMessages = [];
  const chatRows = [
    { id: '919000000011', number: '919000000011', name: 'Preview Mira', lastText: 'Hi, is this available?', unread: 1, lastAt: Date.now() },
    { id: '919000000012', number: '919000000012', name: 'Preview Ishan', lastText: 'Thanks for the details.', unread: 0, lastAt: Date.now() - 7200000 },
    { id: 'u:preview-13', username: 'preview_customer', name: 'Preview customer', lastText: 'Can I see the catalogue?', unread: 2, lastAt: Date.now() - 1800000 },
  ];
  const cloudEmit = what => cloudEvents.forEach(cb => cb({ type: 'changed', what }));
  setInterval(() => cloudRuns.filter(run => run.state === 'running').forEach(run => {
    run.counts.queued = Math.max(0, (run.counts.queued || 0) - 1);
    run.counts.sent = Math.min(run.total, (run.counts.sent || 0) + 1);
    if (run.counts.sent >= run.total) run.state = 'complete';
    cloudEmit('broadcast');
  }), 2500);
  Object.assign(known, {
    cloudapi: async (method, args = {}) => {
      if (cloudMode === 'error') return { ok: false, code: 'offline' };
      if (cloudMode === 'other' && method !== 'status' && method !== 'optoutsSet') return { ok: false, code: 'other_window' };
      if (method === 'status') return { ok: true, connected: cloudConnected, tokenSaved: cloudConnected, displayNumber: '+1 202 555 0142', verifiedName: 'Preview Workshop', webhookUrl: 'https://wa-crm.in/api/cloudapi/webhook/preview', phoneNumberId: cloudConnected ? '100000000000001' : '', wabaId: cloudConnected ? '200000000000002' : '', verifyToken: 'mock-verify-token', verifiedAt: '', lastEventAt: cloudConnected ? Date.now() : '', lastError: cloudMode === 'other' ? 'other_window' : '', lockOwner: cloudMode !== 'other', unread: chatRows.reduce((sum, row) => sum + row.unread, 0), running: null };
      if (method === 'optoutsSet') { cloudEmit('status'); return { ok: true, count: (args.list || []).length }; }
      if (method === 'connect') { cloudConnected = true; cloudEmit('status'); return { ok: true, connected: true, phoneNumberId: args.phoneNumberId, wabaId: args.wabaId}; }
      if (method === 'disconnect') { cloudConnected = false; if (args.wipe) { cloudPeople = []; cloudRuns = []; cloudMessages = []; } cloudEmit('status'); return { ok: true }; }
      if (!cloudConnected) return { ok: false, code: 'not_connected' };
      if (method === 'subscribe') { cloudEmit('status'); return { ok: true }; }
      if (method === 'health') { cloudEmit('status'); return { ok: true, rows: [['relay', 'ok', 'reachable'], ['webhook', 'bad', 'unverified'], ['last_event', 'ok', 'received', Date.now()], ['app_secret', 'ok', 'signature'], ['token', 'ok', 'works'], ['expiry', 'warn', 'temporary', new Date(Date.now() + 604800000).toISOString()], ['number_status', 'ok', 'CONNECTED'], ['quality', 'ok', 'quality_rating', 'GREEN'], ['messaging_limit', 'unknown', 'limit'], ['platform', 'ok', 'CLOUD_API'], ['subscribed', 'bad', 'not_subscribed']].map(([id, state, code, value]) => ({ id, state, code, value })) }; }
      if (method === 'templates') return { ok: true, templates: cloudTemplates };
      if (method === 'templatesRefresh') { cloudEmit('templates'); return { ok: true, templates: cloudTemplates }; }
      if (method === 'templateCreate') { const template = { id: 'mock-new-' + Date.now(), name: args.name, language: args.language, category: args.category, status: 'PENDING', sendable: false, why: 'not_approved', components: [{ type: 'BODY', text: args.body }] }; cloudTemplates.push(template); cloudEmit('templates'); return { ok: true, template }; }
      if (method === 'rates') return { ok: true, rates: { currency: 'INR', gst: 18, asOf: '2026-10-01', byPrefix: { '91': { marketing: 0.86, utility: 0.12 }, '65': { utility: 0.1 } } } };
      if (method === 'ratesSet') { cloudEmit('status'); return { ok: true, rates: args.rates }; }
      if (method === 'optins') return { ok: true, people: cloudPeople };
      if (method === 'optinAdd') { let added = 0; const invalid = []; for (const p of args.people || []) { const n = String(p.number || '').replace(/\D/g, ''); if (n.length < 10 || n.length > 15) invalid.push(p.number); else { cloudPeople.push({ ...p, number: n, source: args.source, ts: Date.now() }); added++; } } cloudEmit('status'); return { ok: true, added, invalid }; }
      if (method === 'optinRemove') { cloudPeople = cloudPeople.filter(p => !(args.numbers || []).some(n => String(n).replace(/\D/g, '') === p.number)); cloudEmit('status'); return { ok: true, removed: args.numbers || [] }; }
      if (method === 'preview') {
        const seen = new Set(); const excluded = { invalid: 0, duplicate: 0, no_optin: 0, opted_out: 0 };
        const eligible = (args.audience || []).filter(person => { const number = String(person.number || person.jid || '').replace(/@.*/, '').replace(/\D/g, ''); if (number.length < 10) { excluded.invalid++; return false; } if (seen.has(number)) { excluded.duplicate++; return false; } seen.add(number); if (!cloudPeople.some(item => item.number === number)) { excluded.no_optin++; return false; } if (number.endsWith('00003')) { excluded.opted_out++; return false; } return true; });
        return { ok: true, eligible: eligible.length, excluded, sample: eligible.slice(0, 3).map(p => ({ ...p, text: `Hello ${p.name || args.nameFallback || 'there'}, your offer is ready.` })), estimate: { count: eligible.length, unpriced: 0, amountUnits: eligible.length * 8600, gstUnits: eligible.length * 1548, totalUnits: eligible.length * 10148, currency: 'INR' } };
      }
      if (method === 'broadcastCreate') {
        if (args.name === 'changed') return { ok: false, code: 'changed', preview: { eligible: Math.max(0, args.confirm.eligible - 1), excluded: { invalid: 0, duplicate: 0, no_optin: 1, opted_out: 0 }, sample: [], estimate: { totalUnits: 2000, gstUnits: 360, unpriced: 0, currency: 'INR' } } };
        const id = 'preview-run-' + Date.now(); cloudRuns.push({ id, name: args.name, state: 'running', total: args.confirm.eligible, counts: { queued: args.confirm.eligible, submitting: 0, accepted: 0, sent: 0, delivered: 0, read: 0, failed: 0, unconfirmed: 0, skipped: 0 } }); cloudEmit('broadcast'); return { ok: true, id, state: 'running' };
      }
      if (method === 'broadcasts') return { ok: true, broadcasts: cloudRuns };
      if (method === 'broadcast') { const run = cloudRuns.find(item => item.id === args.id); const rows = Object.entries(run?.counts || {}).flatMap(([status, count]) => Array.from({ length: count }, (_, i) => ({ status, reason: '', code: '', replied: false, recipient: { number: '9190000001' + String(i).padStart(2, '0'), name: 'Preview person ' + (i + 1) } }))).filter(row => !args.filter || row.status === args.filter); return { ok: true, total: rows.length, counts: run?.counts || {}, rows: rows.slice(args.offset || 0, (args.offset || 0) + (args.limit || 50)) }; }
      if (method.startsWith('broadcast')) { const run = cloudRuns.find(item => item.id === args.id); if (run) { if (method === 'broadcastPause') run.state = 'paused'; if (method === 'broadcastResume') run.state = 'running'; if (method === 'broadcastCancel') run.state = 'cancelled'; cloudEmit('broadcast'); } return { ok: true, id: args.id, state: run?.state || 'running' }; }
      if (method === 'chats') return { ok: true, chats: chatRows.filter(item => !args.q || (item.name + item.lastText).toLowerCase().includes(String(args.q).toLowerCase())) };
      if (method === 'chat') { const row = chatRows.find(item => item.id === args.id) || chatRows[0]; const messages = row.id === '919000000011' ? [{ type: 'in', text: 'Hi, is this available?', ts: Date.now() - 60000 }, ...['accepted', 'sent', 'delivered', 'read', 'failed', 'unconfirmed', 'skipped'].map(status => ({ type: 'out', text: 'Preview ' + status, status, ts: Date.now() - 50000 })), { type: 'in', text: 'Photo', media: { type: 'image' }, ts: Date.now() - 40000 }, ...cloudMessages] : [{ type: 'in', text: row.lastText, ts: row.lastAt }]; return { ok: true, id: row.id, number: row.number, username: row.username, name: row.name, windowUntil: row.id === '919000000012' ? Date.now() - 1 : Date.now() + 3600000, optedOut: row.id === 'u:preview-13', messages }; }
      if (method === 'markRead') { const row = chatRows.find(item => item.id === args.id); if (row) row.unread = 0; cloudEmit('chats'); return { ok: true }; }
      if (method === 'reply') { await new Promise(resolve => setTimeout(resolve, 1500)); const status = args.text === 'fail' ? 'failed' : args.text === 'slow' ? 'unconfirmed' : 'accepted'; cloudMessages.push({ type: 'out', text: args.text, status, ts: Date.now() }); cloudEmit('chats'); return status === 'failed' ? { ok: false, code: 'server' } : status === 'unconfirmed' ? { ok: false, code: 'unconfirmed' } : { ok: true, status }; }
      return { ok: false, code: 'bad_method' };
    },
    onCloudapi: (cb) => { cloudEvents.push(cb); return () => { cloudEvents = cloudEvents.filter(x => x !== cb); }; },
  });
  const cfLeads = Array.from({ length: 3 }, (_, i) => ({ id: `preview-${i + 1}`, name: `Preview Lead ${i + 1}`, phone: `9190000000${String(i + 1).padStart(2, '0')}`, igUsername: `preview${i + 1}`, stage: 'new', status: 'open', consentAt: new Date().toISOString(), updatedAt: new Date().toISOString(), optedOut: false }));
  Object.assign(known, {
    commentflowStatus: async () => ({ ok: true, connected: cfConnected, ...(cfConnected ? { connectionId: cfId } : {}) }),
    commentflowConnect: async (key) => { if (!/^cfw_live_[A-Za-z0-9_-]{16,200}$/.test(String(key || '').trim())) return { ok: false, code: 'bad_format' }; cfConnected = true; cfCursor = 0; return { ok: true, connectionId: cfId }; },
    commentflowTest: async () => ({ ok: cfConnected, ...(cfConnected ? {} : { code: 'not_connected' }) }),
    commentflowPage: async ({ cursor = '', limit = 100 } = {}) => { if (!cfConnected) return { ok: false, code: 'not_connected' }; const at = Number(cursor) || 0, data = cfLeads.slice(at, at + Math.min(100, limit)); cfCursor = at + data.length; return { ok: true, data, nextCursor: String(cfCursor), hasMore: cfCursor < cfLeads.length }; },
    commentflowSendOptouts: async (phones) => ({ ok: cfConnected, saved: Array.isArray(phones) ? phones.length : 0 }),
    commentflowDisconnect: async () => { cfConnected = false; return { ok: true }; },
  });
  window.ott = new Proxy(known, {
    get(t, k) {
      if (k in t) return t[k];
      if (typeof k === 'string' && k.startsWith('on')) return () => () => {};
      return async () => null;
    },
  });
})();

// Demo groups returned by Group Broadcast's "Fetch groups".
const DEMO_GROUPS = [
  ['Delhi Wholesale Traders', 248, true, false], ['Mumbai Retail Network', 512, false, false], ['Saree Resellers India', 1024, false, true],
  ['Kurti Dropshipping Hub', 389, true, true], ['Surat Textile Market', 731, false, false], ['Family', 18, true, false],
  ['Jaipur Handicraft Buyers', 156, false, false], ['Ladies Wear B2B', 640, true, false], ['Bangalore Boutique Owners', 97, false, false],
  ['Festive Offers Daily', 1012, true, true], ['Cotton Fabric Deals', 274, false, false], ['Reseller Community', 2300, false, false, true],
  ['Kolkata Garments Group', 433, false, true], ['Office Team', 12, true, false], ['Hyderabad Ethnic Wear', 188, false, false],
  ['Lucknow Chikan Buyers', 302, true, false], ['Wedding Collection Leads', 145, true, false], ['Online Sellers Club', 877, false, false],
  ['Pune Fashion Retailers', 211, false, false], ['Ahmedabad Kurta Market', 359, false, false],
].map(([name, size, admin, announce, community], i) => ({ id: '1203630' + (41000 + i) + '@g.us', name, size, admin, announce, community: !!community }));

// A fake linked account so feature panels open. ?noacc=1 shows the empty state instead.
(function () {
  const q = new URLSearchParams(location.search);
  if (q.has('noacc')) { localStorage.removeItem('ott_accounts'); return; }
  if (!localStorage.getItem('ott_accounts')) localStorage.setItem('ott_accounts', JSON.stringify([{ id: 'apreview', name: 'Demo Business' }]));
  // <webview> only exists in Electron; stand in with an element that answers every call with null.
  const fake = {
    executeJavaScript(expr) {
      expr = String(expr || '');
      if (expr.includes("s:'load',me:null")) return Promise.resolve({ s: 'connected', me: '919812345678', leads: [], incoming: [], cmds: [], acts: [], owners: [], hooked: true });
      if (expr.includes('isAuthenticated')) return Promise.resolve(true);
      if (expr.includes('__ott_gb_fetch')) return Promise.resolve(DEMO_GROUPS);
      if (expr.includes('sendTextMessage') || expr.includes('sendFileMessage')) return new Promise((r) => setTimeout(() => r({ ok: Math.random() > 0.08 }), 300));
      return Promise.resolve(null);
    },
    send() {}, reload() {}, openDevTools() {}, isLoading() { return false; }, getWebContentsId() { return 0; },
    getURL() { return 'https://web.whatsapp.com/'; }, setAudioMuted() {},
  };
  // Custom elements need a hyphen, so <webview> cannot be defined; decorate it on creation.
  const create = document.createElement.bind(document);
  document.createElement = (tag, o) => {
    const n = create(tag, o);
    if (String(tag).toLowerCase() === 'webview') {
      Object.assign(n, fake);
      n.innerHTML = '<div style="display:flex;height:100%;align-items:center;justify-content:center;color:#6b7280;font:14px system-ui">WhatsApp Web loads here in the real app</div>';
    }
    return n;
  };
})();
