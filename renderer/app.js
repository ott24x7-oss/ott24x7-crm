// ================= helpers =================
const $ = (s, r = document) => r.querySelector(s);
const el = (t, p = {}, ...kids) => {
  const props = {}, attrs = [];
  for (const k in p) (k.includes('-') ? attrs.push([k, p[k]]) : (props[k] = p[k]));
  const n = Object.assign(document.createElement(t), props);
  for (const [k, v] of attrs) if (v != null && v !== false) n.setAttribute(k, v === true ? '' : String(v));
  for (const [k, v] of Object.entries(p.style || {})) k.startsWith('--') ? n.style.setProperty(k, v) : (n.style[k] = v);
  for (const c of kids) if (c != null) n.append(c.nodeType ? c : document.createTextNode(c));
  return n;
};
const svg = (d) => { const s = document.createElement('span'); s.style.display = 'inline-flex'; s.innerHTML = d; return s.firstChild; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let licLocked = true;
let appEntered = false;
// Keys mirrored to a durable file in userData so they survive every app update.
// Everything the user would be upset to lose must be written to the durable file store
// in userData, not just localStorage — localStorage does not survive a profile reset.
const PERSIST_KEYS = ['ott_theme', 'ott_lic_ok', 'ott_lic_exp', 'ott_quick', 'ott_offers', 'ott_leads', 'ott_lead_seqs',
  'ott_invoice_cfg', 'ott_invoices', 'ott_invoice_items',
  'ott_reminders', 'ott_schedule', 'ott_memberadd', 'ott_sig', 'ott_notes', 'ott_books', 'ott_deals', 'ott_deal_cfg',
  'ott_msg_sound', 'ott_gb', 'ott_audiences', 'ott_sent_log', 'ott_bcast_jobs', 'ott_optout',
  'ott_voice_on', 'ott_voice_lang', 'ott_voice_heard', 'ott_cf_state'];
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { try { toast('Storage full — attachment too large for a saved item', 'err'); } catch (_) {} return false; }
    if (PERSIST_KEYS.includes(k) && window.ott && ott.persistSave) ott.persistSave(k, v);
    return true;
  },
};
// Restore durable data (file wins; else migrate existing localStorage → file).
async function restorePersisted() {
  for (const key of PERSIST_KEYS) {
    try {
      const fv = await ott.persistLoad(key);
      if (fv != null) localStorage.setItem(key, JSON.stringify(fv));
      else { const ls = store.get(key, null); if (ls != null) await ott.persistSave(key, ls); }
    } catch (_) {}
  }
}
let toastTimer;
function toast(msg, kind = 'ok') { const t = $('#toast'); t.textContent = msg; t.className = 'toast ' + kind; clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.className = 'toast hidden'), 2600); }
function downloadCsv(name, rows, cols) {
  const csv = [cols.join(','), ...rows.map(r => cols.map(c => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = el('a', { href: url, download: name }); a.click(); URL.revokeObjectURL(url);
}
const digits = (s) => s.replace(/\D/g, '');

const IC = {
  deal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.6 13.4 12 22l-9-9V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
  save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v13"/></svg>',
  broadcast: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>',
  bot: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="8" width="18" height="12" rx="2"/><path d="M12 8V4M8 4h8"/><circle cx="9" cy="14" r="1"/><circle cx="15" cy="14" r="1"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
  reply: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 5 5v3"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/></svg>',
  filter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 3H2l8 9.5V19l4 2v-8.5L22 3z"/></svg>',
  group: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="7" r="3"/><circle cx="17" cy="9" r="2.4"/><path d="M2 20a6 6 0 0 1 12 0M14.5 20a5 5 0 0 1 7 0"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1"/><path d="M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4 20-7z"/></svg>',
  languages: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 8h9M9 4v4c0 4-2 7-5 8"/><path d="M9 12c1 3 3 5 6 6"/><path d="M13 20l4-9 4 9M14.5 17h5"/></svg>',
  pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>',
  chats: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M7 9h10M7 13h6"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
  rocket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/></svg>',
  lead: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>',
  invoice: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9 13h6M9 17h6M9 9h1"/></svg>',
  extract: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>',
  status: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/></svg>',
};

const FEATURES = [
  { id: 'home', name: 'Home', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/></svg>', impl: true },
  { id: 'chatfilters', name: 'Chat Filters', icon: IC.chats, impl: true, sub: [['all', 'All'], ['unread', 'Unread'], ['groups', 'Groups'], ['chats', 'Chats'], ['contacts', 'Contacts'], ['noncontacts', 'Non-contacts'], ['label', 'By Label (Business)']] },
  { id: 'leads', name: 'Lead Manager', icon: IC.lead, impl: true },
  { id: 'invoice', name: 'Invoice', icon: IC.invoice, impl: true },
  { id: 'broadcast', name: 'Broadcast', icon: IC.broadcast, impl: true },
  { id: 'cloudapi', name: 'Cloud API', icon: IC.chats, impl: true },
  { id: 'gbroadcast', name: 'Group Broadcast', icon: IC.group, impl: true },
  { id: 'autoreply', name: 'Autoreply BOT', icon: IC.bot, impl: true },
  { id: 'guard', name: 'Group Guard', icon: IC.shield, impl: true },
  { id: 'schedule', name: 'Schedule', icon: IC.clock, impl: true },
  { id: 'reminder', name: 'Reminder', icon: IC.bell, impl: true },
  { id: 'quick', name: 'Quick Replies', icon: IC.reply, impl: true },
  { id: 'extractor', name: 'Data Extractor', icon: IC.users, impl: true },
  { id: 'filter', name: 'Number Filter', icon: IC.filter, impl: true },
  { id: 'grouputils', name: 'Group Utilities', icon: IC.group, impl: true },
  { id: 'memberadd', name: 'Add Members', icon: IC.users, impl: true },
  { id: 'groupextract', name: 'Group Extractor', icon: IC.extract, impl: true },
  { divider: 'Tools' },
  { id: 'status', name: 'WhatsApp Status', icon: IC.status, impl: true },
  { id: 'autopost', name: 'Auto Offer Post', icon: IC.rocket, impl: true },
  { id: 'blur', name: 'Blur Settings', icon: IC.eye, impl: true },
  { id: 'link', name: 'Link Generator', icon: IC.link, impl: true },
  { id: 'direct', name: 'Send Direct Message', icon: IC.send, impl: true },
  { id: 'translate', name: 'Message Translation', icon: IC.languages, impl: true },
  { id: 'signature', name: 'Message Signature', icon: IC.pen, impl: true },
  { id: 'optout', name: 'STOP Opt-out', icon: IC.shield, impl: true },
  { id: 'deals', name: 'Deals & Renewals', icon: IC.deal, impl: true },
  { id: 'books', name: 'Sales & Expenses', icon: IC.rocket, impl: true },
  { id: 'notes', name: 'Chat Notes', icon: IC.pen, impl: true },
  { id: 'backup', name: 'Backup & Restore', icon: IC.save, impl: true },
];
// Sidebar grouping (owner's review): the four jobs a shop owner actually does.
// Anything not listed here falls into Tools, so a new feature can never go missing.
const RAIL_GROUPS = [
  ['sell', 'Sell', ['broadcast', 'gbroadcast', 'autopost', 'status', 'cloudapi']],
  ['reply', 'Reply', ['autoreply', 'quick', 'schedule', 'reminder']],
  ['manage', 'Manage', ['leads', 'deals', 'invoice', 'notes']],
];

// ================= boot / license =================
let engineSrc = '';
let trialInfo = { isTrial: false, expiresAt: null };
// WhatsApp's chat-list filter stopped returning groups on some current Web builds even though
// the group store is populated. Keep the resolver in the webview so every group feature uses
// the same compatibility path: the dedicated group query first, then a filtered full chat list.
const GROUPS_BOOTSTRAP = `(() => {
  window.__ottListGroups = async function () {
    const isGroup = (x) => {
      const id = x && x.id;
      return !!(id && (id.server === 'g.us' || String(id._serialized || '').endsWith('@g.us')
        || (typeof id.isGroup === 'function' && id.isGroup()) || x.isGroup === true));
    };
    let groups = [];
    try {
      if (window.WPP && WPP.group && typeof WPP.group.getAllGroups === 'function') {
        groups = await WPP.group.getAllGroups();
      }
    } catch (_) {}
    try {
      if ((!groups || !groups.length) && WPP.chat && typeof WPP.chat.list === 'function') {
        groups = (await WPP.chat.list()).filter(isGroup);
      }
    } catch (_) {}
    return (groups || []).filter(isGroup);
  };
})();`;
// Filled from ott.config() at boot; see brand.js. Defaults are only what shows in the
// split second before config resolves.
const BRAND = { name: 'WA-CRM', company: 'WA-CRM', slug: 'wa-crm', site: '', buyUrl: '', hasUpdates: true };
let BUY_URL = '';
let APP_SERVER = '';   // licence server origin, from app:config
window.addEventListener('DOMContentLoaded', async () => {
  $('#deviceId').textContent = (await ott.deviceId()).slice(0, 12) + '…';
  const saved = await ott.licenseLoad();
  if (saved) {
    $('#licenseKey').value = saved;
    const r = await safe(() => ott.licenseValidate(saved));
    if (r && r.valid && r.trusted) {
      trialInfo = { isTrial: saved.startsWith('TRIAL-'), expiresAt: r.expiresAt || null };
      store.set('ott_lic_ok', Date.now());          // last time the server actually said yes
      store.set('ott_lic_exp', r.expiresAt || '');  // shown when the Licensed pill is clicked
      return enterApp();
    }
    // Unreachable, but this licence verified recently. Let them work. Requiring the server
    // on every launch means a customer on a bad connection cannot open software they paid
    // for; the next reachable launch re-checks, and a revoked licence still locks then.
    if (r && r.netFail) {
      const okAt = Number(store.get('ott_lic_ok', 0)) || 0;
      const age = Date.now() - okAt;
      const exp = store.get('ott_lic_exp', '');
      const expiry = exp ? new Date(exp).getTime() : 0;
      if (okAt && age >= -86400000 && age < 7 * 86400000 && !(expiry && Date.now() >= expiry)) {
        trialInfo = { isTrial: saved.startsWith('TRIAL-'), expiresAt: exp || null };
        toast('Working offline — could not reach the licence server', 'err');
        return enterApp();
      }
    }
    // Could not reach the server at all. The gate still has to close - an unverifiable
    // licence is not a valid one - but say what actually happened, because "activate this
    // device" in front of someone who activated it months ago reads as lost data.
    if (r && r.netFail) {
      showGate();
      const m = $('#gateMsg'); m.className = 'msg err';
      m.textContent = 'Cannot reach the licence server. Check your internet connection, then press Activate.';
      return;
    }
  }
  showGate();
});
function showGate() { $('#gate').classList.remove('hidden'); $('#app').classList.add('hidden'); }

// The badge used to be a hardcoded string in index.html, so it still read v0.30.0 after
// every later release and made a successful update look like it had not installed.
try {
  ott.config().then((c) => {
    if (c && c.server) APP_SERVER = String(c.server).replace(/\/+$/, '');
    if (c && c.brand) {
      Object.assign(BRAND, c.brand);
      BUY_URL = BRAND.buyUrl || '';
      document.title = BRAND.name;
      const bn = document.querySelector('.brand-name');
      if (bn) bn.textContent = BRAND.name;
      const gt = document.getElementById('gateTitle');
      if (gt) gt.textContent = BRAND.name;
      const gl = document.querySelector('.gate-logo');
      if (gl && BRAND.logoMark) { gl.src = '../assets/' + BRAND.logoMark; gl.alt = BRAND.name; }
      document.querySelectorAll('img[src*="logo-mark"]').forEach((i) => {
        if (BRAND.logoMark) i.src = '../assets/' + BRAND.logoMark;
      });
    }
    const n = $('#verBadge');
    if (n && c && c.version) { APP_VERSION = String(c.version); n.textContent = 'v' + APP_VERSION; }
  }).catch(() => {});
} catch (e) {}

// ---- Auto-update wiring (registered at load so the popup event is never missed) ----
let APP_VERSION = '';
let _updChecking = false;
let _verPop = null;
try {
  ott.onUpdateAvailable(d => { _updChecking = false; showVersionUpdate(d.version, d.manual); });
  ott.onUpdateProgress(d => setUpdateProgress(d.percent));
  ott.onUpdateDownloaded(() => setUpdateDownloaded());
  ott.onUpdateNone(() => {
    if (_verPop || _updChecking) setVersionStatus('You are on the latest version.', false);
    _updChecking = false;
  });
  ott.onUpdateError((d) => {
    const msg = (d && d.message) || 'Update check failed. Check your connection.';
    if (_upd && _upd.downloading) { showUpdateFailed(msg); return; }
    if (_verPop || _updChecking) setVersionStatus(msg, true);
    _updChecking = false;
  });
} catch (_) {}
// Click the version pill to open the version popup and check for updates.
window.addEventListener('DOMContentLoaded', () => {
  // The stylesheet's :root fallbacks are the old dark chrome; the licence gate renders
  // before enterApp applies the saved palette, so without this the first screen flashes
  // dark and then snaps light. Theme first, everything else after.
  try { applyTheme(store.get('ott_theme', 'midnight'), false); } catch (e) {}
  const v = document.querySelector('.ver');
  if (v) {
    v.style.cursor = 'pointer';
    v.title = 'Software version and updates';
    v.style.textDecoration = 'underline dotted';
    v.addEventListener('click', () => {
      _updChecking = true;
      openVersionPopup();
      try { ott.checkUpdate && ott.checkUpdate(); } catch (_) { setVersionStatus('Update check failed. Check your connection.', true); }
    });
  }
  const soundBtn = document.getElementById('soundBtn');
  if (soundBtn) {
    paintSoundBtn();
    soundBtn.addEventListener('click', () => {
      const on = store.get('ott_msg_sound', true) === false;
      store.set('ott_msg_sound', on);
      paintSoundBtn();
      pushMsgSound();
      toast(on ? 'Message sound on' : 'Message sound off');
    });
  }
});

// Start (or resume) a device-bound 7-day free trial.
async function startTrial() {
  const m = $('#gateMsg'); m.className = 'msg'; m.textContent = 'Starting free trial…';
  const r = await safe(() => ott.licenseTrial());
  if (!r) { m.className = 'msg err'; m.textContent = 'Cannot reach the licence server.'; return; }
  if (r.netFail) {
    m.className = 'msg err';
    m.textContent = 'Cannot reach the licence server — check your internet connection and try again.';
    return;
  }
  if (r.valid && r.trusted) {
    await ott.licenseSave(r.key);
    store.set('ott_lic_ok', Date.now()); store.set('ott_lic_exp', r.expiresAt || '');
    trialInfo = { isTrial: true, expiresAt: r.expiresAt || null };
    m.className = 'msg ok'; m.textContent = 'Free trial started!';
    setTimeout(enterApp, 350);
  } else if (r.reason === 'trial_expired') {
    m.className = 'msg err'; m.textContent = 'Your free trial has already been used on this device. Please buy a license.';
  } else {
    m.className = 'msg err'; m.textContent = 'Could not start trial: ' + String(r.reason || 'error').replace(/_/g, ' ');
  }
}

// Plans dialog, opened from the licence gate. Prices come from the licence server's shop
// cards (the same list wa-crm.in shows), so the app can never quote a stale price.
// White-label builds have their own buy page and pricing, so they skip the dialog.
let plansCache = null;
async function showProductCard() {
  if (!BRAND.hasUpdates || !APP_SERVER) { if (BUY_URL) ott.openExternal(BUY_URL); return; }
  $('#productCardSection').classList.remove('hidden');
  const grid = $('#plansGrid');
  if (!plansCache) {
    try {
      const r = await fetch(APP_SERVER + '/api/shop/cards', { cache: 'no-store' });
      const d = r.ok ? await r.json() : null;
      plansCache = ((d && d.cards) || []).filter((c) => !c.hidden && c.kind !== 'reseller' && c.platform !== 'extension');
    } catch { plansCache = null; }
  }
  grid.textContent = '';
  if (!plansCache || !plansCache.length) {
    grid.append(el('div', { className: 'pc-loading' },
      el('div', { className: 'muted' }, 'Could not load plans. Check your internet connection.'),
      el('button', { className: 'btn small', onclick: () => ott.openExternal(planUrl()) }, 'Open pricing page')));
    return;
  }
  grid.style.setProperty('--n', String(Math.min(plansCache.length, 3)));
  for (const c of plansCache) {
    const price = c.price > 0 ? (c.currency === 'INR' || !c.currency ? '₹' : c.currency + ' ') + Number(c.price).toLocaleString('en-IN') : 'Contact us';
    grid.append(el('div', { className: 'license-card' + (c.featured ? ' popular' : '') },
      c.featured ? el('div', { className: 'popular-badge' }, 'Most popular') : null,
      el('div', { className: 'license-card-header' }, el('h3', {}, c.name), c.tag ? el('p', { className: 'muted' }, c.tag) : null),
      el('div', { className: 'license-price' }, el('span', { className: 'price-main' }, price), c.period ? el('span', { className: 'price-annual' }, c.period) : null),
      el('ul', { className: 'license-features' }, ...(c.features || []).map((f) => el('li', {}, el('span', { className: 'lf-tick' }, '✓'), f))),
      el('button', { className: 'btn block ' + (c.featured ? 'primary' : ''), onclick: () => ott.openExternal(planUrl(c.id)) }, c.cta || 'Buy now')));
  }
}
function planUrl(id) { return APP_SERVER + (id ? '/?buy=' + encodeURIComponent(id) : '/') + '#pricing'; }
function hideProductCard() { $('#productCardSection').classList.add('hidden'); }

// Trial banner (bottom pill) — shows remaining days while on trial.
function updateTrialBanner() {
  const bar = $('#trialBanner'); if (!bar) return;
  if (!trialInfo.isTrial || !trialInfo.expiresAt) { bar.classList.add('hidden'); return; }
  const days = Math.max(0, Math.ceil((new Date(trialInfo.expiresAt) - Date.now()) / 86400000));
  $('#trialDays').textContent = days === 1 ? '1 day' : days + ' days';
  bar.classList.remove('hidden');
}

// Re-validate the license periodically; lock the app if it was suspended/revoked.
let lastLicenseServerCheck = 0;
async function recheckLicense(force = false) {
  const now = Date.now();
  const exp = store.get('ott_lic_exp', '');
  const expiry = exp ? new Date(exp).getTime() : 0;
  const knownExpired = !!expiry && Number.isFinite(expiry) && now >= expiry;
  if (!force && now - lastLicenseServerCheck < (knownExpired && !licLocked ? 60000 : 300000)) return;
  let key = null;
  try { key = await ott.licenseLoad(); } catch (_) { key = null; }
  if (!key) {
    const okAt = Number(store.get('ott_lic_ok', 0)) || 0;
    const age = now - okAt;
    if (knownExpired) lockApp('expired');
    else if (!okAt || age < -86400000 || age >= 7 * 86400000) lockApp('offline');
    return;
  }
  lastLicenseServerCheck = Date.now();
  const r = await safe(() => ott.licenseValidate(key));
  let currentKey = null;
  try { currentKey = await ott.licenseLoad(); } catch (_) {}
  if (currentKey !== key) return;
  if (r && r.valid && r.trusted) {
    store.set('ott_lic_ok', Date.now()); store.set('ott_lic_exp', r.expiresAt || '');
    trialInfo = { isTrial: key.startsWith('TRIAL-'), expiresAt: r.expiresAt || null };
    if (licLocked) enterApp();
    return;
  }
  if (r && r.netFail) {
    const exp = store.get('ott_lic_exp', '');
    const expiry = exp ? new Date(exp).getTime() : 0;
    const expired = !!expiry && Number.isFinite(expiry) && Date.now() >= expiry;
    const okAt = Number(store.get('ott_lic_ok', 0)) || 0;
    const age = Date.now() - okAt;
    if (expired || !okAt || age < -86400000 || age >= 7 * 86400000) lockApp(expired ? 'expired' : 'offline');
    return;
  }
  if (r && (r.valid === false || r.trusted === false)) lockApp(r.reason);
}
// The Licensed pill answers the question it always begged: licensed until when?
async function showLicenceInfo() {
  const key = await ott.licenseLoad().catch(() => null);
  const exp = store.get('ott_lic_exp', '');
  const okAt = Number(store.get('ott_lic_ok', 0)) || 0;
  const lines = [];
  if (trialInfo.isTrial) {
    const days = trialInfo.expiresAt ? Math.max(0, Math.ceil((new Date(trialInfo.expiresAt) - Date.now()) / 86400000)) : 0;
    lines.push('Free trial — ' + (days === 1 ? '1 day' : days + ' days') + ' left');
  } else if (exp) {
    const days = Math.max(0, Math.ceil((new Date(exp) - Date.now()) / 86400000));
    lines.push('Valid until ' + new Date(exp).toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })
      + ' (' + (days === 1 ? '1 day' : days + ' days') + ' left)');
  } else {
    lines.push('Lifetime licence — no expiry');
  }
  if (key) lines.push('Key ending in …' + String(key).slice(-6));
  if (okAt) lines.push('Last verified ' + Math.max(1, Math.round((Date.now() - okAt) / 60000)) + ' min ago');
  const done = () => scrim.remove();
  const scrim = el('div', { className: 'modal-scrim', onclick: (e) => { if (e.target === scrim) done(); } },
    el('div', { className: 'modal-box', style: { width: '380px', textAlign: 'left' } },
      el('b', {}, 'Your licence'),
      el('div', { style: { marginTop: '8px', lineHeight: '1.8' } }, ...lines.map((l) => el('div', {}, l))),
      el('div', { className: 'row', style: { marginTop: '10px' } },
        el('button', { className: 'btn small primary', onclick: done }, 'Close'),
        el('button', { className: 'btn small ghost', onclick: async (e) => {
          e.target.textContent = 'Checking…';
          await recheckLicense(true);
          done(); showLicenceInfo();
        } }, 'Re-check now'))));
  document.body.append(scrim);
}

function lockApp(reason) {
  licLocked = true;
  try { ott.setLicenseLock(true); } catch (_) {}
  document.querySelectorAll('#waStage webview').forEach((w) => { try { w.executeJavaScript('window.__ott_lic_locked=true').catch(() => {}); } catch (_) {} });
  $('#app').classList.add('hidden'); $('#gate').classList.remove('hidden');
  $('#trialBanner')?.classList.add('hidden');
  const m = $('#gateMsg'); m.className = 'msg err';
  if (reason === 'expired' || reason === 'trial_expired') {
    m.textContent = 'Your plan or trial has ended. Messages and schedules are stopped. Your data is safe. Buy or enter a new licence to continue.';
  } else {
    m.textContent = 'License ' + String(reason || 'invalid').replace(/_/g, ' ') + ' — contact your provider.';
  }
}

// ---- Version + update popup ----
// Clicking the version in the top bar opens this. A newer release uses the same card,
// so the check result is never only a toast that disappears.
let _upd = null;
function closeVersionPopup() {
  if (!_verPop) return;
  try { _verPop.scrim.remove(); } catch (_) {}
  _verPop = null;
}
function openVersionPopup() {
  if (_upd) closeUpd();
  if (_verPop) return;
  const status = el('div', { className: 'muted', style: { margin: '8px 0 0', lineHeight: '1.5' } }, 'Checking for updates…');
  const actions = el('div', { className: 'row', style: { justifyContent: 'center', marginTop: '12px' } },
    el('button', { className: 'btn ghost', onclick: closeVersionPopup }, 'Close'));
  const scrim = el('div', { className: 'modal-scrim' });
  scrim.onclick = (e) => { if (e.target === scrim) closeVersionPopup(); };
  scrim.append(el('div', { className: 'modal-box', style: { width: '400px', textAlign: 'center' } },
    el('h3', {}, 'Software version'),
    el('div', { className: 'ver-now' }, 'v' + (APP_VERSION || '…')),
    el('div', { className: 'muted', style: { fontSize: '12.5px' } }, BRAND.name),
    status,
    actions));
  document.body.append(scrim);
  _verPop = { scrim, status };
}
function setVersionStatus(text, bad) {
  if (!_verPop) openVersionPopup();
  if (!_verPop || !_verPop.status) return;
  _verPop.status.textContent = text;
  _verPop.status.className = bad ? 'msg err' : 'muted';
  _verPop.status.style.margin = '8px 0 0';
}
function showVersionUpdate(version, manual) {
  try { const vb = document.getElementById('verBadge'); if (vb) { vb.classList.add('has-update'); vb.title = 'Update available — v' + (version || ''); } } catch (_) {}
  closeVersionPopup();
  showUpdatePopup(version, manual);
}
function showUpdatePopup(version, manual) {
  if (_upd) return;
  const bar = el('div', { className: 'progress', style: { display: 'none', width: '100%' } }); const barI = el('div', { className: 'bar' }); bar.append(barI);
  const pct = el('div', { className: 'muted', style: { fontSize: '12px', display: 'none' } }, '0%');
  // Unsigned/manual builds download the installer in-app and let the user open it when ready;
  // packaged Windows builds use electron-updater and restart directly into the update.
  const here = APP_VERSION ? ('You are on v' + APP_VERSION + '. ') : '';
  const updBtn = el('button', { className: 'btn primary', onclick: () => beginUpdateDownload(updBtn, bar, pct) }, manual ? 'Download' : 'Update now');
  const box = el('div', { className: 'modal-box', style: { width: '400px', textAlign: 'center' } },
    el('h3', {}, 'Update available'),
    el('div', { className: 'ver-now' }, 'v' + (version || '')),
    el('div', { className: 'muted', style: { margin: '6px 0 8px', lineHeight: '1.5' } },
      here + 'Version ' + (version || '') + (manual
        ? ' is out. Download the installer inside ' + BRAND.name + ' and open it when ready.'
        : ' is ready. Install it to get the latest features and fixes.')),
    bar, pct,
    el('div', { className: 'row', style: { justifyContent: 'center', marginTop: '8px' } }, el('button', { className: 'btn ghost', onclick: closeUpd }, 'Later'), updBtn));
  const scrim = el('div', { className: 'modal-scrim' }, box);
  document.body.append(scrim);
  _upd = { scrim, box, barI, pct, btn: updBtn, downloading: false, manual: !!manual };
}
function beginUpdateDownload(btn, bar, pct) {
  if (!_upd) return;
  _upd.downloading = true;
  btn.disabled = true;
  btn.textContent = 'Downloading…';
  bar.style.display = 'block';
  pct.style.display = 'block';
  ott.downloadUpdate();
}
function setUpdateProgress(p) {
  if (!_upd || !_upd.barI || !_upd.pct) return;
  _upd.barI.style.width = p + '%';
  _upd.pct.textContent = p + '%';
  if (p >= 100 && _upd.btn && _upd.downloading) _upd.btn.textContent = 'Checking download…';
}
function showUpdateFailed(msg) {
  if (!_upd || !_upd.box) return;
  _upd.downloading = false;
  _upd.box.innerHTML = '';
  _upd.box.append(
    el('h3', {}, 'Update did not finish'),
    el('div', { className: 'msg err', style: { margin: '8px 0', lineHeight: '1.45', fontSize: '13px' } }, msg || 'The download stopped.'),
    el('div', { className: 'row', style: { justifyContent: 'center' } },
      el('button', { className: 'btn ghost', onclick: closeUpd }, 'Later'),
      el('button', { className: 'btn primary', onclick: () => { closeUpd(); ott.checkUpdate && ott.checkUpdate(); } }, 'Try again')));
}
function setUpdateDownloaded() {
  if (!_upd) showUpdatePopup('');
  if (!_upd || !_upd.box) return;
  const manual = !!_upd.manual;
  _upd.downloading = false;
  _upd.box.innerHTML = '';
  _upd.box.append(el('h3', {}, manual ? 'Installer downloaded' : 'Update ready'),
    el('div', { className: 'muted', style: { margin: '4px 0 10px' } }, manual ? 'The installer is in your Downloads folder.' : 'Restart to apply the update.'),
    el('div', { className: 'row', style: { justifyContent: 'center' } },
      el('button', { className: 'btn ghost', onclick: closeUpd }, 'Later'),
      el('button', { className: 'btn primary', onclick: () => ott.installUpdate() }, manual ? 'Open installer' : 'Restart & update')));
}
function closeUpd() { if (_upd) { _upd.scrim.remove(); _upd = null; } }

// Message sound. The CRM switch and WhatsApp's own Notifications → Sounds switch both
// have to agree before a chime plays. Voice notes inside a chat are not chimes.
function msgSoundOn(crmOn, waSound) {
  if (crmOn === false) return false;
  if (waSound === false) return false;
  return true;
}
function isNotifyChime(info) {
  const row = info || {};
  if (row.controls) return false;
  if (row.inChat) return false;
  const src = String(row.src || '');
  if (/ptt|opus|voice-note|audio-player/i.test(src)) return false;
  const d = Number(row.duration);
  if (d && isFinite(d) && d > 4) return false;
  return true;
}
function paintSoundBtn() {
  const btn = document.getElementById('soundBtn');
  const icon = document.getElementById('soundIcon');
  if (!btn || !icon) return;
  const on = store.get('ott_msg_sound', true) !== false;
  btn.classList.toggle('off', !on);
  btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  btn.title = on ? 'Message sound on — click to mute' : 'Message sound off';
  icon.innerHTML = on
    ? '<path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M16 9a5 5 0 0 1 0 6M19 7a8 8 0 0 1 0 10"/>'
    : '<path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="m22 9-6 6M16 9l6 6"/>';
}
function pushMsgSound() {
  const on = store.get('ott_msg_sound', true) !== false;
  document.querySelectorAll('#waStage webview').forEach((w) => {
    w.executeJavaScript('window.__ott_msg_sound=' + (on ? 'true' : 'false')).catch(() => {});
  });
}
function applyMsgSound(wv) {
  if (!wv) return;
  const on = store.get('ott_msg_sound', true) !== false;
  // Windows plays its own toast sound for every page Notification, and that sound
  // ignores WhatsApp's Sounds switch. Notifications are always silent here. The
  // message chime is WhatsApp's own short audio, and that is what the switches gate.
  const js = '(function(){'
    + 'window.__ott_msg_sound=' + (on ? 'true' : 'false') + ';'
    + 'if(window.__ott_sound_guard)return;'
    + 'window.__ott_sound_guard=true;'
    + 'function prefKey(k){return /notif|sound|pref|setting/i.test(String(k||""));}'
    + 'function note(k,v){var s=String(v==null?"":v);if(!prefKey(k)||s.length>2000)return;'
    + 'if(/sound/i.test(k)&&(s==="false"||s==="0"))window.__ott_wa_sound=false;'
    + 'else if(/sound/i.test(k)&&(s==="true"||s==="1"))window.__ott_wa_sound=true;'
    + 'else if(s.charAt(0)==="{"&&/"(?:sound|playSound|incomingSound|notificationSounds|msgSound)"\\s*:\\s*false/i.test(s))window.__ott_wa_sound=false;'
    + 'else if(s.charAt(0)==="{"&&window.__ott_wa_sound!==false&&/"(?:sound|playSound|incomingSound|notificationSounds|msgSound)"\\s*:\\s*true/i.test(s))window.__ott_wa_sound=true;}'
    + 'function scan(){try{for(var i=0;i<localStorage.length;i++){var k=localStorage.key(i);note(k,localStorage.getItem(k));}}catch(e){}}'
    + 'try{var _set=localStorage.setItem.bind(localStorage);localStorage.setItem=function(k,v){try{note(k,v);}catch(e){}return _set(k,v);};}catch(e){}'
    + 'scan();var _sn=0;var _si=setInterval(function(){scan();if(++_sn>12)clearInterval(_si);},2000);'
    + 'function rowText(t){var row=t&&t.closest?t.closest("label,li,[role=listitem],div"):null;var a=t.getAttribute?t.getAttribute("aria-label"):"";return String(a||(row&&row.innerText)||"").slice(0,180);}'
    + 'function readOn(t){if(!t)return true;var a=t.getAttribute&&t.getAttribute("aria-checked");if(a==="true"||a==="false")return a==="true";return !!t.checked;}'
    + 'function fromControl(t){if(!t)return;var text=rowText(t);if(!/\\b(sounds?|incoming sounds|notification tone)\\b/i.test(text))return;if(/\\bcalls?\\b/i.test(text)&&!/message/i.test(text))return;window.__ott_wa_sound=readOn(t);}'
    + 'document.addEventListener("change",function(e){fromControl(e.target);},true);'
    + 'document.addEventListener("click",function(e){var t=e.target&&e.target.closest&&e.target.closest("[role=switch],input[type=checkbox]");if(t)setTimeout(function(){fromControl(t);},0);},true);'
    + 'function allowed(){if(window.__ott_msg_sound===false||window.__ott_wa_sound===false)return false;return true;}'
    + 'var Native=window.Notification;if(Native){var Wrapped=function(title,opts){opts=Object.assign({},opts||{});opts.silent=true;return new Native(title,opts);};'
    + 'Wrapped.prototype=Native.prototype;try{Wrapped.requestPermission=Native.requestPermission.bind(Native);}catch(e){}'
    + 'try{Object.defineProperty(Wrapped,"permission",{get:function(){return Native.permission;}});}catch(e){}'
    + 'window.Notification=Wrapped;}'
    + 'function chime(el){if(!el||el.controls)return false;try{if(el.closest&&el.closest("#main [data-id],#main .message-in,#main .message-out,[data-testid=audio-player],[data-testid=ptt-player]"))return false;}catch(e){}'
    + 'var src=String(el.currentSrc||el.src||"");if(/ptt|opus|voice-note/i.test(src))return false;var d=Number(el.duration);if(d&&isFinite(d)&&d>4)return false;return true;}'
    + 'var play=HTMLAudioElement.prototype.play;HTMLAudioElement.prototype.play=function(){if(!allowed()&&chime(this))return Promise.resolve();return play.apply(this,arguments);};'
    + '})();';
  wv.executeJavaScript(js).catch(() => {});
}
$('#activateBtn').addEventListener('click', activate);
$('#trialBtn').addEventListener('click', startTrial);
$('#buyLicenseBtn').addEventListener('click', showProductCard);
$('#plansClose').addEventListener('click', hideProductCard);
$('#plansTrial').addEventListener('click', () => { hideProductCard(); startTrial(); });
$('#productCardSection').addEventListener('click', (e) => { if (e.target.id === 'productCardSection') hideProductCard(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#productCardSection').classList.contains('hidden')) hideProductCard(); });
$('#trialBuyBtn').addEventListener('click', () => ott.openExternal(BUY_URL));
$('#licenseKey').addEventListener('keydown', (e) => { if (e.key === 'Enter') activate(); });
async function activate() {
  const key = $('#licenseKey').value.trim(); const m = $('#gateMsg');
  if (!key) { m.className = 'msg err'; m.textContent = 'Enter a license key.'; return; }
  m.className = 'msg'; m.textContent = 'Activating…';
  const r = await safe(() => ott.licenseActivate(key));
  if (!r) { m.className = 'msg err'; m.textContent = 'Cannot reach the licence server.'; return; }
  if (r.netFail) {
    m.className = 'msg err';
    m.textContent = 'Cannot reach the licence server — check your internet connection and try again. '
      + 'Your licence key is fine.';
    return;
  }
  if (r.valid && r.trusted) { await ott.licenseSave(key); store.set('ott_lic_ok', Date.now()); store.set('ott_lic_exp', r.expiresAt || ''); trialInfo = { isTrial: false, expiresAt: r.expiresAt || null }; m.className = 'msg ok'; m.textContent = 'Activated!'; setTimeout(enterApp, 350); }
  else { m.className = 'msg err'; m.textContent = 'Activation failed: ' + (r.reason || 'invalid'); }
}

// ================= accounts =================
let accounts = [];      // [{id, name}]
let activeId = null;
const partOf = (id) => `persist:wa-${id}`;

async function enterApp() {
  licLocked = false;
  try { ott.setLicenseLock(false); } catch (_) {}
  document.querySelectorAll('#waStage webview').forEach((w) => { try { w.executeJavaScript('window.__ott_lic_locked=false').catch(() => {}); } catch (_) {} });
  $('#gate').classList.add('hidden'); $('#app').classList.remove('hidden');
  if (appEntered) {
    for (const a of accounts) { const j = bcGet(a.id); if (j && j.status === 'running') bcLoop(j); }
    return;
  }
  appEntered = true;
  try { applyTheme(store.get('ott_theme', 'midnight'), false); } catch (e) {}
  updateTrialBanner();
  await restorePersisted();
  initCommentFlow();
  paintSoundBtn();
  await loadStatusDoc();
  engineSrc = await ott.getEngine();
  renderRail();
  $('#addAccountTop').onclick = addAccount;
  $('#addFirst').onclick = addAccount;
  $('#themeBtn').onclick = openThemePicker;
  $('#deactivateBtn').onclick = async () => {
    if (await confirmModal('Deactivate this device?', 'You will need the license key again to reactivate.')) {
      await ott.licenseClear(); location.reload();
    }
  };
  $('#fpClose').onclick = closeFeature;
  const scrim = $('#panelScrim');
  if (scrim) scrim.onclick = closeFeature;
  document.addEventListener('keydown', (e) => {
    if (licLocked) return;
    if (e.key === 'Escape' && openFeatureId) { e.preventDefault(); closeFeature(); }
  });
  const licPill = document.querySelector('.lic-pill');
  if (licPill) { licPill.style.cursor = 'pointer'; licPill.title = 'Licence details'; licPill.onclick = showLicenceInfo; }
  initDrawer();

  accounts = store.get('ott_accounts', []);
  accounts.forEach(createWebview);
  renderTabs();
  if (accounts.length) switchAccount(accounts[0].id);
  else $('#waEmpty').style.display = 'flex';
  setInterval(pollTick, 3000); // status + lead/reply/command queues in one IPC round-trip
  setInterval(recheckLicense, 60000); // check local expiry each minute; server checks are rate limited
  startScheduler();
  // Trigger an update check now that the app is loaded (listeners are attached at script load).
  try { ott.checkUpdate && ott.checkUpdate(); } catch (_) {}
  // Home dashboard is the landing view (owner's review #4).
  try { const h = FEATURES.find((x) => x.id === 'home'); if (h) openFeature(h); } catch (_) {}
}

async function addAccount() {
  const name = await promptModal('New WhatsApp account', 'Label this account', `Account ${accounts.length + 1}`);
  if (!name) return;
  const id = 'a' + Math.abs(hash(name + accounts.length + Date.now())).toString(36).slice(0, 8);
  accounts.push({ id, name }); store.set('ott_accounts', accounts);
  createWebview({ id, name }); renderTabs(); switchAccount(id);
  toast('Account added — scan the QR to link');
}
function closeAccount(id) {
  confirmModal('Remove this account tab?', 'WhatsApp session data stays on disk.').then((ok) => {
    if (!ok) return;
    accounts = accounts.filter(a => a.id !== id); store.set('ott_accounts', accounts);
    document.querySelector(`webview[data-acc="${id}"]`)?.remove();
    if (activeId === id) activeId = null;
    renderTabs();
    if (accounts.length) switchAccount(accounts[0].id); else { activeId = null; $('#waEmpty').style.display = 'flex'; }
  });
}

const sendConsoleErrors = Object.create(null);
const sendInFlight = Object.create(null);
function sendErrorBufferActive(id, now) { return (sendInFlight[id] || 0) > 0 || (sendConsoleErrors[id] && sendConsoleErrors[id].until >= now); }
function sendErrorScrub(text) {
  let s = String(text || '');
  s = s.replace(/\b(?:true|false)_[A-Za-z0-9_@.:-]+/g, '[message id]').replace(/3EB0[A-Fa-f0-9]+/g, '[message id]');
  s = s.replace(/[A-Za-z0-9._+-]+@(?:c\.us|g\.us|lid|s\.whatsapp\.net|newsletter)\b/gi, '[WhatsApp id]');
  s = s.replace(/https?:\/\/[^\s?#]+\?[^\s#]*/gi, (x) => x.slice(0, x.indexOf('?')) + '?[query]');
  s = s.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[email]');
  s = s.replace(/data:[^\s"']+/gi, '[data URL]');
  s = s.replace(/\b2\.\d{4}\.\d{10,}\b|\d(?:[ +()-]*\d){5,}/g, (x) => x.startsWith('2.') ? x : '[number]');
  s = s.replace(/(['"])(?:(?!\1)[^\n]){41,}?\1/g, '[quoted text]');
  s = s.replace(/[A-Za-z0-9+/]{80,}={0,2}/g, '[base64]');
  return s.slice(0, 600);
}
function sendConsoleCapture(id, e) {
  try {
    const now = Date.now();
    if (!sendErrorBufferActive(id, now) || !e || !(e.level === 3 || (e.level === 2 && /error/i.test(e.message)))) return;
    const b = sendConsoleErrors[id] || (sendConsoleErrors[id] = { entries: [], until: 0 });
    b.until = Math.max(b.until, now + 3000);
    b.entries.push({ ts: now, message: sendErrorScrub(e.message), line: Number(e.line) || 0, sourceId: sendErrorScrub(e.sourceId) });
    if (b.entries.length > 30) b.entries.splice(0, b.entries.length - 30);
  } catch (_) {}
}
// No result at all still counts as sent: calling it a failure would make retries send twice.
function sendResultSnippet() {
  return `const s=r&&r.sendMsgResult&&r.sendMsgResult.messageSendResult;if(s&&s!=='OK'){const clean=x=>String(x).replace(/[^A-Za-z0-9_ .-]/g,'').slice(0,60);const extra=r&&r.sendMsgResult;const bits=[extra&&typeof extra.failureErrorName==='string'?clean(extra.failureErrorName):'',extra&&typeof extra.failureReason==='string'?clean(extra.failureReason):''].filter(Boolean);return{ok:false,err:clean(s)+(bits.length?' ('+bits.join(', ')+')':'')}};`;
}
function sendAttachmentKind(data, filename) {
  if (!data) return 'none';
  const s = String(data).slice(0, 120).toLowerCase() + ' ' + String(filename || '').toLowerCase();
  if (/image\//.test(s) || /\.(png|jpe?g|gif|webp|bmp)\b/.test(s)) return 'image';
  if (/video\//.test(s) || /\.(mp4|mov|webm|mkv|3gp)\b/.test(s)) return 'video';
  return 'document';
}
async function sendErrorReport(accId, feature, log) {
  let waVersion = 'unknown', jsVersion = 'unknown';
  try {
    const v = await waExecOnTimed(accId, `({wa:window.Debug&&window.Debug.VERSION,js:window.WPP&&WPP.version})`);
    if (v && !v.err) { waVersion = v.wa ? String(v.wa) : 'unknown'; jsVersion = v.js ? String(v.js) : 'unknown'; }
  } catch (_) {}
  let connected = false; try { connected = await isConnectedOn(accId); } catch (_) {}
  const b = sendConsoleErrors[accId];
  const errors = b && b.entries || [];
  const reasons = Object.entries(log && log.errs || {}).map(([k, n]) => `${sendErrorScrub(k)}: ${Number(n) || 0}`).join(', ') || 'none';
  const lines = [`App version: ${APP_VERSION || 'unknown'}`, `OS platform: ${navigator.platform || 'unknown'}`, `WhatsApp Web version: ${waVersion}`, `wa-js version: ${jsVersion}`, `Account connected: ${connected ? 'yes' : 'no'}`, `Feature: ${feature}`, `Offer file: ${log && log.kind && log.kind !== 'none' ? 'yes' : 'no'}`, `File kind: ${log && log.kind || 'none'}`, `OK: ${Number(log && log.ok) || 0}`, `Fail: ${Number(log && log.fail) || 0}`, `Reasons: ${reasons}`];
  if (!errors.length) lines.push('Page errors: No page error was captured');
  else { lines.push('Page errors:'); errors.forEach((e) => lines.push(`-${Math.max(0, Math.floor((Date.now() - e.ts) / 1000))}s ${sendErrorScrub(e.message)} (${sendErrorScrub(e.sourceId)}:${Number(e.line) || 0})`)); }
  return lines.join('\n');
}
async function copySendErrorReport(accId, feature, log) {
  try { await navigator.clipboard.writeText(await sendErrorReport(accId, feature, log)); toast('Error report copied. Send it to support.'); } catch (_) { toast('Could not copy error report.', 'err'); }
}
async function sendExecTracked(id, expr, run) {
  if (!/WPP\.chat\.send(?:Text|File)Message/.test(expr)) return run();
  try {
    const b = sendConsoleErrors[id] || (sendConsoleErrors[id] = { entries: [], until: 0 });
    sendInFlight[id] = (sendInFlight[id] || 0) + 1;
    b.until = Date.now() + 3000;
    return await run();
  } finally {
    sendInFlight[id] = Math.max(0, (sendInFlight[id] || 1) - 1);
    const b = sendConsoleErrors[id]; if (b) b.until = Date.now() + 3000;
  }
}
function createWebview(acc) {
  if (document.querySelector(`webview[data-acc="${acc.id}"]`)) return;
  const wv = document.createElement('webview');
  wv.setAttribute('data-acc', acc.id);
  wv.setAttribute('src', 'https://web.whatsapp.com');
  wv.setAttribute('partition', partOf(acc.id));
  wv.setAttribute('allowpopups', '');
  wv.setAttribute('useragent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36');
  // Keep background accounts fully alive so switching to them is instant.
  wv.setAttribute('webpreferences', 'backgroundThrottling=false');
  wv.addEventListener('console-message', (e) => sendConsoleCapture(acc.id, e));
  wv.addEventListener('dom-ready', async () => {
    applyMsgSound(wv);
    if (wv.dataset.injected) return;
    try {
      await wv.executeJavaScript(engineSrc + ';void 0;', true);
      await wv.executeJavaScript(GROUPS_BOOTSTRAP + ';void 0;', true);
      await wv.executeJavaScript('window.__ott_lic_locked=' + (licLocked ? 'true' : 'false') + ';void 0;', true);
      wv.dataset.injected = '1';
      applyWaTheme(acc.id); applyAutoreply(acc.id); applyGuard(acc.id); applyBlur(acc.id);
      applyQuickReplies(acc.id); applyLeadButton(acc.id); applyChatWidget(acc.id);
    } catch (e) { console.warn('inject', e); }
  });
  wv.addEventListener('did-navigate', () => { wv.dataset.injected = ''; });
  $('#waStage').append(wv);
}

function switchAccount(id) {
  if (activeId === id) return;            // already active — do nothing
  activeId = id;
  $('#waEmpty').style.display = 'none';
  // Toggle a class only. Never touch display: hiding a <webview> destroys its GPU
  // surface, so showing it again forces a full WhatsApp repaint (the switching lag).
  document.querySelectorAll('#waStage webview').forEach(w => {
    w.classList.toggle('is-active', w.dataset.acc === id);
  });
  renderTabs();
  try { refreshRailBadges(); if (openFeatureId === 'home') refreshPanel('home'); } catch (_) {}
}
function activeWv() { return activeId ? document.querySelector(`webview[data-acc="${activeId}"]`) : null; }
async function waExec(expr) { if (licLocked) throw new Error('licence_locked'); const w = activeWv(); if (!w) throw new Error('No active account'); return sendExecTracked(activeId, expr, () => w.executeJavaScript(expr)); }

// A small input dialog in the app's own modal style — window.prompt does not exist in
// Electron, and renaming should not need a settings screen.
/** App-styled confirm — replaces native window.confirm so destructive actions match chrome. */
function confirmModal(title, detail, okLabel) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKey, true);
      scrim.remove();
      resolve(v);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); done(false); }
    };
    const scrim = el('div', { className: 'modal-scrim', onclick: (e) => { if (e.target === scrim) done(false); } },
      el('div', { className: 'modal-box', role: 'dialog', 'aria-modal': 'true', style: { width: '400px', textAlign: 'left' } },
        el('h3', { style: { margin: '0 0 6px', fontSize: '16px' } }, title),
        detail ? el('p', { className: 'muted', style: { margin: '0 0 14px', fontSize: '13px', lineHeight: '1.5', whiteSpace: 'pre-wrap' } }, detail) : null,
        el('div', { className: 'row', style: { marginTop: '4px', justifyContent: 'flex-end' } },
          el('button', { className: 'btn small ghost', onclick: () => done(false) }, 'Cancel'),
          el('button', { className: 'btn small primary', onclick: () => done(true) }, okLabel || 'Confirm'))));
    document.body.append(scrim);
    document.addEventListener('keydown', onKey, true);
    const primary = scrim.querySelector('.btn.primary');
    if (primary) primary.focus();
  });
}

async function renameAccount(a) {
  const nn = await promptModal('Rename this account', 'New name', a.name);
  if (nn == null) return;
  const clean = nn.trim().slice(0, 30);
  if (!clean || clean === a.name) return;
  a.name = clean;
  store.set('ott_accounts', accounts);
  renderTabs();
  toast('Renamed to ' + clean);
}

function renderTabs() {
  const tabs = $('#tabs'); tabs.innerHTML = '';
  accounts.forEach(a => {
    const num = accNumber(a.id);
    const t = el('div', { className: 'tab' + (a.id === activeId ? ' active' : '') + (statusMap[a.id] === 'connected' ? ' on' : ''), role: 'button', tabIndex: 0, title: a.name + (num ? ' · ' + num : '') + ' — double-click to rename', ondblclick: (e) => { e.stopPropagation(); renameAccount(a); }, onclick: () => switchAccount(a.id), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchAccount(a.id); } } },
      el('span', { className: 'st', 'aria-hidden': 'true' }), el('span', { className: 'tab-name' }, a.name), num ? el('span', { className: 'tab-num' }, num) : null,
      el('span', { className: 'x', title: 'Close', onclick: (e) => { e.stopPropagation(); closeAccount(a.id); } }, '✕'));
    tabs.append(t);
  });
  tabs.append(el('div', { className: 'tab-add', title: 'Add account', onclick: addAccount }, '＋'));
}

// per-account status
const statusMap = {};
// Each account's own WhatsApp number, as reported by the poll. UI only — never persisted
// into any data format; it is shown so the owner always knows which number is sending.
const meMap = {};
function accNumber(id) { const m = meMap[id]; return m ? '+' + String(m).replace(/\D/g, '') : ''; }
function accLabel(id) { const a = accounts.find((x) => x.id === id); if (!a) return ''; const n = accNumber(id); return a.name + (n ? ' · ' + n : ''); }
const hookMap = {};
// ONE round-trip per tick: connection status + all three in-page queues.
// (Was two separate executeJavaScript IPC calls every 2.5s.)
const POLL_EXPR = `(async()=>{var o={s:'load',me:null,leads:[],incoming:[],cmds:[],acts:[],owners:[],hooked:false};
try{o.hooked=!!window.__ott_lead_init}catch(e){}
try{var a=window.__ott_leadq||[],b=window.__ott_inq||[],c=window.__ott_cmdq||[],d=window.__ott_actq||[],ow=window.__ott_ownerq||[];
window.__ott_leadq=[];window.__ott_inq=[];window.__ott_cmdq=[];window.__ott_actq=[];window.__ott_ownerq=[];
o.leads=a;o.incoming=b;o.cmds=c;o.acts=d;o.owners=ow;}catch(e){}
try{if(typeof WPP==='undefined')return o;
var au=await WPP.conn.isAuthenticated();if(!au){o.s='qr';return o;}
try{o.me=WPP.conn.getMyUserId()&&WPP.conn.getMyUserId().user}catch(_){}
var r=(typeof WPP.conn.isMainReady==='function')?await WPP.conn.isMainReady():!!WPP.isReady;
o.s=r?'connected':'sync';}catch(e){}
return o;})()`;

let _pollBusy = false;
async function pollTick() {
  if (licLocked || _pollBusy) return;                              // never stack round-trips

  // Every injected account, not just the visible one.
  //
  // This drained only activeWv(), so on a second account the in-page queue grew and was
  // never read: no leads captured, no invoice commands, and — the one that matters — no AI
  // replies, until the owner happened to click that tab. Whichever account you were not
  // looking at was simply not being served.
  //
  // There was also a `if (document.hidden) return`, which stopped the whole loop the moment
  // the window was minimised. An assistant sold as "Auto 24x7" that answers customers
  // "while you are away" cannot stop working the moment you look away, and minimising is
  // exactly what someone does when they leave. Nothing here touches the DOM or costs
  // anything when the queues are empty, so there is no reason to skip a tick.
  const wvs = [...document.querySelectorAll('#waStage webview')].filter((w) => w.dataset.injected);
  if (!wvs.length) return;

  _pollBusy = true;
  try {
    const results = await Promise.all(wvs.map(async (w) => {
      try { return { acc: w.dataset.acc, info: await w.executeJavaScript(POLL_EXPR) }; }
      catch { return null; }
    }));
    if (licLocked) {
      for (const r of results) if (r && r.info) {
        const q = r.info;
        if (q.leads && q.leads.length) q.leads.forEach(saveLead);
        const restore = `window.__ott_inq=(window.__ott_inq||[]).concat(${JSON.stringify(q.incoming||[])});window.__ott_cmdq=(window.__ott_cmdq||[]).concat(${JSON.stringify(q.cmds||[])});window.__ott_actq=(window.__ott_actq||[]).concat(${JSON.stringify(q.acts||[])});window.__ott_ownerq=(window.__ott_ownerq||[]).concat(${JSON.stringify(q.owners||[])});`;
        try { await document.querySelector(`webview[data-acc="${r.acc}"]`)?.executeJavaScript(restore); } catch (_) {}
      }
      return;
    }

    let statusChanged = false;
    for (const r of results) {
      if (!r || !r.info) continue;
      const { acc, info } = r;

      if (statusMap[acc] !== info.s) { statusMap[acc] = info.s; statusChanged = true; }
      if (info.me && meMap[acc] !== info.me) { meMap[acc] = info.me; statusChanged = true; }
      // Whether this account is actually listening for new messages. Not knowing this
      // is what made a silently-missing hook impossible to spot from the outside.
      hookMap[acc] = !!info.hooked;

      if (info.leads && info.leads.length) info.leads.forEach(saveLead);
      if (info.incoming && info.incoming.length) {
        markRepliedLeads(info.incoming);
        optoutHandle(acc, info.incoming);
      }
      if (info.cmds && info.cmds.length) info.cmds.forEach(processInvoiceCommand);
      if (info.acts && info.acts.length) info.acts.forEach((a) => handleChatAction(a).catch(() => {}));
    }
    if (statusChanged) renderTabs();                  // only redraw tabs on real change
    maybeStatusPrompt();
  } finally {
    _pollBusy = false;
  }
}

// ================= background tasks for panels =================
// Long jobs in a panel (number check, group post/leave/join/destroy, extractors) keep running
// when the panel is closed, another panel is opened or the app is minimised; only Stop ends
// them. Each task is pinned to the account it started on, so switching account tabs mid-run
// does not move the work to another number.
const bgTasks = {};
const bgStash = {};
function bgBegin(fid, host, title) {
  if (bgTasks[fid]) { toast('Already running — press Stop first', 'err'); return null; }
  const t = { fid, acc: activeId, stopped: false, card: null };
  t.exec = (expr) => waExecOn(t.acc, expr);
  t.stop = () => { if (t.stopped) return; t.stopped = true; if (t.card) { t.card.querySelector('button').disabled = true; t.card.querySelector('.bg-card-title').textContent = 'Stopping…'; } };
  if (host) {
    t.card = el('div', { className: 'bg-card', role: 'status' },
      el('div', { className: 'bg-card-head' }, el('i', { className: 'bc-pulse', 'aria-hidden': 'true' }),
        el('span', { className: 'bg-card-title grow' }, (title || 'Running') + ' on ' + (accLabel(t.acc) || 'this account')),
        el('button', { type: 'button', className: 'btn small danger', onclick: () => t.stop() }, 'Stop')),
      el('div', { className: 'muted small' }, 'Keeps going if you close this panel or minimise the app.'));
    host.prepend(t.card);
  }
  bgTasks[fid] = t; refreshRailBadges();
  return t;
}
function bgEnd(t) {
  if (!t) return;
  if (t.card) t.card.remove();
  if (bgTasks[t.fid] === t) delete bgTasks[t.fid];
  refreshRailBadges();
}
// Sleep that wakes early when the task is stopped.
async function bgSleep(t, ms) { const end = Date.now() + ms; while (!licLocked && !t.stopped && Date.now() < end) await sleep(Math.min(300, end - Date.now())); }

// ================= feature rail + panel =================
let pendingChatFilter = null;
function railGroupOf(id) {
  for (const [gid, , ids] of RAIL_GROUPS) if (ids.includes(id)) return gid;
  return 'tools';
}
function railPins() { return store.get('ott_ui_pins', []).filter((id) => FEATURES.some((f) => f.id === id)); }
function togglePin(id) {
  const p = railPins(); const i = p.indexOf(id);
  if (i >= 0) p.splice(i, 1); else p.push(id);
  store.set('ott_ui_pins', p); renderRail();
  toast(i >= 0 ? 'Removed from pinned' : 'Pinned to the top');
}
// Live badges: bot running on this account, pending scheduled jobs.
function railBadge(id) {
  if (bgTasks[id]) return el('span', { className: 'rail-dot', title: 'Running in the background', 'aria-label': 'Running' });
  if (id === 'broadcast' && accounts.some((a) => bcRunning(a.id))) return el('span', { className: 'rail-dot', title: 'Broadcast sending', 'aria-label': 'Broadcast sending' });
  if (id === 'autoreply' && activeId && store.get(`ott_ar_${activeId}`, {}).on) return el('span', { className: 'rail-dot', title: 'Bot is ON', 'aria-label': 'Bot is on' });
  if (id === 'schedule') {
    const n = store.get('ott_schedule', []).filter((j) => j.status === 'pending' && (!activeId || j.accId === activeId)).length;
    if (n) return el('span', { className: 'rail-count', title: n + ' scheduled' }, String(n));
  }
  return null;
}
function refreshRailBadges() {
  document.querySelectorAll('#rail .rail-item[data-fid]').forEach((it) => {
    it.querySelectorAll('.rail-dot,.rail-count').forEach((x) => x.remove());
    const bd = railBadge(it.dataset.fid);
    if (bd) it.querySelector('.rail-label')?.after(bd);
  });
}
function railItem(f, opts = {}) {
  const label = el('span', { className: 'rail-label' }, f.name);
  if (f.sub) {
    const sub = el('div', { className: 'rail-sub hidden', id: 'rail-sub-' + f.id });
    f.sub.forEach(([v, n]) => sub.append(el('button', { type: 'button', className: 'rail-subitem', onclick: () => { if (v === 'label') openFeature(f); else chatFilter(v); } }, n)));
    const item = el('button', { type: 'button', className: 'rail-item', 'aria-expanded': 'false', 'aria-controls': 'rail-sub-' + f.id, 'data-tip': f.name,
      onclick: () => {
        if (document.body.classList.contains('rail-collapsed')) { setRailCollapsed(false); }
        const open = sub.classList.toggle('hidden'); item.setAttribute('aria-expanded', open ? 'false' : 'true');
      } },
      svg(f.icon), label, el('span', { className: 'caret', 'aria-hidden': 'true' }, '▾'));
    item.dataset.fid = f.id;
    return [item, sub];
  }
  const pinned = railPins().includes(f.id);
  const item = el('button', { type: 'button', className: 'rail-item' + (openFeatureId === f.id ? ' active' : ''), 'data-tip': f.name, onclick: () => openFeature(f),
    oncontextmenu: (e) => { if (f.id === 'home') return; e.preventDefault(); togglePin(f.id); } }, svg(f.icon), label);
  item.dataset.fid = f.id;
  const bd = railBadge(f.id); if (bd) item.append(bd);
  if (f.id !== 'home' && !opts.noPin) {
    item.append(el('span', { className: 'rail-pin' + (pinned ? ' on' : ''), role: 'button', tabIndex: -1, title: pinned ? 'Unpin' : 'Pin to top', 'aria-label': (pinned ? 'Unpin ' : 'Pin ') + f.name,
      onclick: (e) => { e.stopPropagation(); togglePin(f.id); } }, pinned ? '★' : '☆'));
  }
  if (!f.impl) item.append(el('span', { className: 'soon' }, 'soon'));
  return [item];
}
function setRailCollapsed(v) {
  document.body.classList.toggle('rail-collapsed', !!v);
  store.set('ott_ui_rail_collapsed', !!v);
  const b = document.getElementById('railCollapse');
  if (b) { b.setAttribute('aria-pressed', v ? 'true' : 'false'); b.title = v ? 'Expand sidebar' : 'Collapse sidebar'; }
}
function renderRail() {
  const rail = $('#rail'); rail.innerHTML = '';
  document.body.classList.toggle('rail-collapsed', !!store.get('ott_ui_rail_collapsed', false));
  // Search — filters the list as you type; Enter opens the first match.
  const q = el('input', { type: 'search', className: 'rail-search', placeholder: 'Search features…', 'aria-label': 'Search features' });
  const head = el('div', { className: 'rail-head' }, q,
    el('button', { type: 'button', id: 'railCollapse', className: 'icon-btn rail-collapse', 'aria-label': 'Collapse sidebar', 'aria-pressed': 'false', title: 'Collapse sidebar',
      onclick: () => setRailCollapsed(!document.body.classList.contains('rail-collapsed')) },
      svg('<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></svg>')));
  const list = el('div', { className: 'rail-list' });
  rail.append(head, list);
  const byId = (id) => FEATURES.find((f) => f.id === id);
  const draw = () => {
    list.innerHTML = '';
    const term = q.value.trim().toLowerCase();
    if (term) {
      const hits = FEATURES.filter((f) => f.id && f.name.toLowerCase().includes(term));
      if (!hits.length) list.append(el('div', { className: 'rail-none' }, 'No feature matches “' + q.value.trim() + '”'));
      hits.forEach((f) => list.append(...railItem(f, { noPin: true })));
      return;
    }
    list.append(...railItem(byId('home'), { noPin: true }));
    const pins = railPins();
    if (pins.length) {
      list.append(el('div', { className: 'rail-divider' }, '★ Pinned'));
      pins.forEach((id) => list.append(...railItem(byId(id))));
    }
    for (const [gid, gname, ids] of RAIL_GROUPS) {
      list.append(el('div', { className: 'rail-divider', 'data-group': gid }, gname));
      ids.forEach((id) => { const f = byId(id); if (f) list.append(...railItem(f)); });
    }
    list.append(el('div', { className: 'rail-divider', 'data-group': 'tools' }, 'Tools'));
    FEATURES.forEach((f) => { if (f.id && f.id !== 'home' && railGroupOf(f.id) === 'tools') list.append(...railItem(f)); });
  };
  q.oninput = draw;
  q.onkeydown = (e) => {
    if (e.key === 'Enter') { const first = list.querySelector('.rail-item'); if (first) first.click(); }
    if (e.key === 'Escape' && q.value) { e.stopPropagation(); q.value = ''; draw(); }
  };
  draw();
  setRailCollapsed(document.body.classList.contains('rail-collapsed'));
}
let openFeatureId = null;
let _fpPrevFocus = null;
// Features that do not touch WhatsApp at all. Backup in particular must work on a fresh
// machine, before any account has been connected — that is exactly when you restore.
const NO_ACCOUNT_NEEDED = new Set(['backup', 'home', 'cloudapi']);
// Big jobs get a large workspace instead of the side drawer.
const WIDE_FEATURES = new Set(['gbroadcast', 'leads', 'invoice', 'cloudapi']);

function openFeature(f) {
  if (licLocked) return;
  if (!NO_ACCOUNT_NEEDED.has(f.id) && !activeWv()) return toast('Add a WhatsApp account first', 'err');
  const panel = $('#featurePanel');
  const wasHidden = panel.classList.contains('hidden');
  openFeatureId = f.id;
  document.querySelectorAll('.rail-item').forEach(x => x.classList.toggle('active', x.dataset.fid === f.id));
  $('#fpTitle').textContent = f.name;
  const accEl = $('#fpAcc'); if (accEl) accEl.textContent = f.id === 'backup' || f.id === 'cloudapi' ? '' : accLabel(activeId);
  const body = $('#fpBody');
  // A panel whose job is still running keeps its exact screen (log, progress, Stop): it is
  // parked when another panel opens and put back when you return, instead of re-rendered.
  const prevFid = body.dataset.fid;
  if (prevFid && bgTasks[prevFid] && !bgStash[prevFid]) {
    const keep = document.createDocumentFragment();
    while (body.firstChild) keep.append(body.firstChild);
    bgStash[prevFid] = keep;
  }
  body.innerHTML = '';
  body.scrollTop = 0;
  body.dataset.fid = f.id;
  if (bgStash[f.id]) { body.append(bgStash[f.id]); delete bgStash[f.id]; }
  else (RENDER[f.id] || renderSoon)(body, f);
  const wide = WIDE_FEATURES.has(f.id);
  panel.classList.toggle('fp-wide', wide);
  panel.dataset.wide = String(wide);
  panel.dataset.fid = f.id;
  sizeDrawer();
  panel.classList.remove('hidden');
  if (wasHidden) {
    _fpPrevFocus = document.activeElement;
    // Focus the first field so typing starts at once; the close button otherwise.
    const first = body.querySelector('input:not([type=hidden]):not([disabled]),textarea,select,button');
    try { (first && f.id !== 'home' ? first : $('#fpClose')).focus({ preventScroll: true }); } catch (_) {}
  }
}
function closeFeature() {
  openFeatureId = null;
  $('#featurePanel').classList.add('hidden');
  document.querySelectorAll('.rail-item').forEach(x => x.classList.remove('active'));
  if (_fpPrevFocus && typeof _fpPrevFocus.focus === 'function' && document.contains(_fpPrevFocus)) {
    try { _fpPrevFocus.focus(); } catch (e) {}
  }
  _fpPrevFocus = null;
}
// Drawer width: remembered per kind (side drawer vs workspace), clamped to the window.
function sizeDrawer() {
  const panel = $('#featurePanel'); if (!panel) return;
  const wide = panel.classList.contains('fp-wide');
  const stage = $('#waStage').getBoundingClientRect();
  const maxW = Math.max(360, stage.width - 24);
  const saved = Number(store.get(wide ? 'ott_ui_ws_w' : 'ott_ui_drawer_w', 0)) || 0;
  const want = saved || (wide ? Math.round(stage.width * 0.9) : 480);
  panel.style.width = Math.min(maxW, Math.max(wide ? 640 : 400, want)) + 'px';
}
function positionWindow() { sizeDrawer(); }
function initDrawer() {
  const panel = $('#featurePanel'), grip = $('#fpResize');
  window.addEventListener('resize', () => { if (!panel.classList.contains('hidden')) sizeDrawer(); });
  if (!grip) return;
  let sx = 0, sw = 0, on = false;
  const key = () => (panel.classList.contains('fp-wide') ? 'ott_ui_ws_w' : 'ott_ui_drawer_w');
  grip.addEventListener('pointerdown', (e) => { on = true; sx = e.clientX; sw = panel.getBoundingClientRect().width; grip.setPointerCapture(e.pointerId); document.body.classList.add('resizing'); });
  grip.addEventListener('pointermove', (e) => {
    if (!on) return;
    const stage = $('#waStage').getBoundingClientRect();
    const w = Math.min(stage.width - 24, Math.max(400, sw + (sx - e.clientX)));
    panel.style.width = w + 'px';
  });
  const end = () => { if (!on) return; on = false; document.body.classList.remove('resizing'); store.set(key(), Math.round(panel.getBoundingClientRect().width)); };
  grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  grip.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const w = panel.getBoundingClientRect().width + (e.key === 'ArrowLeft' ? 32 : -32);
    store.set(key(), Math.round(w)); sizeDrawer();
  });
}
function makeDraggable(win, handle) {
  let dragging = false, sx = 0, sy = 0, ox = 0, oy = 0;
  handle.addEventListener('mousedown', (e) => {
    if (e.target.closest('.icon-btn')) return;
    dragging = true; sx = e.clientX; sy = e.clientY;
    const r = win.getBoundingClientRect(); ox = r.left; oy = r.top;
    document.body.style.userSelect = 'none';
  });
  window.addEventListener('mousemove', (e) => {
    if (!dragging) return;
    win.style.left = Math.max(0, Math.min(window.innerWidth - 90, ox + e.clientX - sx)) + 'px';
    win.style.top = Math.max(0, Math.min(window.innerHeight - 44, oy + e.clientY - sy)) + 'px';
  });
  window.addEventListener('mouseup', () => { dragging = false; document.body.style.userSelect = ''; });
}

// ================= messaging core =================
function spin(t) { return t.replace(/\{([^{}]+)\}/g, (_, g) => { const o = g.split('|'); return o[Math.floor(Math.random() * o.length)]; }); }
function withSignature(t) { const s = store.get('ott_sig', { on: false, text: '' }); return s.on && s.text ? `${t}\n${s.text}` : t; }
async function sendText(number, text) {
  if (licLocked) return { ok: false, locked: true };
  if (optoutJid(number)) return OPTOUT_RES;
  const jid = JSON.stringify(digits(number) + '@c.us');
  const body = JSON.stringify(spin(withSignature(text)));
  const expr = `(async()=>{try{if(window.__ott_lic_locked)return{ok:false,locked:true};const r=await WPP.chat.sendTextMessage(${jid},${body},{createChat:true,linkPreview:false});${sendResultSnippet()}if(r&&Number(r.ack)<0)return{ok:false,err:'ACK_'+r.ack};return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`;
  try { return await waExec(expr); } catch (e) { return { ok: false, err: String(e) }; }
}
async function isConnected() { try { return await waExec("(async()=>{try{return (await WPP.conn.isAuthenticated())===true}catch(e){return false}})()"); } catch { return false; } }
async function sendMedia(number, dataUrl, caption, filename) {
  if (licLocked) return { ok: false, locked: true };
  if (optoutJid(number)) return OPTOUT_RES;
  const jid = JSON.stringify(digits(number) + '@c.us');
  const content = JSON.stringify(dataUrl);
  const cap = JSON.stringify(spin(withSignature(caption || '')));
  const fn = JSON.stringify(filename || 'file');
  const expr = `(async()=>{try{if(window.__ott_lic_locked)return{ok:false,locked:true};const r=await WPP.chat.sendFileMessage(${jid},${content},{type:'auto',caption:${cap},filename:${fn},createChat:true});${sendResultSnippet()}if(r&&Number(r.ack)<0)return{ok:false,err:'ACK_'+r.ack};return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`;
  try { return await waExec(expr); } catch (e) { return { ok: false, err: String(e) }; }
}

// ================= broadcast job engine =================
// A broadcast runs here, outside the panel, so closing, reopening or minimising never
// touches it — only Stop does. One job per WhatsApp account, pinned to the account it
// started on (switching tabs mid-run no longer changes the sender), and saved after every
// message so a stop, crash or restart can resume from the first number not yet sent.
const BC_KEY = 'ott_bcast_jobs';
const AUD_KEY = 'ott_audiences';
const SENT_LOG_KEY = 'ott_sent_log';
const bcLive = {};
const bcSubs = new Set();
function bcNotify() { bcSubs.forEach((f) => { try { f(); } catch (_) {} }); try { refreshRailBadges(); } catch (_) {} }
function bcSave(job) {
  const all = store.get(BC_KEY, {});
  const o = {};
  for (const k of Object.keys(job)) if (k[0] !== '_' && k !== 'file') o[k] = job[k];
  o.fileName = job.file ? (job.file.name || 'attachment') : (job.fileName || '');
  all[job.accId] = o;
  try { store.set(BC_KEY, all); } catch (_) {}
}
function bcGet(accId) {
  if (!accId) return null;
  if (bcLive[accId]) return bcLive[accId];
  const s = store.get(BC_KEY, {})[accId];
  if (!s || !Array.isArray(s.items)) return null;
  s.res = s.res || {}; s.order = s.order || [];
  if (s.status === 'running') { s.status = 'paused'; s.note = 'The app was closed while sending. Press Resume to send the rest.'; }
  bcLive[accId] = s; return s;
}
function bcRunning(accId) { const j = bcGet(accId); return !!(j && j.status === 'running'); }
function bcDrop(accId) { delete bcLive[accId]; const all = store.get(BC_KEY, {}); delete all[accId]; store.set(BC_KEY, all); bcNotify(); }
function bcSplit(job) {
  const sent = [], failed = [], pending = [];
  for (const r of job.items) { const s = job.res[r.jid]; (s === 'ok' ? sent : s ? failed : pending).push(r); }
  return { sent, failed, pending };
}
const bcNeedsFile = (job) => !!job.fileName && !job.file;
function bcStart(job) {
  if (bcNeedsFile(job)) { toast('Attach the file again in step 2 to resume — files are not kept after a restart', 'err'); return false; }
  job.status = 'running'; job.note = ''; bcLive[job.accId] = job; bcSave(job); bcNotify(); bcLoop(job); return true;
}
function bcStop(job) {
  if (!job || job.status !== 'running') return;
  job.status = 'paused'; job.note = 'Stopped. Press Resume to send the rest.'; job.nextAt = 0; bcSave(job); bcNotify();
}
// Numbers this app sent to, with the time — feeds "skip numbers messaged in the last N days".
function sentLogAdd(jid) {
  const n = jidNumber(jid); if (!/^\d{7,15}$/.test(n)) return;
  const log = store.get(SENT_LOG_KEY, {}); log[n] = Date.now();
  const cut = Date.now() - 60 * 86400000;
  for (const k of Object.keys(log)) if (log[k] < cut) delete log[k];
  try { store.set(SENT_LOG_KEY, log); } catch (_) {}
}
async function bcLoop(job) {
  if (job._loop) return; job._loop = true;
  try {
    while (job.status === 'running') {
      const next = job.items.find((r) => !job.res[r.jid]);
      if (!next) { job.status = 'done'; job.finishedAt = Date.now(); break; }
      const connected = await isConnectedOn(job.accId);
      if (licLocked) break;
      if (!connected) { job.status = 'paused'; job.note = 'WhatsApp is not linked on ' + (job.accName || 'this account') + '. Reconnect it, then press Resume.'; break; }
      if (job.status !== 'running') break;
      if (optoutHas(jidNumber(next.jid))) { job.res[next.jid] = 'x:opted out (STOP)'; job.order.push(next.jid); bcSave(job); bcNotify(); continue; }
      const text = personalize(job.message, next);
      const res = job.file ? await sendMediaToJidOn(job.accId, next.jid, job.file.data, withSignature(text), job.file.name) : await sendToJidOn(job.accId, next.jid, withSignature(text));
      if (licLocked && !(res && res.ok)) break;
      if (res && res.locked) break;
      job.res[next.jid] = res && res.ok ? 'ok' : 'x:' + ((res && res.err) || 'failed');
      job.order.push(next.jid);
      if (res && res.ok) sentLogAdd(next.jid);
      bcSave(job); bcNotify();
      if (licLocked) break;
      if (job.status !== 'running' || !job.items.some((r) => !job.res[r.jid])) continue;
      // Delay is read fresh every time, so changing it while sending takes effect at once.
      const lo = Math.max(1, +job.dmin || 4), hi = Math.max(lo, +job.dmax || lo);
      job.nextAt = Date.now() + Math.round((lo + Math.random() * (hi - lo)) * 1000); bcNotify();
      while (job.status === 'running' && !licLocked && Date.now() < job.nextAt) await sleep(Math.max(50, Math.min(500, job.nextAt - Date.now())));
      if (licLocked) break;
      job.nextAt = 0;
    }
  } finally {
    job._loop = false; bcSave(job); bcNotify();
    const sp = bcSplit(job);
    if (!licLocked) {
      try { store.set('ott_ui_last_bcast', { ts: Date.now(), accId: job.accId, accName: job.accName, total: job.items.length, ok: sp.sent.length, fail: sp.failed.length, stopped: job.status !== 'done' }); } catch (_) {}
      if (job.audienceId) audTouch(job.audienceId, sp.sent.length);
      if (job.status === 'done') toast(`Broadcast finished: ${sp.sent.length}/${job.items.length} sent`);
      else if (job.note && job.note.indexOf('WhatsApp') === 0) toast(job.note, 'err');
    }
  }
}

// ---- saved audiences ----
const audList = () => store.get(AUD_KEY, []);
function audAdd(name, items) {
  const l = audList();
  const a = { id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, items: items.map((r) => ({ jid: r.jid, name: r.name || '' })), created: Date.now(), lastSentAt: 0, lastSent: 0 };
  l.push(a); store.set(AUD_KEY, l); return a;
}
function audTouch(id, n) { const l = audList(); const a = l.find((x) => x.id === id); if (a) { a.lastSentAt = Date.now(); a.lastSent = n; store.set(AUD_KEY, l); } }
async function audSaveFlow(items, batches) {
  if (!items.length) { toast('Add recipients first', 'err'); return 0; }
  let size = items.length;
  if (batches) {
    const v = await promptModal('Split into batches', `${items.length} numbers. How many numbers per batch?`, '100', 'Next');
    if (!v) return 0;
    size = Math.floor(Number(v));
    if (!(size >= 1)) { toast('Enter a number like 100', 'err'); return 0; }
  }
  const parts = Math.ceil(items.length / size);
  const base = await promptModal(parts > 1 ? `Save ${parts} audiences` : 'Save audience', parts > 1 ? `${items.length} numbers in batches of ${size}. Name:` : `${items.length} numbers. Name:`, 'Customers ' + new Date().toLocaleDateString([], { day: 'numeric', month: 'short' }), 'Save');
  if (!base) return 0;
  for (let i = 0; i < parts; i++) {
    const chunk = items.slice(i * size, (i + 1) * size);
    audAdd(parts > 1 ? `${base} · Part ${i + 1} (${i * size + 1}–${i * size + chunk.length})` : base, chunk);
  }
  toast(parts > 1 ? `Saved ${parts} audiences` : 'Audience saved');
  return parts;
}

// ---- recipient sources ----
// Contacts: newer WhatsApp keys many contacts by a privacy LID instead of the phone number,
// and the old loader dropped every one of those. Read the number the contact model already
// carries first, then fall back to the resolver.
const loadContactsExpr = () => `(async()=>{try{${PH_RESOLVER};const c=await WPP.contact.list();var o=[],seen={},hid=0;for(var i=0;i<c.length;i++){var x=c[i];if(!x||!x.id)continue;if(x.id.server==='g.us'||x.id.server==='broadcast'||x.id.server==='newsletter')continue;if(!(x.isMyContact||x.isAddressBookContact))continue;var ph='';try{if(x.phoneNumber&&x.phoneNumber.user)ph=String(x.phoneNumber.user);}catch(e){}if(!ph)ph=await _ph(x.id);if(!ph||!/^[0-9]{7,15}$/.test(ph)){hid++;continue;}if(seen[ph])continue;seen[ph]=1;o.push({jid:ph+'@c.us',name:x.name||x.pushname||x.formattedName||''});}return {list:o,hidden:hid,total:c.length}}catch(e){return {list:[],err:String(e&&e.message||e)}}})()`;
const loadChatsExpr = () => `(async()=>{try{${PH_RESOLVER};const l=await WPP.chat.list();var o=[],seen={},hid=0;for(var i=0;i<l.length;i++){var c=l[i];if(!c||!c.id)continue;var sv=c.id.server;if(sv==='g.us'||sv==='broadcast'||sv==='newsletter'||c.isGroup)continue;var ph='';try{if(c.contact&&c.contact.phoneNumber&&c.contact.phoneNumber.user)ph=String(c.contact.phoneNumber.user);}catch(e){}if(!ph)ph=await _ph(c.id);if(!ph||!/^[0-9]{7,15}$/.test(ph)){hid++;continue;}if(seen[ph])continue;seen[ph]=1;var ct=c.contact||{};o.push({jid:ph+'@c.us',name:ct.name||ct.pushname||c.name||c.formattedTitle||'',t:(c.t||0)*1000});}return {list:o,hidden:hid}}catch(e){return {list:[],err:String(e&&e.message||e)}}})()`;
// Which of these numbers got a message from this account since `cutoff` — read from the
// chats WhatsApp already has loaded, so broadcasts sent before this version count too.
function recentFromMeExpr(jids, cutoffMs) {
  const cut = Math.floor(cutoffMs / 1000);
  return `(async()=>{var out=[];var J=${JSON.stringify(jids)};for(var i=0;i<J.length;i++){try{var c=null;try{c=await WPP.chat.get(J[i]);}catch(e){}if(!c){try{c=WPP.whatsapp.ChatStore.get(WPP.whatsapp.WidFactory.createWid(J[i]));}catch(e){}}if(!c||!c.msgs)continue;var ms=c.msgs.getModelsArray?c.msgs.getModelsArray():(c.msgs.models||[]);for(var k=ms.length-1;k>=0;k--){var m=ms[k];if(!m||!m.t)continue;if(m.t<${cut})break;if(m.id&&m.id.fromMe){out.push(J[i]);break;}}}catch(e){}}return out})()`;
}

// ---- spreadsheet / CSV import with a column picker ----
// Returns rows like "919876543210, Ravi" for the numbers box, so the name column fills [NAME].
function guessCols(rows) {
  const width = Math.max(0, ...rows.slice(0, 200).map((r) => r.length));
  let num = -1, best = 0;
  for (let c = 0; c < width; c++) {
    let hits = 0;
    for (const r of rows.slice(0, 200)) { const d = String(r[c] || '').replace(/\D/g, ''); if (d.length >= 7 && d.length <= 15 && /^[\s+\d\-().]+$/.test(String(r[c] || '').trim())) hits++; }
    if (hits > best) { best = hits; num = c; }
  }
  const head = (rows[0] || []).map((h) => String(h || '').toLowerCase());
  let name = head.findIndex((h, i) => i !== num && /name|naam|customer|contact/.test(h));
  if (name < 0) {
    for (let c = 0; c < width; c++) {
      if (c === num) continue;
      const vals = rows.slice(1, 50).map((r) => String(r[c] || '').trim()).filter(Boolean);
      if (vals.length && vals.filter((v) => /[a-z\u0900-\u097f]/i.test(v) && !/@|http/.test(v)).length / vals.length > 0.7) { name = c; break; }
    }
  }
  return { width, num, name };
}
function columnPickModal(rows, fileName, opts = {}) {
  const isLink = opts.kind === 'link', withName = !isLink && opts.names !== false;
  return new Promise((resolve) => {
    let settled = false;
    const g = guessCols(rows);
    if (isLink) {
      g.num = 0; let best = 0;
      for (let c = 0; c < g.width; c++) { const h = rows.slice(0, 200).filter((r) => /chat\.whatsapp\.com\//i.test(String(r[c] || ''))).length; if (h > best) { best = h; g.num = c; } }
    }
    const looksHeader = rows.length > 1 && (rows[0] || []).every((v) => !/\d{7,}/.test(String(v || '').replace(/\D/g, '')) && !/chat\.whatsapp\.com\//i.test(String(v || '')));
    const hdr = el('input', { type: 'checkbox', checked: looksHeader });
    const colName = (i) => { const h = hdr.checked ? String((rows[0] || [])[i] || '').trim() : ''; return `Column ${String.fromCharCode(65 + (i % 26))}${i >= 26 ? Math.floor(i / 26) : ''}${h ? ' — ' + h.slice(0, 30) : ''}`; };
    const numSel = el('select'), nameSel = el('select');
    const fill = () => {
      const nv = numSel.value || String(g.num), mv = nameSel.value || String(g.name);
      numSel.innerHTML = ''; nameSel.innerHTML = '';
      nameSel.append(el('option', { value: '-1' }, 'No name column'));
      for (let i = 0; i < g.width; i++) { numSel.append(el('option', { value: String(i) }, colName(i))); nameSel.append(el('option', { value: String(i) }, colName(i))); }
      numSel.value = nv >= 0 ? nv : '0'; nameSel.value = mv;
      if (nameSel.selectedIndex < 0) nameSel.value = '-1';
      paint();
    };
    const prev = el('div', { className: 'imp-prev' });
    const info = el('div', { className: 'muted small' });
    const build = () => {
      const ni = +numSel.value, mi = +nameSel.value;
      const out = []; let bad = 0;
      for (const r of rows.slice(hdr.checked ? 1 : 0)) {
        if (isLink) {
          const m = String(r[ni] == null ? '' : r[ni]).match(/https?:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]+/i);
          if (m) out.push(m[0]); else bad++;
          continue;
        }
        const d = String(r[ni] == null ? '' : r[ni]).replace(/\D/g, '');
        if (d.length < 7 || d.length > 15) { bad++; continue; }
        let nm = withName && mi >= 0 ? String(r[mi] == null ? '' : r[mi]).replace(/[,\t;|\r\n]+/g, ' ').trim() : '';
        if (/^[\s+\d\-().]+$/.test(nm)) nm = ''; // a phone number in the name column is not a name
        out.push(nm ? `${d}, ${nm}` : d);
      }
      return { out, bad };
    };
    function paint() {
      const { out, bad } = build();
      prev.innerHTML = '';
      out.slice(0, 5).forEach((l) => prev.append(el('div', {}, l)));
      info.textContent = `${out.length} ${isLink ? 'links' : 'numbers'} ready${bad ? ` · ${bad} rows skipped (no valid ${isLink ? 'link' : 'number'})` : ''}`;
    }
    hdr.onchange = fill; numSel.onchange = paint; nameSel.onchange = paint;
    const done = (v) => { if (settled) return; settled = true; scrim.remove(); resolve(v); };
    const box = el('div', { className: 'modal-box', style: { width: 'min(460px, 92vw)' } },
      el('h3', {}, 'Import ' + (fileName || 'file')),
      el('label', { style: { flexDirection: 'row', alignItems: 'center', gap: '8px' } }, hdr, 'First row is column headings'),
      lbl(isLink ? 'Invite link column' : 'Phone number column', numSel),
      withName ? lbl('Name column (fills [NAME] in the message)', nameSel) : '',
      el('div', { className: 'lbl-text' }, 'Preview'), prev, info,
      el('div', { className: 'row' },
        el('button', { className: 'btn ghost', onclick: () => done(null) }, 'Cancel'),
        el('button', { className: 'btn primary', onclick: () => done(build().out) }, 'Import')));
    const scrim = el('div', { className: 'modal-scrim', onclick: (e) => { if (e.target === scrim) done(null); } }, box);
    document.body.append(scrim);
    fill();
  });
}
function importTableBtn(target, opts = {}) {
  const inp = el('input', { type: 'file', accept: '.csv,.txt,.xlsx,.xls', style: { display: 'none' }, onchange: async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const r = ott.importTable ? await ott.importTable(f) : null;
    if ((!r || !r.ok) && opts.kind !== 'link') {
      // Older main process (no table reader): fall back to the plain number import.
      const r2 = await ott.importNumbers(f);
      if (!r2 || !r2.ok) return toast((r && r.err) || 'Import failed', 'err');
      const cur = target.value.trim(); target.value = (cur ? cur + '\n' : '') + r2.numbers.join('\n'); target.dispatchEvent(new Event('input'));
      return toast(`Imported ${r2.numbers.length} numbers`);
    }
    if (!r || !r.ok) return toast((r && r.err) || 'Import failed', 'err');
    if (!r.rows.length) return toast('That file is empty', 'err');
    const lines = await columnPickModal(r.rows, f.name, opts);
    if (!lines) return;
    const cur = target.value.trim(); target.value = (cur ? cur + '\n' : '') + lines.join('\n'); target.dispatchEvent(new Event('input'));
    toast(`Imported ${lines.length} ${opts.kind === 'link' ? 'links' : 'numbers'}${lines.some((l) => l.includes(', ')) ? ' with names' : ''}`);
  } });
  const wrap = el('span', {}); wrap.append(el('button', { type: 'button', className: 'btn ghost small', onclick: () => inp.click() }, 'Import CSV / Excel'), inp);
  return wrap;
}

// ================= feature renderers =================
const RENDER = {};

RENDER.broadcast = (b) => {
  // The panel only shows and steers the job; the sending itself lives in bcLoop above.
  const accId = activeId;
  const root = el('div', {});
  let curList = null; // checkList for contacts/chats/groups/members
  const mode = el('select');
  [['numbers', 'Numbers (paste / import)'], ['contacts', 'My contacts'], ['chats', 'Chat list'], ['audience', 'Saved audience'], ['groupmembers', 'Group members'], ['groups', 'Send to groups']]
    .forEach(([v, n]) => mode.append(el('option', { value: v }, n)));
  const numbers = el('textarea', { placeholder: '919876543210\n14155552671, Ravi', style: { minHeight: '120px', fontFamily: 'JetBrains Mono, monospace' } });
  const gsel = el('select');
  const audSel = el('select');
  const targetBox = el('div', {});
  const listHolder = () => targetBox.querySelector('#tgtlist');
  const setList = (items, label, all) => { curList = checkList(items, all ? new Set(items.map((x) => x.jid)) : null); const h = listHolder(); if (h) { h.innerHTML = ''; h.append(curList.node); } if (label) toast(label); paintCount(); };
  async function ensureConn() { if (!(await isConnectedOn(accId))) { toast('WhatsApp not linked', 'err'); return false; } return true; }
  const exec = (expr) => waExecOn(accId, expr);
  const hiddenNote = (r) => r.hidden ? ` · ${r.hidden} hidden (WhatsApp shows no number for them)` : '';
  const useAsNumbers = (items) => {
    mode.value = 'numbers'; renderTarget();
    numbers.value = items.map((r) => r.name ? `${jidNumber(r.jid)}, ${r.name}` : jidNumber(r.jid)).join('\n');
    paintCount(); go(0, true);
  };
  function fillAudiences(sel) {
    const l = audList(); audSel.innerHTML = '';
    if (!l.length) audSel.append(el('option', { value: '' }, 'No saved audiences yet'));
    l.forEach((a) => audSel.append(el('option', { value: a.id }, `${a.name} — ${a.items.length}${a.lastSentAt ? ' · last sent ' + new Date(a.lastSentAt).toLocaleDateString([], { day: 'numeric', month: 'short' }) : ''}`)));
    if (sel && l.some((a) => a.id === sel)) audSel.value = sel;
  }
  const curAudience = () => audList().find((a) => a.id === audSel.value) || null;

  function renderTarget() {
    targetBox.innerHTML = ''; curList = null;
    if (mode.value === 'numbers') {
      targetBox.append(numbers, el('div', { className: 'row' }, importTableBtn(numbers)),
        el('div', { className: 'fp-note' }, 'One number per line. Add a name after a comma (919876543210, Ravi) and it fills [NAME].'));
    } else if (mode.value === 'contacts') {
      targetBox.append(el('button', { className: 'btn small', onclick: async () => {
        if (!(await ensureConn())) return;
        const r = await exec(loadContactsExpr()).catch((e) => ({ list: [], err: String(e) }));
        if (r.err && !r.list.length) return toast('Could not read contacts: ' + r.err, 'err');
        setList(r.list, `${r.list.length} contacts loaded${hiddenNote(r)}`);
      } }, 'Load my contacts'), el('div', { id: 'tgtlist' }));
    } else if (mode.value === 'chats') {
      targetBox.append(el('button', { className: 'btn small', onclick: async () => {
        if (!(await ensureConn())) return;
        const r = await exec(loadChatsExpr()).catch((e) => ({ list: [], err: String(e) }));
        if (r.err && !r.list.length) return toast('Could not read chats: ' + r.err, 'err');
        setList(r.list, `${r.list.length} chats loaded${hiddenNote(r)}`);
      } }, 'Load chat list'), el('div', { className: 'fp-note' }, 'Everyone you have a one-to-one chat with, newest first. Groups are left out.'), el('div', { id: 'tgtlist' }));
    } else if (mode.value === 'audience') {
      fillAudiences();
      const autoNote = el('div', { className: 'fp-note' }, 'This list updates by itself from CommentFlow.');
      const pick = () => { const a = curAudience(); autoNote.hidden = !a || a.id !== CF_AUD_ID; setList(a ? a.items : [], '', true); };
      audSel.onchange = pick;
      targetBox.append(audSel, autoNote, el('div', { className: 'row', style: { marginTop: '8px' } },
        el('button', { className: 'btn small ghost', onclick: () => { const a = curAudience(); if (a) useAsNumbers(a.items); } }, 'Edit as numbers'),
        el('button', { className: 'btn small ghost danger', onclick: async () => {
          const a = curAudience(); if (!a) return;
          if (!(await confirmModal('Delete audience?', `"${a.name}" (${a.items.length} numbers) will be removed. Your WhatsApp chats are not touched.`, 'Delete'))) return;
          store.set(AUD_KEY, audList().filter((x) => x.id !== a.id)); fillAudiences(); pick();
        } }, 'Delete')), el('div', { id: 'tgtlist' }));
      pick();
    } else if (mode.value === 'groups') {
      targetBox.append(el('button', { className: 'btn small', onclick: async () => { if (!(await ensureConn())) return; const gs = await exec("(async()=>{try{const g=await window.__ottListGroups();return g.map(x=>({jid:x.id&&x.id._serialized,name:(x.groupMetadata&&x.groupMetadata.subject)||x.name||x.formattedTitle||''}))}catch(e){return[]}})()").catch(() => []); setList(gs, `${gs.length} groups loaded`); } }, 'Load groups'), el('div', { id: 'tgtlist' }));
    } else if (mode.value === 'groupmembers') {
      targetBox.append(el('div', { className: 'row' }, el('button', { className: 'btn small', onclick: async () => { const n = await loadGroupsInto(gsel); if (n) toast(`${n} groups`); } }, 'Load groups')), gsel, el('div', { className: 'row', style: { marginTop: '8px' } }, el('button', { className: 'btn small', onclick: async () => { const gid = gsel.value; if (!gid) return toast('Pick a group', 'err'); const ps = await exec(`(async()=>{try{${PH_RESOLVER};const p=await WPP.group.getParticipants(${JSON.stringify(gid)});var o=[];for(var i=0;i<p.length;i++){var ph=await _ph(p[i].id);if(ph)o.push({jid:ph+'@c.us',name:''});}return o}catch(e){return[]}})()`).catch(() => []); setList(ps, `${ps.length} members`); } }, 'Load members')), el('div', { id: 'tgtlist' }));
    }
  }
  mode.onchange = renderTarget;

  // ---- skip numbers messaged recently ----
  const skipOn = el('input', { type: 'checkbox', checked: store.get('ott_bc_skip', { on: false }).on });
  const skipDays = el('input', { type: 'number', min: '1', max: '60', value: String(store.get('ott_bc_skip', { days: 7 }).days || 7), style: { width: '64px' }, 'aria-label': 'Days' });
  let chatRecent = new Set(); let chatRecentDays = 0;
  const saveSkip = () => store.set('ott_bc_skip', { on: skipOn.checked, days: +skipDays.value || 7 });
  function recentSet() {
    const days = Math.max(1, +skipDays.value || 7), cut = Date.now() - days * 86400000;
    const s = new Set();
    const log = store.get(SENT_LOG_KEY, {});
    for (const k of Object.keys(log)) if (log[k] >= cut) s.add(k);
    if (chatRecentDays === days) chatRecent.forEach((n) => s.add(n));
    return s;
  }
  const checkChatsBtn = el('button', { type: 'button', className: 'btn small ghost', onclick: async () => {
    const all = rawRecipients().filter((r) => /@c\.us$/.test(r.jid));
    if (!all.length) return toast('Add recipients first', 'err');
    if (!(await ensureConn())) return;
    const days = Math.max(1, +skipDays.value || 7);
    checkChatsBtn.disabled = true; checkChatsBtn.textContent = 'Checking…';
    try {
      const got = await exec(recentFromMeExpr(all.map((r) => r.jid), Date.now() - days * 86400000)).catch(() => []);
      chatRecent = new Set((got || []).map(jidNumber)); chatRecentDays = days;
      skipOn.checked = true; saveSkip();
      toast(`${chatRecent.size} of ${all.length} were messaged in the last ${days} days`);
    } finally { checkChatsBtn.disabled = false; checkChatsBtn.textContent = 'Check WhatsApp chats'; paintCount(); }
  } }, 'Check WhatsApp chats');
  const removeRecentBtn = el('button', { type: 'button', className: 'btn small ghost', onclick: () => {
    const rs = recentSet(); const st = numberStats();
    const keep = st.valid.filter((r) => !rs.has(r.n));
    const gone = st.valid.length - keep.length;
    if (!gone) return toast('None of these numbers were messaged in that time');
    numbers.value = keep.map((r) => r.name ? `${r.n}, ${r.name}` : r.n).join('\n');
    paintCount(); toast(`Removed ${gone} numbers from the list`);
  } }, 'Remove them from the list');
  skipOn.onchange = () => { saveSkip(); paintCount(); };
  skipDays.oninput = () => { saveSkip(); paintCount(); };
  const skipBox = el('div', { className: 'bc-skip' },
    el('label', { style: { flexDirection: 'row', alignItems: 'center', gap: '8px' } }, skipOn, 'Skip numbers messaged in the last', skipDays, 'days'),
    el('div', { className: 'row' }, checkChatsBtn, removeRecentBtn),
    el('div', { className: 'muted small' }, 'Uses numbers this app sent to, plus "Check WhatsApp chats" for messages sent any other way.'));

  // message + formatting toolbar
  const msg = el('textarea', { placeholder: 'Type your message… [NAME] personalizes, {a|b} spins, signature auto-appends', style: { minHeight: '130px' } });
  const bar = el('div', { className: 'fmt-bar' });
  [['B', '*', '*', 'Bold'], ['I', '_', '_', 'Italic'], ['S', '~', '~', 'Strikethrough'], ['</>', '```', '```', 'Monospace']].forEach(([t, bef, aft, nm]) => bar.append(el('button', { type: 'button', className: 'btn small ghost', title: nm, 'aria-label': nm, onclick: () => { wrapSel(msg, bef, aft); paintPreview(); } }, t)));
  bar.append(el('button', { type: 'button', className: 'btn small ghost', title: 'Insert the customer name', onclick: () => { wrapSel(msg, '[NAME]', ''); paintPreview(); } }, '[NAME]'));

  const att = attachControl();
  const dMin = el('input', { type: 'number', value: '4', min: '1' }), dMax = el('input', { type: 'number', value: '9', min: '1' });
  const when = el('input', { type: 'datetime-local' });
  const barI = el('div', { className: 'bar' }); const log = el('div', { className: 'log' });
  const job = () => bcGet(accId);
  const running = () => bcRunning(accId);
  const startBtn = el('button', { className: 'btn primary', onclick: () => run(false) }, 'Send now');
  const schedBtn = el('button', { className: 'btn', onclick: () => run(true) }, 'Schedule');
  const stopBtn = el('button', { className: 'btn danger', onclick: () => bcStop(job()) }, 'Stop');
  const resumeBtn = el('button', { className: 'btn primary', onclick: () => resume(false) }, 'Resume');
  const retryBtn = el('button', { className: 'btn', onclick: () => resume(true) }, 'Retry failed');
  const clearBtn = el('button', { className: 'btn ghost', onclick: async () => {
    const j = job(); if (!j) return;
    const left = bcSplit(j).pending.length;
    if (left && !(await confirmModal('Clear this broadcast?', `${left} numbers have not been sent yet. Save them as an audience first if you want to send later.`, 'Clear'))) return;
    bcDrop(accId); log.innerHTML = ''; paintJob(); paintEta();
  } }, 'New broadcast');

  // ---- Wizard chrome: 1 Recipients → 2 Message → 3 Safety & send ----
  const STEPS = ['Recipients', 'Message', 'Safety & send'];
  let step = 0;
  const stepper = el('ol', { className: 'wz-steps', 'aria-label': 'Broadcast steps' });
  const panes = STEPS.map(() => el('div', { className: 'wz-pane' }));
  const backBtn = el('button', { type: 'button', className: 'btn ghost', onclick: () => go(step - 1) }, '← Back');
  const nextBtn = el('button', { type: 'button', className: 'btn primary', onclick: () => go(step + 1) }, 'Next →');
  const foot = el('div', { className: 'fp-foot' }, backBtn, el('span', { className: 'grow' }), nextBtn);

  // Step 1 — recipients with a live, honest count.
  const countBox = el('div', { className: 'wz-count', 'aria-live': 'polite' });
  function paintCount() {
    countBox.innerHTML = '';
    const raw = rawRecipients(), final = recipients();
    const skipped = raw.length - final.length;
    countBox.append(el('b', {}, String(final.length)), mode.value === 'numbers' ? ' recipients' : ' selected');
    if (mode.value === 'numbers') {
      const st = numberStats();
      if (st.dupes) countBox.append(el('span', { className: 'wz-tag warn' }, st.dupes + ' duplicate' + (st.dupes > 1 ? 's' : '') + ' removed'));
      if (st.invalid) countBox.append(el('span', { className: 'wz-tag bad' }, st.invalid + ' invalid removed'));
    }
    if (skipped > 0) countBox.append(el('span', { className: 'wz-tag warn' }, `${skipped} messaged in the last ${Math.max(1, +skipDays.value || 7)} days skipped`));
    removeRecentBtn.style.display = mode.value === 'numbers' ? '' : 'none';
    skipBox.style.display = mode.value === 'groups' ? 'none' : '';
  }
  numbers.addEventListener('input', paintCount);
  targetBox.addEventListener('change', paintCount);
  targetBox.addEventListener('click', () => setTimeout(paintCount, 0));
  mode.addEventListener('change', () => setTimeout(paintCount, 0));
  const saveAud = async (batches) => {
    const items = recipients();
    const n = await audSaveFlow(items, batches);
    if (n && mode.value === 'audience') { fillAudiences(audSel.value); }
  };
  panes[0].append(lbl('Send to', mode), targetBox, countBox, skipBox,
    el('div', { className: 'row' },
      el('button', { type: 'button', className: 'btn small ghost', onclick: () => saveAud(false) }, 'Save as audience'),
      el('button', { type: 'button', className: 'btn small ghost', onclick: () => saveAud(true) }, 'Save in batches…')),
    el('div', { className: 'fp-note' }, 'Message only customers who know your business. Duplicates and numbers that are too short or too long are removed automatically. Saved audiences appear under "Saved audience" for your next broadcast.'));

  // Step 2 — editor + a WhatsApp-bubble preview with [NAME] filled in.
  const bubble = el('div', { className: 'wa-bubble' });
  const bubbleTime = el('span', { className: 'wa-time' });
  const paintPreview = () => {
    const sample = recipients()[0];
    const name = (sample && sample.name) || 'Ravi';
    const t = (msg.value.trim() || 'Your message preview appears here.').replace(/\[NAME\]/gi, name);
    bubble.innerHTML = '';
    const f = att.get();
    if (f && /^data:image\//.test(f.data || '')) bubble.append(el('img', { src: f.data, alt: '', className: 'wa-img' }));
    else if (f) bubble.append(el('div', { className: 'wa-file' }, '📎 ' + (f.name || 'Attachment')));
    bubble.append(el('div', { className: 'wa-text' }, ...waFormat(t)));
    const d = new Date(); bubbleTime.textContent = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' ✓✓';
    bubble.append(bubbleTime);
  };
  msg.addEventListener('input', paintPreview);
  att.node.addEventListener('change', () => { setTimeout(paintPreview, 250); setTimeout(paintPreview, 1200); });
  att.node.addEventListener('click', () => setTimeout(paintPreview, 0));
  panes[1].append(
    el('div', { className: 'wz-split' },
      el('div', { className: 'wz-col' }, lbl('Message', el('div', {}, bar, msg)), quickInsert(msg), att.node),
      el('div', { className: 'wz-col' }, el('div', { className: 'lbl-text' }, 'Preview'), el('div', { className: 'wa-preview' }, bubble))));

  // Step 3 — pacing, ETA, schedule, live progress.
  const speed = el('input', { type: 'range', min: '2', max: '60', step: '1', value: '6', 'aria-label': 'Average gap between messages (seconds)' });
  const speedOut = el('output', { className: 'wz-speed' });
  const eta = el('div', { className: 'wz-eta' });
  const fromLine = el('div', { className: 'wz-from' });
  const statusLine = el('div', { className: 'bc-status', 'aria-live': 'polite' });
  const stats = { sent: el('b', {}, '0'), failed: el('b', {}, '0'), left: el('b', {}, '0') };
  const statRow = el('div', { className: 'wz-stats', 'aria-live': 'polite' },
    el('div', { className: 'ok' }, stats.sent, el('span', {}, 'Sent')),
    el('div', { className: 'bad' }, stats.failed, el('span', {}, 'Failed')),
    el('div', {}, stats.left, el('span', {}, 'Remaining')));
  const fmtDur = (sec) => { sec = Math.round(sec); if (sec < 60) return sec + ' s'; const m = Math.round(sec / 60); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  const paintEta = () => {
    const j = job();
    const n = j && j.status !== 'done' ? bcSplit(j).pending.length : recipients().length;
    const lo = Math.max(1, +dMin.value || 4), hi = Math.max(lo, +dMax.value || 9);
    speedOut.textContent = lo + '–' + hi + ' s gap';
    eta.textContent = n ? `${n} message${n > 1 ? 's' : ''} to go · about ${fmtDur(n * (lo + hi) / 2)}` : 'No recipients yet';
    if (!j) stats.left.textContent = String(n);
    fromLine.innerHTML = ''; fromLine.append('Sending from: ', el('b', {}, (j && j.accName) || accLabel(accId) || 'current account'));
  };
  // Changing the delay while sending applies from the next message.
  const pushDelay = () => {
    const j = job(); paintEta();
    if (j && j.status !== 'done') { j.dmin = Math.max(1, +dMin.value || 4); j.dmax = Math.max(j.dmin, +dMax.value || 9); bcSave(j); }
  };
  speed.oninput = () => { const v = +speed.value; dMin.value = String(Math.max(1, Math.round(v * 0.65))); dMax.value = String(Math.max(+dMin.value, Math.round(v * 1.5))); pushDelay(); };
  dMin.oninput = dMax.oninput = pushDelay;

  // Sent / not sent / failed, each copyable and reusable.
  const splitBox = el('div', { className: 'bc-split' });
  let splitView = '';
  function paintSplit() {
    const j = job(); splitBox.innerHTML = '';
    if (!j || !j.order.length) return;
    const sp = bcSplit(j);
    const views = [['sent', 'Sent', sp.sent], ['unsent', 'Not sent', sp.pending.concat(sp.failed)], ['failed', 'Failed', sp.failed]];
    const tabs = el('div', { className: 'bc-tabs', role: 'tablist' });
    views.forEach(([k, name, arr]) => tabs.append(el('button', { type: 'button', role: 'tab', className: 'btn small ' + (splitView === k ? '' : 'ghost'), 'aria-selected': String(splitView === k), onclick: () => { splitView = splitView === k ? '' : k; paintSplit(); } }, `${name} (${arr.length})`)));
    splitBox.append(tabs);
    const v = views.find((x) => x[0] === splitView);
    if (!v) return;
    const arr = v[2];
    const lines = arr.map((r) => r.name ? `${jidNumber(r.jid)}, ${r.name}` : jidNumber(r.jid));
    splitBox.append(el('textarea', { readOnly: true, value: lines.join('\n'), style: { minHeight: '90px', fontFamily: 'JetBrains Mono, monospace' }, 'aria-label': v[1] + ' numbers' }),
      el('div', { className: 'row' },
        el('button', { type: 'button', className: 'btn small ghost', disabled: !arr.length, onclick: async () => { try { await navigator.clipboard.writeText(lines.join('\n')); toast(`Copied ${arr.length} numbers`); } catch (_) { toast('Copy failed', 'err'); } } }, 'Copy'),
        el('button', { type: 'button', className: 'btn small ghost', disabled: !arr.length, onclick: () => audSaveFlow(arr, false) }, 'Save as audience'),
        el('button', { type: 'button', className: 'btn small ghost', disabled: !arr.length || running(), onclick: () => useAsNumbers(arr) }, 'Use as recipients')));
  }

  let logCount = -1;
  function paintJob() {
    const j = job();
    const live = !!(j && j.status === 'running');
    startBtn.disabled = live; schedBtn.disabled = live;
    stopBtn.classList.toggle('hidden', !live);
    const sp = j ? bcSplit(j) : null;
    resumeBtn.classList.toggle('hidden', !(j && !live && sp.pending.length));
    retryBtn.classList.toggle('hidden', !(j && !live && sp.failed.length));
    clearBtn.classList.toggle('hidden', !j || live);
    startBtn.classList.toggle('hidden', !!(j && !live && sp.pending.length));
    backBtn.disabled = step === 0 || live;
    statusLine.innerHTML = ''; statusLine.className = 'bc-status';
    if (!j) { stats.sent.textContent = '0'; stats.failed.textContent = '0'; barI.style.width = '0%'; if (logCount) { log.innerHTML = ''; logCount = 0; } splitBox.innerHTML = ''; return; }
    stats.sent.textContent = String(sp.sent.length); stats.failed.textContent = String(sp.failed.length); stats.left.textContent = String(sp.pending.length);
    barI.style.width = Math.round((j.items.length - sp.pending.length) / Math.max(1, j.items.length) * 100) + '%';
    if (live) {
      const s = j.nextAt ? Math.max(0, Math.ceil((j.nextAt - Date.now()) / 1000)) : 0;
      statusLine.classList.add('on');
      statusLine.append(el('i', { className: 'bc-pulse', 'aria-hidden': 'true' }), s ? `Sending · next message in ${s} s` : 'Sending…', el('span', { className: 'muted' }, ' — keeps going if you close this panel or minimise the app'));
    } else if (j.status === 'done') {
      statusLine.classList.add('done'); statusLine.textContent = `Finished — ${sp.sent.length} sent, ${sp.failed.length} failed of ${j.items.length}.`;
    } else {
      statusLine.classList.add('paused');
      statusLine.textContent = (j.note || 'Paused.') + ` ${sp.pending.length} not sent yet.` + (bcNeedsFile(j) ? ` Attach "${j.fileName}" again in step 2 first.` : '');
    }
    if (j.order.length !== logCount) {
      log.innerHTML = '';
      const seen = new Set();
      const recent = j.order.slice(-300);
      const byJid = new Map(j.items.map((r) => [r.jid, r]));
      for (const jid of recent) {
        if (seen.has(jid)) continue; seen.add(jid);
        const st = j.res[jid]; if (!st) continue;
        const r = byJid.get(jid) || { jid };
        line(log, `${st === 'ok' ? '✓' : '✗'} ${r.name || jidNumber(jid)}${st === 'ok' ? '' : ' — ' + st.slice(2)}`, st === 'ok' ? 'ok' : 'bad');
      }
      logCount = j.order.length; log.scrollTop = log.scrollHeight;
      paintSplit(); paintEta();
    }
  }

  panes[2].append(fromLine,
    el('div', { className: 'lbl-text' }, 'Gap between messages ', speedOut),
    speed,
    el('div', { className: 'wz-hint' }, el('span', {}, 'Faster'), el('span', {}, 'Safer')),
    el('details', { className: 'wz-adv' }, el('summary', {}, 'Exact delay'), el('div', { className: 'row' }, lbl('Delay min (s)', dMin), lbl('Delay max (s)', dMax))),
    eta,
    lbl('Schedule for (optional)', when),
    el('div', { className: 'row' }, startBtn, resumeBtn, retryBtn, schedBtn, stopBtn, clearBtn),
    statusLine,
    statRow,
    el('div', { className: 'progress' }, barI), log, splitBox);

  function go(i, force) {
    if (!force && running() && i < 2) return;
    if (!force && i > step && step === 0 && !recipients().length) return toast('Add or select recipients first', 'err');
    if (!force && i > step && step === 1 && !msg.value.trim() && !att.get()) return toast('Write a message or attach a file', 'err');
    step = Math.max(0, Math.min(STEPS.length - 1, i));
    panes.forEach((p, k) => p.classList.toggle('hidden', k !== step));
    stepper.querySelectorAll('li').forEach((li, k) => { li.classList.toggle('on', k === step); li.classList.toggle('done', k < step); if (k === step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
    backBtn.disabled = step === 0 || running();
    nextBtn.classList.toggle('hidden', step === STEPS.length - 1);
    if (step === 1) paintPreview();
    if (step === 2) { paintEta(); paintJob(); }
  }
  STEPS.forEach((n, k) => stepper.append(el('li', {}, el('button', { type: 'button', onclick: () => { if (k <= step) go(k); else { for (let j = step + 1; j <= k; j++) { const before = step; go(j); if (step === before) break; } } } }, el('i', {}, String(k + 1)), n))));

  root.append(stepper, ...panes, foot);
  b.append(root);
  renderTarget();

  // Reopening the panel shows the job that is running (or paused) on this account.
  const j0 = job();
  if (j0) {
    msg.value = j0.message || '';
    dMin.value = String(j0.dmin || 4); dMax.value = String(j0.dmax || 9);
    if (j0.status !== 'done') useAsNumbers(bcSplit(j0).pending);
    go(2, true);
  } else { go(0); }
  paintCount(); paintJob();

  const sub = () => { if (!root.isConnected) { bcSubs.delete(sub); clearInterval(ticker); return; } paintJob(); };
  bcSubs.add(sub);
  const ticker = setInterval(() => { const j = job(); if (!root.isConnected || (j && j.status === 'running' && j.nextAt)) sub(); }, 1000);

  // Numbers mode: "number" or "number, name" per line; dedupe and drop anything that
  // cannot be a phone number (8–15 digits).
  function numberStats() {
    const seen = new Set(); const valid = []; let dupes = 0, invalid = 0;
    for (const rawLine of numbers.value.split(/\r?\n/)) {
      if (!rawLine.trim()) continue;
      const parts = rawLine.split(/[,\t;|]/).map((x) => x.trim()).filter(Boolean);
      let ni = 0, best = -1;
      parts.forEach((p, k) => { const d = digits(p).length; if (/^[\s+\d\-().]+$/.test(p) && d > best) { best = d; ni = k; } });
      const n = digits(parts[ni] || ''); if (!n) continue;
      if (n.length < 8 || n.length > 15) { invalid++; continue; }
      if (seen.has(n)) { dupes++; continue; }
      seen.add(n); valid.push({ n, name: parts.filter((_, k) => k !== ni).join(' ').trim() });
    }
    return { valid, dupes, invalid };
  }
  function rawRecipients() {
    if (mode.value === 'numbers') return numberStats().valid.map((r) => ({ jid: r.n + '@c.us', name: r.name }));
    return curList ? curList.selected() : [];
  }
  function recipients() {
    const raw = rawRecipients();
    if (!skipOn.checked || mode.value === 'groups') return raw;
    const rs = recentSet();
    return raw.filter((r) => !rs.has(jidNumber(r.jid)));
  }
  function resume(retryFailed) {
    const j = job(); if (!j || j.status === 'running') return;
    if (bcNeedsFile(j)) { const f = att.get(); if (f) { j.file = f; j.fileName = f.name; } }
    if (retryFailed) { for (const k of Object.keys(j.res)) if (j.res[k] !== 'ok') delete j.res[k]; j.order = j.order.filter((x) => j.res[x]); }
    j.dmin = Math.max(1, +dMin.value || 4); j.dmax = Math.max(j.dmin, +dMax.value || 9);
    logCount = -1;
    if (bcStart(j)) toast(retryFailed ? 'Retrying failed numbers' : 'Resumed — sending the rest');
  }
  async function run(schedule) {
    if (running()) return;
    const recips = recipients();
    if (!recips.length) return toast('Add or select recipients', 'err');
    if (!msg.value.trim() && !att.get()) return toast('Write a message or attach a file', 'err');
    if (schedule || when.value) {
      if (mode.value === 'groups' || mode.value === 'groupmembers') return toast('Scheduling supports Numbers/Contacts only', 'err');
      if (!when.value) return toast('Pick a schedule time', 'err');
      const t = new Date(when.value).getTime(); if (isNaN(t) || t <= Date.now()) return toast('Pick a future time', 'err');
      const jobs = store.get('ott_schedule', []); const acc = accounts.find(a => a.id === accId);
      jobs.push({ id: 's' + Date.now(), accId, accName: acc ? acc.name : '', numbers: recips.map(r => jidNumber(r.jid)), message: msg.value.trim(), when: new Date(t).toISOString(), firstWhen: new Date(t).toISOString(), delayMin: +dMin.value || 4, delayMax: +dMax.value || 9, status: 'pending', ok: null });
      store.set('ott_schedule', jobs); try { refreshRailBadges(); } catch (_) {} return toast('Broadcast scheduled');
    }
    const old = job();
    if (old && bcSplit(old).pending.length && !(await confirmModal('Start a new broadcast?', `The last broadcast still has ${bcSplit(old).pending.length} numbers not sent. Starting a new one forgets them — use Resume to send them instead.`, 'Start new'))) return;
    if (!(await ensureConn())) return;
    const acc = accounts.find(a => a.id === accId);
    const dmin = Math.max(1, +dMin.value || 4);
    const nj = { id: 'b' + Date.now().toString(36), accId, accName: acc ? acc.name : '', message: msg.value.trim(), file: att.get() || null, dmin, dmax: Math.max(dmin, +dMax.value || 9), items: recips.map((r) => ({ jid: r.jid, name: r.name || '' })), res: {}, order: [], startedAt: Date.now(), audienceId: mode.value === 'audience' ? audSel.value : '', mode: mode.value, status: 'running', note: '', nextAt: 0 };
    delete bcLive[accId];
    logCount = -1;
    bcStart(nj);
  }
};

// Render WhatsApp markdown (*bold* _italic_ ~strike~ ```mono```) as safe DOM nodes.
function waFormat(t) {
  const out = [];
  const re = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|```[\s\S]+?```)/g;
  let last = 0, m;
  while ((m = re.exec(t))) {
    if (m.index > last) out.push(t.slice(last, m.index));
    const tok = m[0];
    if (tok.startsWith('```')) out.push(el('code', {}, tok.slice(3, -3)));
    else if (tok[0] === '*') out.push(el('b', {}, tok.slice(1, -1)));
    else if (tok[0] === '_') out.push(el('i', {}, tok.slice(1, -1)));
    else out.push(el('s', {}, tok.slice(1, -1)));
    last = m.index + tok.length;
  }
  if (last < t.length) out.push(t.slice(last));
  return out;
}

RENDER.direct = (b) => {
  const num = el('input', { placeholder: '919876543210' });
  const msg = el('textarea', { placeholder: 'Your message / caption' });
  const att = attachControl();
  b.append(lbl('Number (with country code)', num), lbl('Message / caption', msg), att.node, quickInsert(msg),
    el('button', { className: 'btn primary', onclick: async () => {
      if (!digits(num.value)) return toast('Enter a number', 'err');
      if (!msg.value.trim() && !att.get()) return toast('Write a message or attach a file', 'err');
      if (!(await isConnected())) return toast('WhatsApp not linked', 'err');
      const file = att.get();
      const r = file ? await sendMedia(num.value, file.data, msg.value.trim(), file.name) : await sendText(num.value, msg.value.trim());
      toast(r.ok ? 'Message sent' : 'Failed: ' + (r.err || ''), r.ok ? 'ok' : 'err');
    } }, 'Send message'));
};

RENDER.link = (b) => {
  const num = el('input', { placeholder: '919876543210' });
  const txt = el('textarea', { placeholder: 'Prefilled message (optional)' });
  const out = el('input', { readOnly: true, placeholder: 'wa.me link appears here' });
  const build = () => { const d = digits(num.value); out.value = d ? `https://wa.me/${d}${txt.value ? '?text=' + encodeURIComponent(txt.value) : ''}` : ''; };
  num.oninput = build; txt.oninput = build;
  b.append(lbl('Number (with country code)', num), lbl('Prefilled text', txt), lbl('Shareable link', out),
    el('div', { className: 'row' },
      el('button', { className: 'btn primary', onclick: () => { build(); if (out.value) { navigator.clipboard.writeText(out.value); toast('Link copied'); } } }, 'Copy link'),
      el('button', { className: 'btn ghost', onclick: () => { build(); if (out.value) { navigator.clipboard.writeText(out.value); toast('Copied — open in any browser'); } } }, 'Copy for browser')));
};

RENDER.signature = (b) => {
  const sig = store.get('ott_sig', { on: false, text: '' });
  const on = el('input', { type: 'checkbox', checked: sig.on, style: { width: 'auto' } });
  const txt = el('textarea', { value: sig.text, placeholder: '— Sent via ' + BRAND.name });
  b.append(
    el('div', { className: 'fp-note' }, 'When enabled, this signature is appended to every Broadcast and Direct message.'),
    el('label', { style: { flexDirection: 'row', alignItems: 'center', gap: '10px' } }, on, 'Enable signature'),
    lbl('Signature text', txt),
    el('button', { className: 'btn primary', onclick: () => { store.set('ott_sig', { on: on.checked, text: txt.value }); toast('Signature saved'); } }, 'Save signature'));
};

// Backfill a category field on older quick replies.
function migrateQuick() {
  const qs = store.get('ott_quick', []); let ch = false;
  for (const q of qs) {
    if (q.category === undefined) { q.category = ''; ch = true; }
    if (!q.title && q.text) { q.title = deriveTitle(q.text); ch = true; } // name older untitled offers
  }
  if (ch) store.set('ott_quick', qs);
}
// Derive a short product name from the first meaningful line of a caption (strips WhatsApp markdown).
function deriveTitle(t) {
  if (!t) return '';
  const first = String(t).split(/\r?\n/).map(s => s.trim()).find(Boolean) || '';
  return first.replace(/[*_~`>#]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
}
// Flatten a caption for the catalog preview: drop markdown, turn line breaks into separators.
function cleanPreview(t) {
  return String(t || '').replace(/[*_~`]+/g, '').replace(/\s*\r?\n\s*/g, ' · ').replace(/\s{2,}/g, ' ').trim();
}
// ---- Website catalogue import ----
// Pull a shop page apart into products. Deliberately layered: the precise signals first,
// the loose ones only as a fallback, because a page that carries data-price or JSON-LD is
// telling us the answer and guessing from visible text would be strictly worse.
//
// JSON-LD is NOT tried first even though it looks authoritative. On a real catalogue it is
// routinely partial — ott24x7.com's ItemList lists 50 of 62 products and carries no price
// at all — so trusting it would silently drop products and every rate.
const CURRENCY = /(?:₹|Rs\.?|INR|\$|€|£)\s*([\d][\d,]*(?:\.\d{1,2})?)/i;
const stripEmoji = (s) => String(s || '').replace(/[\p{Extended_Pictographic}️‍]/gu, '').replace(/\s+/g, ' ').trim();
const priceFrom = (s) => { const m = CURRENCY.exec(String(s || '')); return m ? Number(m[1].replace(/,/g, '')) || 0 : 0; };
const txt = (n, sel) => { const x = n && n.querySelector(sel); return x ? x.textContent.replace(/\s+/g, ' ').trim() : ''; };

function parseCatalog(html, baseUrl) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const abs = (u) => { try { return new URL(u, baseUrl).href; } catch { return ''; } };
  const out = [];
  const seen = new Set();
  const push = (p) => {
    const key = (p.title || '').toLowerCase();
    if (!p.title || seen.has(key)) return;
    seen.add(key); out.push(p);
  };

  // 1. Cards that state their own price. Cleanest signal a page can give.
  for (const c of doc.querySelectorAll('[data-price]')) {
    // Skip a nested button that repeats its card's price — take the outermost node only.
    if (c.parentElement && c.parentElement.closest('[data-price]')) continue;
    const name = txt(c, 'h1,h2,h3,h4') || c.getAttribute('data-name') || '';
    const img = c.querySelector('img');
    push({
      title: stripEmoji(name).trim(),
      price: Number(c.getAttribute('data-price')) || priceFrom(txt(c, '.price')),
      desc: txt(c, '.desc,.description,p'),
      category: stripEmoji(txt(c, '.cat,.category')),
      image: img ? abs(img.getAttribute('src') || '') : '',
      url: abs(c.getAttribute('href') || (c.querySelector('a') || {}).getAttribute?.('href') || ''),
    });
  }

  // 2. JSON-LD Product entries — used to fill gaps, not as the source of truth.
  if (!out.length) {
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      let j; try { j = JSON.parse(s.textContent.trim()); } catch { continue; }
      const nodes = [];
      const walk = (v) => {
        if (Array.isArray(v)) return v.forEach(walk);
        if (!v || typeof v !== 'object') return;
        if (v['@type'] === 'Product') nodes.push(v);
        Object.values(v).forEach(walk);
      };
      walk(j);
      for (const p of nodes) {
        const offer = [].concat(p.offers || [])[0] || {};
        push({
          title: stripEmoji(p.name), price: Number(offer.price) || priceFrom(offer.price),
          desc: String(p.description || ''), category: stripEmoji(p.category || ''),
          image: abs([].concat(p.image || [])[0] || ''), url: abs(p.url || ''),
        });
      }
    }
  }

  // 3. Last resort: any link whose own text carries a heading and a currency amount.
  if (!out.length) {
    for (const a of doc.querySelectorAll('a')) {
      const head = txt(a, 'h1,h2,h3,h4');
      if (!head || !CURRENCY.test(a.textContent)) continue;
      const img = a.querySelector('img');
      push({
        title: stripEmoji(head), price: priceFrom(a.textContent),
        desc: txt(a, 'p'), category: stripEmoji(txt(a, '.cat,.category')),
        image: img ? abs(img.getAttribute('src') || '') : '', url: abs(a.getAttribute('href') || ''),
      });
    }
  }
  return out;
}

// Build the message that actually gets sent. Name and rate belong in the text, not only in
// the fields, or a product reaches the customer as a bare description.
function catalogMessage(p) {
  const bits = [];
  if (p.title) bits.push('*' + p.title + '*');
  if (p.price > 0) bits.push('₹' + Number(p.price).toLocaleString('en-IN'));
  const head = bits.join('\n');
  return p.desc ? (head ? head + '\n\n' + p.desc : p.desc) : head;
}

// Send a saved product/offer straight to the currently open WhatsApp chat.
async function sendQuickToActiveChat(it) {
  const wv = document.querySelector(`webview[data-acc="${activeId}"]`);
  if (!wv || !wv.dataset.injected) { toast('Open a WhatsApp chat first', 'err'); return; }
  const payload = JSON.stringify({ text: spin(it.text || ''), data: it.data || null, filename: it.filename || 'file' });
  const js = `(function(){try{if(window.__ott_lic_locked)return 'locked';var q=${payload};var c=window.WPP&&WPP.chat.getActiveChat&&WPP.chat.getActiveChat();if(!c)return 'nochat';if(q.data){WPP.chat.sendFileMessage(c.id,q.data,{type:'auto',caption:q.text||'',filename:q.filename,createChat:true});}else{WPP.chat.sendTextMessage(c.id,q.text,{createChat:true});}return 'ok';}catch(e){return 'err:'+(e&&e.message);}})()`;
  const r = await wv.executeJavaScript(js).catch(() => 'err');
  if (r === 'ok') toast('Sent to open chat');
  else if (r === 'nochat') toast('Open a chat in WhatsApp first', 'err');
  else toast('Send failed', 'err');
}

RENDER.quick = (b) => {
  migrateQuick();
  const refreshChips = () => { accounts.forEach(a => applyQuickReplies(a.id)); };

  const title = el('input', { placeholder: 'Product / offer name (max 40)', maxLength: 40 });
  const category = el('input', { placeholder: 'Category (e.g. Ebooks, Courses)', maxLength: 30 });
  const mtype = el('select'); [['text', 'Text only'], ['image', 'Image / Video'], ['audio', 'Audio'], ['doc', 'Document']].forEach(([v, n]) => mtype.append(el('option', { value: v }, n)));
  const text = el('textarea', { placeholder: 'Caption / message (supports {a|b} spin)' });
  // Rates live on the product so a deal can pull them in instead of being retyped, and so
  // the margin reaches Sales & Expenses without the seller doing the arithmetic.
  const sell = el('input', { type: 'number', min: '0', placeholder: 'What you sell it for' });
  const cost = el('input', { type: 'number', min: '0', placeholder: 'What it costs you' });
  const att = attachControl('*'); att.node.style.display = 'none';
  const chipChk = chk(false);
  const buyLink = el('input', { placeholder: 'https://yourshop.com/product', spellcheck: false });
  mtype.onchange = () => { att.node.style.display = mtype.value === 'text' ? 'none' : 'flex'; };

  const list = el('div', { className: 'rules' });
  const search = el('input', { placeholder: 'Search products…' });
  const catF = el('select');

  // Bulk selection holds indices into the full ott_quick array, and deliberately survives
  // search and category changes: narrow, select, narrow again, then delete once. Because
  // that means a selection can include rows you cannot currently see, every count shown —
  // and the confirm — is the true total, never just the visible ones.
  let selected = new Set();
  let visible = []; // indices matching the current filter, for "select all"
  const selAll = chk(false);
  const selCount = el('b', {});
  const bulkBar = el('div', {
    className: 'row',
    style: {
      display: 'none', alignItems: 'center', gap: '10px', margin: '0 0 8px',
      padding: '8px 12px', border: '1px solid var(--line)', borderRadius: '10px',
      background: 'rgba(18,184,102,.06)',
    },
  });
  const bulkDelete = async () => {
    const qs = store.get('ott_quick', []);
    // A stale index can only mean the list changed under us; dropping them keeps the count
    // honest rather than deleting the wrong row.
    const hit = [...selected].filter((i) => i >= 0 && i < qs.length);
    if (!hit.length) return;
    if (!(await confirmModal(`Delete ${hit.length} saved product${hit.length === 1 ? '' : 's'}?`, 'This cannot be undone.', 'Delete'))) return;
    const kill = new Set(hit);
    if (store.set('ott_quick', qs.filter((_, idx) => !kill.has(idx)))) {
      selected = new Set();
      drawFilters(); draw(); refreshChips();
      toast(`Deleted ${hit.length} product${hit.length === 1 ? '' : 's'}`);
    }
  };
  selAll.onchange = () => {
    // Scoped to what the filter is showing — "select all" while searching must never reach
    // products the search excluded.
    if (selAll.checked) visible.forEach((i) => selected.add(i));
    else visible.forEach((i) => selected.delete(i));
    draw();
  };
  bulkBar.append(
    chkRow(selAll, 'Select all shown'),
    el('span', { style: { flex: '1' } }),
    selCount,
    el('button', { className: 'btn small ghost', onclick: () => { selected = new Set(); draw(); } }, 'Clear'),
    el('button', { className: 'btn small', onclick: () => {
      const qs = store.get('ott_quick', []);
      const hit = [...selected].filter((i) => i >= 0 && i < qs.length).map((i) => qs[i]);
      if (!hit.length) return toast('Select products first', 'err');
      queueProductOffers(hit);
    } }, 'Add to rotation'),
    el('button', { className: 'btn small ghost', style: { color: 'var(--danger)' }, onclick: bulkDelete }, 'Delete selected'));

  const drawFilters = () => {
    const cur = catF.value;
    const cats = [...new Set(store.get('ott_quick', []).map(q => (q.category || '').trim()).filter(Boolean))].sort();
    catF.innerHTML = ''; catF.append(el('option', { value: 'all' }, 'All categories'));
    cats.forEach(c => catF.append(el('option', { value: c }, c)));
    if ([...catF.options].some(o => o.value === cur)) catF.value = cur;
  };
  const draw = () => {
    list.innerHTML = '';
    const qs = store.get('ott_quick', []);
    const q = (search.value || '').toLowerCase(), cf = catF.value;
    const items = qs.map((it, i) => ({ it, i })).filter(({ it }) =>
      (cf === 'all' || (it.category || '') === cf) &&
      (!q || (it.title || '').toLowerCase().includes(q) || (it.text || '').toLowerCase().includes(q) || (it.category || '').toLowerCase().includes(q)));
    visible = items.map(({ i }) => i);
    // Drop indices that no longer exist so the count can never overstate what will be deleted.
    selected = new Set([...selected].filter((i) => i >= 0 && i < qs.length));
    const n = selected.size;
    bulkBar.style.display = qs.length ? 'flex' : 'none';
    selAll.checked = visible.length > 0 && visible.every((i) => selected.has(i));
    selCount.textContent = n ? `${n} selected` : '';
    selCount.style.color = n ? 'var(--danger)' : 'var(--muted)';
    if (!items.length) {
      if (qs.length) list.append(el('div', { className: 'muted empty-state' }, 'No products match your search.'));
      else list.append(emptyState('No quick replies yet', 'Save your price list, timings or a product photo once — then send it to any chat in one click.',
        [el('button', { type: 'button', className: 'btn small primary', onclick: () => { const f = b.querySelector('input,textarea'); if (f) f.focus(); } }, '＋ Add your first reply')]));
      return;
    }
    list.append(el('div', { className: 'muted', style: { fontSize: '12px', margin: '0 0 8px' } },
      items.length + ' item(s)' + (n && n > items.length ? ` · ${n} selected in total` : '')));
    items.forEach(({ it, i }) => list.append(catalogItem(it, i)));
  };
  function catalogItem(it, i) {
    const isImg = it.data && /^data:image\//.test(it.data);
    const thumb = isImg
      ? el('img', { src: it.data, style: { width: '46px', height: '46px', objectFit: 'cover', borderRadius: '8px', flex: 'none' } })
      : el('div', { style: { width: '46px', height: '46px', borderRadius: '8px', flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(18,184,102,.12)', fontSize: '20px' } }, it.data ? '📎' : '💬');
    const box = chk(selected.has(i));
    box.style.marginTop = '15px';
    box.onchange = () => { if (box.checked) selected.add(i); else selected.delete(i); draw(); };
    return el('div', { className: 'card', style: { padding: '10px 12px', marginBottom: '8px', display: 'flex', gap: '10px', alignItems: 'flex-start', ...(selected.has(i) ? { borderColor: 'var(--danger)' } : {}) } },
      box,
      thumb,
      el('div', { style: { flex: '1', minWidth: '0' } },
        el('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
          el('b', {}, it.title || deriveTitle(it.text) || '(untitled)'),
          it.category ? el('span', { className: 'muted', style: { fontSize: '11px', border: '1px solid var(--line)', borderRadius: '10px', padding: '1px 8px' } }, it.category) : null,
          it.pinned !== false ? el('span', { title: 'Shows as chip on chat bar', style: { fontSize: '11px' } }, '📌') : null,
          Number(it.sell) > 0 ? el('span', { className: 'rate-tag', title: 'Selling rate' }, '₹' + Number(it.sell).toLocaleString('en-IN')) : null,
          Number(it.cost) > 0 ? el('span', { className: 'rate-tag cost', title: 'Purchase rate' }, 'cost ₹' + Number(it.cost).toLocaleString('en-IN')) : null,
          Number(it.sell) > 0 && Number(it.cost) > 0 ? marginChip(it.sell, it.cost, 'Profit per sale') : null),
        el('div', { className: 'muted', style: { fontSize: '12px', marginTop: '3px', lineHeight: '1.45', display: '-webkit-box', WebkitLineClamp: '2', WebkitBoxOrient: 'vertical', overflow: 'hidden' } }, cleanPreview(it.text) || it.filename || ''),
        el('div', { className: 'row', style: { marginTop: '8px' } },
          el('button', { className: 'btn small', onclick: () => sendQuickToActiveChat(it) }, '➤ Send to chat'),
          el('button', { className: 'btn small ghost', onclick: () => queueProductOffers([it]) }, 'Add to rotation'),
          el('button', { className: 'btn small ghost', onclick: () => { const qs = store.get('ott_quick', []); qs[i].pinned = qs[i].pinned === false; store.set('ott_quick', qs); draw(); refreshChips(); } }, it.pinned !== false ? 'Unpin' : 'Pin chip'),
          el('button', { className: 'btn small ghost', style: { color: 'var(--danger)' }, onclick: () => { const qs = store.get('ott_quick', []); qs.splice(i, 1); store.set('ott_quick', qs); drawFilters(); draw(); refreshChips(); } }, 'Delete'))));
  }
  search.oninput = draw; catF.onchange = draw;

  // ---- Import a catalogue from a website ----
  const impUrl = el('input', { placeholder: 'https://your-shop.com/products', spellcheck: false });
  const impSkip = chk(true);
  const impImgs = chk(false);
  const impOut = el('div', { style: { display: 'none', marginTop: '8px' } });
  const impList = el('div', { className: 'log', style: { maxHeight: '210px', marginTop: '6px' } });
  const impBar = el('div', { className: 'row', style: { alignItems: 'center', gap: '10px', marginTop: '6px' } });
  const impCount = el('span', { className: 'muted', style: { fontSize: '12px', flex: '1' } });
  const impGo = el('button', { className: 'btn primary small', onclick: () => runImport() }, 'Import selected');
  let found = [];
  let picked = new Set();

  const existingTitles = () => new Set(store.get('ott_quick', []).map((q) => String(q.title || '').trim().toLowerCase()));

  const drawFound = () => {
    const have = existingTitles();
    impList.innerHTML = '';
    found.forEach((p, i) => {
      const dupe = have.has(String(p.title || '').trim().toLowerCase());
      const box = chk(picked.has(i));
      box.onchange = () => { if (box.checked) picked.add(i); else picked.delete(i); drawFound(); };
      impList.append(el('label', {
        style: { display: 'flex', gap: '8px', alignItems: 'flex-start', padding: '4px 2px', opacity: dupe && impSkip.checked ? '.45' : '1' },
      }, box,
        el('span', { style: { flex: '1', minWidth: '0' } },
          el('b', {}, p.title),
          p.price > 0 ? el('span', { className: 'rate-tag', style: { marginLeft: '6px' } }, '₹' + p.price.toLocaleString('en-IN')) : null,
          p.category ? el('span', { className: 'muted', style: { fontSize: '11px', marginLeft: '6px' } }, p.category) : null,
          dupe ? el('span', { className: 'muted', style: { fontSize: '11px', marginLeft: '6px' } }, '· already saved') : null,
          el('div', { className: 'muted', style: { fontSize: '11.5px', marginTop: '1px' } }, (p.desc || '').slice(0, 90)))));
    });
    const n = [...picked].filter((i) => !(impSkip.checked && have.has(String(found[i]?.title || '').trim().toLowerCase()))).length;
    impCount.textContent = `${n} of ${found.length} will be imported`;
    impGo.disabled = !n;
    impGo.style.opacity = n ? '1' : '.5';
  };

  impBar.append(
    el('button', { className: 'btn small ghost', onclick: () => { picked = new Set(found.map((_, i) => i)); drawFound(); } }, 'Select all'),
    el('button', { className: 'btn small ghost', onclick: () => { picked = new Set(); drawFound(); } }, 'None'),
    impCount, impGo);
  impSkip.onchange = drawFound;

  async function runFetch(btn) {
    const url = impUrl.value.trim();
    if (!url) return toast('Paste a product page address', 'err');
    if (!window.ott || !ott.catalogFetch) return toast('Update the app to use catalogue import', 'err');
    btn.disabled = true; btn.textContent = 'Fetching…';
    try {
      const r = await ott.catalogFetch(url);
      if (!r || !r.ok) return toast(r?.err || 'Could not open that page', 'err');
      found = parseCatalog(r.html, r.url).filter((p) => p.title);
      if (!found.length) { impOut.style.display = 'none'; return toast('No products found on that page', 'err'); }
      // Default to importing what is genuinely new, so a re-run is safe to click.
      const have = existingTitles();
      picked = new Set(found.map((_, i) => i).filter((i) => !have.has(String(found[i].title).trim().toLowerCase())));
      impOut.style.display = 'block';
      drawFound();
      toast(`Found ${found.length} product(s)`);
    } finally { btn.disabled = false; btn.textContent = 'Fetch products'; }
  }

  async function runImport() {
    const have = existingTitles();
    const rows = [...picked].sort((a, c) => a - c).map((i) => found[i])
      .filter((p) => p && !(impSkip.checked && have.has(String(p.title).trim().toLowerCase())));
    if (!rows.length) return;
    impGo.disabled = true;
    let images = 0, skipped = 0;
    try {
      const qs = store.get('ott_quick', []);
      for (const [n, p] of rows.entries()) {
        const item = {
          // Kept so the assistant can paste a real buy link, the way the Telegram bot does.
          // Without it a reply can name a product but never point at it.
          url: p.url || '',
          title: p.title, category: p.category || '', text: catalogMessage(p),
          // Never pinned on import: sixty new chips would bury the chat bar. Pin the few
          // you actually use from the list below.
          pinned: false, sell: Number(p.price) || 0, cost: 0,
        };
        if (impImgs.checked && p.image) {
          // Count the row, not the successes — a run where every image is refused would
          // otherwise sit on "1/63" and look hung.
          impCount.textContent = `Fetching image ${n + 1}/${rows.length}…`;
          const img = await ott.catalogImage(p.image).catch(() => null);
          if (img && img.ok) { item.data = img.dataUri; item.filename = (p.title || 'product') + '.jpg'; images++; }
          else skipped++;
        }
        qs.push(item);
      }
      // localStorage is a hard ceiling and base64 images eat it fast, so a failed write has
      // to say so rather than look like a silent no-op.
      if (!store.set('ott_quick', qs)) {
        return toast('Storage full — import without images, or delete some products first', 'err');
      }
      found = []; picked = new Set(); impOut.style.display = 'none';
      drawFilters(); draw(); refreshChips();
      toast(`Imported ${rows.length} product(s)`
        + (images ? ` with ${images} image(s)` : '')
        + (skipped ? ` · ${skipped} image(s) unusable` : ''));
    } finally { impGo.disabled = false; }
  }

  impOut.append(impList, impBar);

  b.append(
    el('div', { className: 'fp-note' }, 'Save your product offers once. Send to chat posts one into the open chat now. Add to rotation puts it on the product rotation list, and it goes out only when the schedule is due.'),
    lbl('Product / offer name', title),
    el('div', { className: 'row' }, lbl('Category', category), lbl('Type', mtype)),
    el('div', { className: 'row' }, lbl('Selling rate ₹', sell), lbl('Purchase rate ₹', cost)),
    lbl('Buy link — the assistant sends this when a customer wants to order', buyLink),
    el('div', { className: 'fp-note', style: { margin: '-2px 0 0' } },
      'Optional. Fill these in and “Deal done” will pick them up for you — the difference becomes your profit in Sales & Expenses.'),
    lbl('Caption / message', text), att.node,
    chkRow(chipChk, 'Also show as a quick chip on the chat bar'),
    el('button', { className: 'btn primary', onclick: () => {
      const f = att.get();
      if (!title.value.trim() && !text.value.trim() && !f) return toast('Add a name, caption, or file', 'err');
      const qs = store.get('ott_quick', []);
      qs.push({ title: title.value.trim() || deriveTitle(text.value), category: category.value.trim(), text: text.value.trim(), url: buyLink.value.trim(), data: f ? f.data : undefined, filename: f ? f.name : undefined, pinned: chipChk.checked, sell: Number(sell.value) || 0, cost: Number(cost.value) || 0 });
      if (store.set('ott_quick', qs)) { title.value = text.value = category.value = sell.value = cost.value = buyLink.value = ''; mtype.value = 'text'; att.node.style.display = 'none'; chipChk.checked = false; drawFilters(); draw(); refreshChips(); toast('Product saved'); }
    } }, '＋ Save product / offer'),
    el('div', { style: { borderTop: '1px solid var(--line)', margin: '8px 0' } }),
    el('div', { className: 'fp-note' },
      'Or pull a whole catalogue from your website — name, price, category and description '
      + 'are read straight off the product page.'),
    lbl('Product page address', impUrl),
    el('div', { className: 'row', style: { alignItems: 'center' } },
      el('button', { className: 'btn', onclick: (e) => runFetch(e.currentTarget) }, 'Fetch products'),
      chkRow(impSkip, 'Skip ones already saved'),
      chkRow(impImgs, 'Also fetch images')),
    el('div', { className: 'fp-note', style: { margin: '-2px 0 0' } },
      'Images are stored inside the app, so a large catalogue can fill its storage. '
      + 'Leave them off unless you need them.'),
    impOut,
    el('div', { style: { borderTop: '1px solid var(--line)', margin: '8px 0' } }),
    el('div', { className: 'row' }, lbl('Search', search), lbl('Category', catF)),
    bulkBar,
    list);
  drawFilters(); draw();
};

RENDER.filter = (b) => {
  const nums = el('textarea', { placeholder: 'One number per line', style: { minHeight: '150px', fontFamily: 'JetBrains Mono, monospace' } });
  const out = el('div', { className: 'log' }); let results = [];
  b.append(el('div', { className: 'fp-note' }, 'Checks which numbers have an active WhatsApp account (uses the linked account).'),
    lbl('Numbers', nums),
    el('div', { className: 'row' }, importBtn(nums)),
    el('div', { className: 'row' },
      el('button', { className: 'btn primary', onclick: run }, 'Check numbers'),
      el('button', { className: 'btn ghost', onclick: () => { if (results.length) downloadCsv('wa-number-filter.csv', results, ['number', 'onWhatsApp']); } }, 'Export CSV')),
    out);
  async function run() {
    const list = nums.value.split(/\r?\n/).map(s => digits(s)).filter(Boolean);
    if (!list.length) return toast('Add numbers', 'err');
    if (!(await isConnected())) return toast('WhatsApp not linked', 'err');
    const t = bgBegin('filter', b, `Checking ${list.length} numbers`); if (!t) return;
    try {
      out.innerHTML = ''; results = [];
      for (const n of list) {
        if (t.stopped) { line(out, `Stopped after ${results.length} of ${list.length}.`, 'bad'); break; }
        const on = await t.exec(`(async()=>{try{return !!(await WPP.contact.queryExists(${JSON.stringify(n + '@c.us')}))}catch(e){return false}})()`).catch(() => false);
        if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); break; }
        results.push({ number: n, onWhatsApp: on ? 'yes' : 'no' });
        line(out, `${on ? '✓' : '✗'} ${n} — ${on ? 'on WhatsApp' : 'not found'}`, on ? 'ok' : 'bad');
        await bgSleep(t, 400); if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); break; }
      }
      if (!licLocked) toast(`Checked ${results.length} · ${results.filter(r => r.onWhatsApp === 'yes').length} on WhatsApp`);
    } finally { bgEnd(t); }
  }
};

RENDER.extractor = (b) => {
  const source = el('select');
  [['contacts', 'From Contacts'], ['chatlist', 'From Chat List'], ['groups', 'From Groups'], ['label', 'From Label (Business)']].forEach(([v, n]) => source.append(el('option', { value: v }, n)));
  const filter = el('select'); [['all', 'All numbers'], ['saved', 'Saved only'], ['unsaved', 'Unsaved only']].forEach(([v, n]) => filter.append(el('option', { value: v }, n)));
  const scope = el('select'); [['all', 'All groups'], ['specific', 'Specific group']].forEach(([v, n]) => scope.append(el('option', { value: v }, n)));
  const gsel = el('select'), lsel = el('select');
  const opts = el('div', {}), out = el('div', { className: 'log' }); let rows = [];
  const ensureConn = async () => { if (!(await isConnected())) { toast('WhatsApp not linked', 'err'); return false; } return true; };

  function renderOpts() {
    opts.innerHTML = '';
    const s = source.value;
    if (s === 'chatlist') opts.append(lbl('Filter', filter));
    else if (s === 'groups') {
      opts.append(lbl('Scope', scope));
      if (scope.value === 'specific') opts.append(el('div', { className: 'row' }, el('button', { className: 'btn small', onclick: async () => { const n = await loadGroupsInto(gsel); if (n) toast(`${n} groups`); } }, 'Load groups')), gsel);
      opts.append(lbl('Filter', filter));
    } else if (s === 'label') {
      opts.append(el('div', { className: 'fp-note' }, 'Labels require a WhatsApp Business account.'),
        el('div', { className: 'row' }, el('button', { className: 'btn small', onclick: loadLabels }, 'Load labels')), lsel, lbl('Filter', filter));
    }
  }
  source.onchange = renderOpts; scope.onchange = renderOpts;
  async function loadLabels() {
    if (!(await ensureConn())) return;
    const ls = await waExec("(async()=>{try{return (await WPP.labels.getAllLabels()).map(l=>({id:(l.id||'')+'',name:l.name||''}))}catch(e){return[]}})()").catch(() => []);
    lsel.innerHTML = ''; if (!ls.length) { lsel.append(el('option', {}, 'No labels (Business only)')); return toast('No labels found', 'err'); }
    ls.forEach(l => lsel.append(el('option', { value: l.id }, l.name))); toast(`${ls.length} labels`);
  }
  const RES = PH_RESOLVER;
  const applyFilter = (list, f) => f === 'saved' ? list.filter(x => x.saved) : f === 'unsaved' ? list.filter(x => !x.saved) : list;
  let skippedLid = 0;
  function finish(msg) {
    out.innerHTML = '';
    if (msg) { line(out, msg, 'bad'); toast(msg, 'err'); return; }
    if (!rows.length) { line(out, 'No usable numbers (WhatsApp is hiding them as privacy LIDs).', 'bad'); toast('No numbers found', 'err'); return; }
    rows.slice(0, 300).forEach(r => line(out, `${r.number}${r.name ? ' · ' + r.name : ''}${r.saved != null ? (r.saved ? '  (saved)' : '  (unsaved)') : ''}`, 'ok'));
    if (skippedLid) line(out, `(${skippedLid} skipped — number hidden by WhatsApp privacy/LID)`, 'bad');
    toast(`Extracted ${rows.length}${skippedLid ? ' · ' + skippedLid + ' hidden' : ''}`);
  }
  async function run() {
    if (!(await ensureConn())) return;
    const t = bgBegin('extractor', b, 'Extracting numbers'); if (!t) return;
    try { await extract(t); } finally { bgEnd(t); }
  }
  async function extract(t) {
    const waExec = t.exec;
    rows = []; skippedLid = 0; out.innerHTML = ''; line(out, 'Extracting…');
    const s = source.value, f = filter.value; let raw = [];
    if (s === 'contacts') {
      raw = await waExec(`(async()=>{try{${RES};const c=await WPP.contact.list();var o=[];for(var i=0;i<c.length;i++){var x=c[i];if(!(x.isMyContact||x.isAddressBookContact))continue;if(x.id&&(x.id.server==='g.us'||x.id.server==='broadcast'||x.id.server==='newsletter'))continue;var ph='';try{if(x.phoneNumber&&x.phoneNumber.user)ph=String(x.phoneNumber.user);}catch(e){}if(!ph)ph=await _ph(x.id);o.push({number:ph,name:x.name||x.pushname||'',saved:true});}return o;}catch(e){return[]}})()`).catch(() => []);
      if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); return; }
    } else if (s === 'chatlist') {
      raw = await waExec(`(async()=>{try{${RES};const l=await WPP.chat.list();var o=[];for(var i=0;i<l.length;i++){var c=l[i];if(c.isGroup||(c.id&&c.id.server==='g.us'))continue;var ph=await _ph(c.id);o.push({number:ph,name:(c.contact&&c.contact.name)||'',saved:!!(c.contact&&c.contact.isMyContact)});}return o;}catch(e){return[]}})()`).catch(() => []);
      if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); return; }
    } else if (s === 'groups') {
      const saved = await savedSet(t.acc); let gids = [];
      if (scope.value === 'specific') { if (!gsel.value) return finish('Load & pick a group'); gids = [gsel.value]; }
      else gids = await waExec("(async()=>{try{const g=await window.__ottListGroups();return g.map(x=>x.id&&x.id._serialized).filter(Boolean)}catch(e){return[]}})()").catch(() => []);
      if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); return; }
      const seen = new Set();
      for (const gid of gids) {
        if (t.stopped) break;
        const ms = await waExec(`(async()=>{try{${RES};const p=await WPP.group.getParticipants(${JSON.stringify(gid)});var o=[];for(var i=0;i<p.length;i++){var ph=await _ph(p[i].id);o.push({number:ph});}return o;}catch(e){return[]}})()`).catch(() => []);
        if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); break; }
        for (const m of ms) { if (!m.number) { skippedLid++; continue; } if (seen.has(m.number)) continue; seen.add(m.number); raw.push({ number: m.number, name: '', saved: saved.has(m.number) }); }
      }
      if (licLocked) return;
      rows = applyFilter(raw, f); return finish();
    } else if (s === 'label') {
      if (!lsel.value) return finish('Load & pick a label');
      raw = await waExec(`(async()=>{try{${RES};const l=await WPP.chat.list({withLabels:[${JSON.stringify(lsel.value)}]});var o=[];for(var i=0;i<l.length;i++){var c=l[i];var ph=await _ph(c.id);o.push({number:ph,name:(c.contact&&c.contact.name)||'',saved:!!(c.contact&&c.contact.isMyContact)});}return o;}catch(e){return[]}})()`).catch(() => []);
      if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); return; }
    }
    skippedLid += raw.filter(r => !r.number).length;
    rows = applyFilter(raw.filter(r => r.number), f);
    finish();
  }
  function exportGoogle() {
    const withNums = (rows || []).filter(r => r.number);
    if (!withNums.length) return toast('Extract numbers first', 'err');
    const cols = ['First Name', 'Middle Name', 'Last Name', 'Phonetic First Name', 'Phonetic Middle Name', 'Phonetic Last Name', 'Name Prefix', 'Name Suffix', 'Nickname', 'File As', 'Organization Name', 'Organization Title', 'Organization Department', 'Birthday', 'Notes', 'Photo', 'Labels', 'Phone 1 - Label', 'Phone 1 - Value'];
    const g = withNums.map(r => {
      const o = {}; cols.forEach(c => (o[c] = ''));
      o['First Name'] = r.name || r.number;
      o['Labels'] = '* myContacts';
      o['Phone 1 - Label'] = 'Mobile';
      o['Phone 1 - Value'] = '+' + String(r.number).replace(/\D/g, '');
      return o;
    });
    downloadCsv('google-contacts.csv', g, cols);
    toast(`Exported ${g.length} for Google Contacts`);
  }
  b.append(
    el('div', { className: 'fp-note' }, 'Extract real WhatsApp numbers from THIS account. “Saved” = in your phone contacts. Numbers WhatsApp hides as privacy LIDs are skipped. Use “Google Contacts” for a CSV you can import at contacts.google.com.'),
    lbl('Source', source), opts,
    el('div', { className: 'row' },
      el('button', { className: 'btn primary', onclick: run }, 'Extract'),
      el('button', { className: 'btn ghost', onclick: () => { if (rows.length) downloadCsv(BRAND.slug + '-numbers.csv', rows, ['number', 'name', 'saved']); else toast('Extract first', 'err'); } }, 'Export CSV'),
      el('button', { className: 'btn ghost', onclick: exportGoogle }, 'Google Contacts')),
    out);
  renderOpts();
};

RENDER.translate = (b) => {
  const src = el('textarea', { placeholder: 'Text to translate' });
  const tl = el('select'); [['en', 'English'], ['hi', 'Hindi'], ['es', 'Spanish'], ['pt', 'Portuguese'], ['ar', 'Arabic'], ['fr', 'French'], ['id', 'Indonesian'], ['ru', 'Russian']].forEach(([v, n]) => tl.append(el('option', { value: v }, n)));
  const out = el('textarea', { readOnly: true, placeholder: 'Translation' });
  b.append(lbl('Source text', src), lbl('Translate to', tl),
    el('button', { className: 'btn primary', onclick: async () => {
      if (!src.value.trim()) return toast('Enter text', 'err');
      const r = await ott.translate(src.value, tl.value);
      if (r.ok) { out.value = r.text; toast('Translated'); } else toast('Translate failed', 'err');
    } }, 'Translate'),
    lbl('Result', out),
    el('button', { className: 'btn ghost', onclick: () => { if (out.value) { navigator.clipboard.writeText(out.value); toast('Copied'); } } }, 'Copy result'));
};

const COND = { contains: 'Contains', exact: 'Exact', startsWith: 'Starts with', endsWith: 'Ends with' };
RENDER.autoreply = (b) => {
  const key = `ott_ar_${activeId}`;
  const cfg = store.get(key, { on: false, rules: [], fallback: '' });
  cfg.rules = (cfg.rules || []).map(r => ({ type: r.type || 'contains', keyword: r.keyword || '', reply: r.reply || '' }));
  cfg.fallback = cfg.fallback || '';
  const persist = () => { store.set(key, cfg); applyAutoreply(activeId); };

  // Big status header — the one thing an owner checks first: is the bot answering?
  const toggle = chk(cfg.on);
  toggle.setAttribute('aria-label', 'Bot on or off');
  const stTitle = el('b', {}), stSub = el('span', {});
  const status = el('div', { className: 'ar-status' }, el('div', { className: 'ar-dot', 'aria-hidden': 'true' }), el('div', { className: 'ar-st-txt' }, stTitle, stSub), toggle);
  const paintStatus = () => {
    status.classList.toggle('on', cfg.on);
    stTitle.textContent = cfg.on ? 'Bot is ON' : 'Bot is OFF';
    stSub.textContent = (cfg.on ? 'Replying automatically on ' : 'Not replying on ') + (accLabel(activeId) || 'this account') + ' · ' + cfg.rules.length + ' rule' + (cfg.rules.length === 1 ? '' : 's');
  };
  toggle.onchange = () => { cfg.on = toggle.checked; paintStatus(); persist(); try { refreshRailBadges(); } catch (_) {} toast(cfg.on ? 'Bot started' : 'Bot stopped'); };

  // Add-rule builder
  const kw = el('input', { placeholder: 'User sends… (keyword / phrase)' });
  const cond = el('select'); Object.entries(COND).forEach(([v, n]) => cond.append(el('option', { value: v }, n)));
  const rep = el('textarea', { placeholder: 'Then reply with…' });
  const addBtn = el('button', { className: 'btn', onclick: () => {
    if (!kw.value.trim() || !rep.value.trim()) return toast('Fill keyword and reply', 'err');
    cfg.rules.push({ type: cond.value, keyword: kw.value.trim(), reply: rep.value.trim() });
    kw.value = rep.value = ''; drawRules(); persist(); toast('Rule added');
  } }, '＋ Add rule');

  // Starter templates — fill the builder, the owner edits and adds.
  const TEMPLATES = [
    ['Price', 'price', 'Thanks for asking! Our price list: …\nReply with the product name for the exact rate.'],
    ['Timing', 'timing', 'We are open Mon–Sat, 10 am – 8 pm. Sunday closed.'],
    ['Location', 'address', 'Find us here: <your address / Google Maps link>'],
  ];
  const useTpl = ([, k, r]) => { cond.value = 'contains'; kw.value = k; rep.value = r; rep.focus(); toast('Template filled — edit and press Add rule'); };

  const rulesBox = el('div', { className: 'rules ar-rules' });
  const drawRules = () => {
    rulesBox.innerHTML = '';
    paintStatus();
    if (!cfg.rules.length) {
      rulesBox.append(emptyState('No rules yet', 'Start from a template — edit the reply, then press Add rule.',
        TEMPLATES.map((t) => el('button', { type: 'button', className: 'btn small', onclick: () => useTpl(t) }, '＋ ' + t[0]))));
      return;
    }
    cfg.rules.forEach((r, i) => rulesBox.append(el('div', { className: 'ar-card' },
      el('div', { className: 'ar-when' }, el('span', { className: 'ar-cond' }, COND[r.type] || r.type), el('b', {}, '“' + r.keyword + '”')),
      el('div', { className: 'ar-reply' }, r.reply),
      el('button', { type: 'button', className: 'btn small ghost ar-del', 'aria-label': 'Delete rule ' + r.keyword, title: 'Delete rule', onclick: () => { cfg.rules.splice(i, 1); drawRules(); persist(); } }, '✕'))));
  };

  const fallback = el('textarea', { value: cfg.fallback, placeholder: 'Fallback reply when nothing matches (optional)' });
  fallback.oninput = () => { cfg.fallback = fallback.value; };

  b.append(
    status,
    el('div', { className: 'fp-sec' }, 'Rules', el('span', {}, 'If an incoming message matches, the bot replies')),
    rulesBox,
    el('div', { className: 'fp-sec' }, 'Add a rule', el('span', {}, el('span', { className: 'tpl-row' }, 'Templates: ', ...TEMPLATES.map((t) => el('button', { type: 'button', className: 'linkish', onclick: () => useTpl(t) }, t[0]))))),
    el('div', { className: 'row' }, lbl('User sends', kw), lbl('Condition', cond)),
    lbl('Reply with', rep), addBtn,
    lbl('Fallback reply (optional)', fallback),
    el('div', { className: 'fp-foot' }, el('span', { className: 'muted small' }, 'Runs while the app is open and this account is linked.'), el('span', { className: 'grow' }),
      el('button', { className: 'btn primary', onclick: () => { persist(); toast('Autoreply saved & applied'); } }, 'Save & apply')));
  drawRules();
};

// Shared empty state: a title, one line of help, and the actions that fix it.
function emptyState(title, text, actions) {
  return el('div', { className: 'empty-state es' },
    el('div', { className: 'es-ico', 'aria-hidden': 'true' }, '✦'),
    el('b', {}, title), el('p', {}, text),
    actions && actions.length ? el('div', { className: 'es-acts' }, ...actions) : null);
}

// Filter the LIVE WhatsApp chat list through the engine. This used to click WhatsApp's own
// filter chips, which broke whenever WhatsApp renamed or moved them, and Chats, Contacts and
// Non-contacts never had a chip to click.
const CHAT_FILTERS = {
  all: ['All', 'all'], unread: ['Unread', 'unread'], groups: ['Groups', 'group'],
  chats: ['Chats', 'personal'], contacts: ['Contacts', 'contact'], noncontacts: ['Non-contacts', 'non_contact'],
};
// Runs inside the WhatsApp page. Asks WhatsApp for the filter first; if WhatsApp does not
// confirm it, works out the matching chats and shows exactly those.
async function applyChatFilterInPage(kind, labelId) {
  const W = window.WPP;
  if (!W || !W.chat || typeof W.chat.setChatList !== 'function') return { state: 'notready' };
  if (!(await W.conn.isAuthenticated())) return { state: 'notlinked' };
  const run = window.__ottFilterRun = (window.__ottFilterRun || 0) + 1;
  if (kind === 'all') { await W.chat.setChatList('all'); return { state: 'ok' }; }
  if (!window.__ottFilterInit) {
    window.__ottFilterInit = true;
    W.on('chat.active_filter', (f) => { window.__ottFilter = f || {}; });
  }
  const confirmed = () => {
    const f = window.__ottFilter || {};
    return f.kind === kind && (kind !== 'labels' || String(f.label) === String(labelId));
  };
  try {
    await W.chat.setChatList(kind, kind === 'labels' ? [labelId] : undefined);
    for (let i = 0; i < 10 && !confirmed(); i++) await new Promise((r) => setTimeout(r, 100));
  } catch (e) { /* this WhatsApp build has no such filter: use the list below */ }
  if (run !== window.__ottFilterRun) return { state: 'replaced' };
  if (confirmed()) return { state: 'ok' };

  const isGroup = (c) => !!(c.isGroup || c.id.server === 'g.us');
  const isPerson = (c) => c.id.server === 'c.us' || c.id.server === 'lid';
  const isSaved = (c) => !!(c.contact && (c.contact.isMyContact || c.contact.isAddressBookContact));
  const match = {
    unread: (c) => c.unreadCount > 0 || c.unreadCount === -1 || c.markedUnread === true,
    group: isGroup,
    personal: isPerson,
    contact: (c) => isPerson(c) && isSaved(c),
    non_contact: (c) => isPerson(c) && !isSaved(c),
    labels: () => true,
  }[kind];
  const chats = await W.chat.list(kind === 'labels' ? { withLabels: [labelId] } : {});
  const ids = chats.filter((c) => c && c.id && match(c)).map((c) => c.id._serialized || String(c.id));
  if (run !== window.__ottFilterRun) return { state: 'replaced' };
  if (!ids.length) { await W.chat.setChatList('all'); return { state: 'empty' }; }
  await W.chat.setChatList('custom', ids);
  return { state: 'ok', count: ids.length };
}
async function chatFilter(name, label) {
  const wv = activeWv(); if (!wv) return toast('Add an account first', 'err');
  const [title, kind] = label ? [label.name, 'labels'] : CHAT_FILTERS[name];
  const labelId = label ? String(label.id) : null;
  const r = await wv.executeJavaScript(`(${applyChatFilterInPage})(${JSON.stringify(kind)},${JSON.stringify(labelId)})`)
    .catch(() => ({ state: 'failed' }));
  if (r.state === 'replaced') return;
  if (r.state === 'ok') return toast(kind === 'all' ? 'Showing all chats' : 'Chat list filtered: ' + title, 'ok');
  if (r.state === 'empty') return toast(`No chats match “${title}”. Showing all chats.`);
  if (r.state === 'notlinked') return toast('Link this WhatsApp account first', 'err');
  if (r.state === 'notready') return toast('WhatsApp is still loading. Try again in a few seconds.', 'err');
  toast(`Could not apply the “${title}” filter. Try again.`, 'err');
}

// Inject clickable quick-reply chips just above the open chat's compose box (like WA CRM).
// Match WhatsApp's own dark theme to the app's dark chrome — but ONLY if the user
// has never set a theme preference themselves. Never overrides an explicit choice.
function applyWaTheme(accId) {
  const wv = document.querySelector(`webview[data-acc="${accId}"]`); if (!wv || !wv.dataset.injected) return;
  wv.executeJavaScript(`(function(){try{if(localStorage.getItem('theme')==null){localStorage.setItem('theme','"dark"');}}catch(e){}})();void 0;`).catch(() => {});
}

/** Colours for WA webview injects — guest page cannot read host :root vars. */
function injectThemeColors() {
  const cs = getComputedStyle(document.documentElement);
  const g = (k, fb) => (cs.getPropertyValue(k) || fb).trim();
  return {
    green: g('--green', '#12a054'),
    green2: g('--green-2', '#0e8a48'),
    soft: g('--green-soft', '#2ee178'),
    on: g('--on-accent', '#ffffff'),
    elev: g('--elev', '#ffffff'),
    panel2: g('--panel-2', '#f2f6f4'),
    text: g('--text', '#04240f'),
    line: g('--line', 'rgba(9,30,22,.14)'),
  };
}

function applyQuickReplies(accId) {
  const wv = document.querySelector(`webview[data-acc="${accId}"]`); if (!wv || !wv.dataset.injected) return;
  const replies = store.get('ott_quick', []).filter(q => q.pinned !== false); // only pinned show as chips
  const C = injectThemeColors();
  const js = `window.__ott_quick=${JSON.stringify(replies)};window.__ott_tc=${JSON.stringify(C)};(function(){
    ${MENU_GUARD}
    function insert(text){var box=document.querySelector('#main footer [contenteditable="true"]')||document.querySelector('footer [contenteditable="true"]')||document.querySelector('#main [contenteditable="true"]');if(!box)return;box.focus();try{var dt=new DataTransfer();dt.setData('text/plain',String(text));box.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));return;}catch(e){}try{var lines=String(text).replace(/\\r\\n?/g,'\\n').split('\\n');for(var i=0;i<lines.length;i++){if(i>0)document.execCommand('insertLineBreak');if(lines[i])document.execCommand('insertText',false,lines[i]);}}catch(e){}}
    function act(q){if(window.__ott_lic_locked)return;if(q&&q.data){try{var c=window.WPP&&WPP.chat.getActiveChat&&WPP.chat.getActiveChat();if(c){WPP.chat.sendFileMessage(c.id,q.data,{type:'auto',caption:q.text||'',filename:q.filename||'file',createChat:true});}}catch(e){}}else{insert((q&&q.text)||'');}}
    /* One stylesheet instead of a cssText string per chip — hover and focus states are
       impossible with inline styles, and this is what makes the bar match the extension. */
    function css(){
      var tc=window.__ott_tc||{};
      var g=tc.green||'#12a054', soft=tc.soft||'#2ee178', elev=tc.elev||'#fff', line=tc.line||'rgba(9,30,22,.14)';
      var s=document.getElementById('ott-qr-css');
      if(!s){s=document.createElement('style');s.id='ott-qr-css';document.head.appendChild(s);}
      /* z-index 100, deliberately modest. At 99999 this sat above WhatsApp's own attach and
         emoji menus, so a click meant for Document or Photos landed on us instead and
         WhatsApp closed the menu as a click-outside. Sitting in WhatsApp's own band lets its
         popups render on top and take their own clicks, with no guessing about their markup.
         pointer-events on the container means the gaps between chips never intercept. */
      s.textContent='#ott-qr-bar{position:fixed;z-index:100;pointer-events:none;display:flex;align-items:center;gap:6px;overflow-x:auto;scrollbar-width:none;padding:2px 0}'
        +'.ott-qr-chip{pointer-events:auto}'
        +'#ott-qr-bar::-webkit-scrollbar{display:none}'
        +'.ott-qr-chip{flex:none;cursor:pointer;height:30px;padding:0 13px;border-radius:15px;display:inline-flex;align-items:center;gap:6px;color:'+g+';font:600 12px Inter,system-ui,-apple-system,sans-serif;white-space:nowrap;max-width:200px;overflow:hidden;text-overflow:ellipsis;background:'+elev+';border:1px solid '+line+';box-shadow:0 1px 2px rgba(11,20,26,.14),0 4px 12px -6px rgba(11,20,26,.3);transition:background .16s cubic-bezier(.2,0,0,1),color .16s cubic-bezier(.2,0,0,1),transform .16s cubic-bezier(.2,0,0,1)}'
        +'.ott-qr-chip:hover{color:#fff;background:linear-gradient(180deg,'+soft+' 0%,'+g+' 100%);transform:translateY(-1px)}'
        +'.ott-qr-chip:active{transform:translateY(1px)}'
        +'.ott-qr-chip:focus-visible{outline:2px solid '+g+';outline-offset:2px}'
        +'.ott-qr-add{padding:0 11px}'
        +'@media (prefers-reduced-motion:reduce){.ott-qr-chip{transition:none}}';
    }
    function chip(label,tip,cls,fn){
      var b=document.createElement('button');b.type='button';b.className='ott-qr-chip'+(cls?' '+cls:'');
      b.textContent=label;if(tip)b.title=tip;
      b.onmousedown=function(e){e.preventDefault();};
      b.onclick=function(e){e.preventDefault();e.stopPropagation();fn();};
      return b;
    }
    function sig(qs,r){var t='';for(var i=0;i<qs.length;i++){t+=(qs[i].data?'1':'0')+(qs[i].title||'')+'\\u0001';}
      return t+'@'+Math.round(r.left)+','+Math.round(r.top)+','+Math.round(r.width);}
    function render(){
      var footer=document.querySelector('#main footer'); var bar=document.getElementById('ott-qr-bar'); var qs=window.__ott_quick||[];
      /* Render the bar even with nothing saved: an empty strip hides the feature, so the
         "add" chip is the only way a new user discovers quick replies exist. */
      /* Hide only. Releasing the reserved space here would resize WhatsApp's message pane
         the instant a menu opened, and that churn is what made the attach menu flicker
         shut. The space stays put so nothing reflows underneath an open menu. */
      var hide=function(){if(bar)bar.style.display='none';};
      if(!footer){hide();return;}
      var r=footer.getBoundingClientRect();
      if(r.width<320){hide();return;}
      /* Same collision as the widget: the attach and emoji menus open right here. */
      var bh=(bar&&bar.offsetHeight)||34;
      if(window.__ottMenuOpen({left:r.left+14,right:r.right-14,top:r.top-bh-6,bottom:r.top-6})){hide();return;}
      var s=sig(qs,r);
      /* Nothing moved and no chip changed -> zero DOM writes this tick. Still re-assert the
         reserved space: WhatsApp drops our padding whenever it re-renders the panel. */
      if(bar&&bar.getAttribute('data-sig')===s){
        if(bar.style.display==='none')bar.style.display='flex';
        window.__ottReserve('qr',bh+6);
        return;
      }
      css();
      if(!bar){bar=document.createElement('div');bar.id='ott-qr-bar';bar.setAttribute('role','toolbar');bar.setAttribute('aria-label','Quick replies');document.body.appendChild(bar);}
      bar.setAttribute('data-sig',s);
      /* All layout now comes from the stylesheet, so wipe any inline leftovers — an
         older build positioned this with bottom/max-width, which would fight top/width. */
      bar.removeAttribute('style');
      bar.style.left=(r.left+14)+'px';
      bar.style.width=Math.max(200,r.width-28)+'px';
      bar.innerHTML='';
      if(!qs.length){bar.appendChild(chip('+  Add a quick reply','Set up one-tap replies','ott-qr-add',manage));}
      else{
        qs.forEach(function(q){bar.appendChild(chip((q.data?'📎 ':'')+(q.title||(q.text||'').slice(0,20)),q.text||'','',function(){act(q);}));});
        bar.appendChild(chip('+','Manage quick replies','ott-qr-add',manage));
      }
      /* Sit flush above the composer, measured after layout so the height is real. */
      var hgt=bar.offsetHeight;
      bar.style.top=Math.round(r.top-hgt-6)+'px';
      window.__ottReserve('qr',hgt+6);
    }
    function manage(){(window.__ott_actq=window.__ott_actq||[]).push({op:'quick'});}
    render();if(!window.__ott_qr_init){window.__ott_qr_init=true;setInterval(render,3000);window.addEventListener('resize',render);window.__ottOnMenu(render);}
  })();`;
  wv.executeJavaScript(js).catch(() => {});
}

// ================= Chat Filters =================
// Chat Filters → Label: list WhatsApp labels (Business) and filter the live list by one.
RENDER.chatfilters = (b) => {
  const listBox = el('div', { className: 'rules' });
  b.append(el('div', { className: 'fp-note' }, 'Filter the chat list by a WhatsApp label (Business accounts only). Load labels, then click one to apply it to the live chat list.'),
    el('button', { className: 'btn small', onclick: load }, 'Load labels'), listBox);
  async function load() {
    if (!(await isConnected())) return toast('WhatsApp not linked', 'err');
    const ls = await waExec("(async()=>{try{return (await WPP.labels.getAllLabels()).map(l=>({id:(l.id||'')+'',name:l.name||''}))}catch(e){return[]}})()").catch(() => []);
    listBox.innerHTML = '';
    if (!ls.length) { listBox.append(el('div', { className: 'muted empty-state' }, 'No labels found (Business accounts only).')); return toast('No labels', 'err'); }
    ls.forEach(l => listBox.append(el('div', { className: 'qr-item' }, el('div', { className: 'txt' }, l.name),
      el('button', { className: 'btn small', onclick: () => chatFilter('label', l) }, 'Filter'))));
    toast(`${ls.length} labels`);
  }
  load();
};

// ================= Blur Settings =================
RENDER.blur = (b) => {
  const key = `ott_blur_${activeId}`; const c = store.get(key, { names: false, messages: false, photos: false, groupmembers: false });
  const names = chk(c.names), messages = chk(c.messages), photos = chk(c.photos), members = chk(c.groupmembers);
  const save = () => { store.set(key, { names: names.checked, messages: messages.checked, photos: photos.checked, groupmembers: members.checked }); applyBlur(activeId); };
  [names, messages, photos, members].forEach(x => x.onchange = save);
  b.append(el('div', { className: 'fp-note' }, 'Blurs sensitive info in the WhatsApp view on THIS account — ideal for screen-sharing or demos. Toggles apply live.'),
    chkRow(names, 'Blur contact / chat names'),
    chkRow(messages, 'Blur message text'),
    chkRow(photos, 'Blur profile photos'),
    chkRow(members, 'Blur group members'),
    el('div', { className: 'fp-note', style: { marginTop: '4px' } }, 'Note: WhatsApp Web changes its layout occasionally — if a blur stops matching, tell me and I will refresh the selectors.'));
};
function applyBlur(accId) {
  const wv = document.querySelector(`webview[data-acc="${accId}"]`); if (!wv || !wv.dataset.injected) return;
  const c = store.get(`ott_blur_${accId}`, {});
  const r = [];
  if (c.names) r.push('#pane-side span[title],#main header span[title]{filter:blur(5px)!important}');
  if (c.messages) r.push('#main span.selectable-text,#main .copyable-text{filter:blur(5px)!important}');
  if (c.photos) r.push('#pane-side img,#main header img,img[src^="blob:"]{filter:blur(9px)!important}');
  if (c.groupmembers) r.push('#main span[aria-label]{filter:blur(5px)!important}');
  const css = r.join('\n');
  const js = `(()=>{let s=document.getElementById('ott-blur');if(!s){s=document.createElement('style');s.id='ott-blur';(document.head||document.documentElement).appendChild(s);}s.textContent=${JSON.stringify(css)};})()`;
  wv.executeJavaScript(js).catch(() => {});
}

// Appends products to the rotation list and does not post them.
// A list that has never posted gets its clock started now, so the first offer
// waits for the interval instead of going out on the next scheduler tick.
function queueProductOffers(items) {
  const cfg = store.get('ott_offers', { on: false, accId: activeId, timezone: 'Asia/Kolkata', startHour: 9, endHour: 22, intervalMin: 60, targets: [], offers: [], nextIndex: 0, lastPostTs: 0, logs: [] });
  cfg.offers = cfg.offers || [];
  cfg.targets = cfg.targets || [];
  cfg.logs = cfg.logs || [];
  const wasEmpty = cfg.offers.length === 0;
  let added = 0;
  let dup = 0;
  let empty = 0;
  for (const it of items) {
    const text = String(it.text || '').trim();
    const data = it.data || undefined;
    const title = it.title || '';
    if (!text && !data) { empty++; continue; }
    const same = cfg.offers.some((o) => (o.title || '') === title && (o.text || '') === text && (o.data || '') === (data || ''));
    if (same) { dup++; continue; }
    cfg.offers.push({ title, text, data, filename: it.filename });
    added++;
  }
  if (!added) {
    toast(dup && !empty ? 'Already on the product rotation list' : (empty && !dup ? 'That product needs a caption or image before it can rotate' : 'Nothing new to add'), 'err');
    return 0;
  }
  // A brand-new list must wait a full interval. An old clock from a list that was
  // emptied would otherwise send the product on the next tick.
  if (!cfg.lastPostTs || wasEmpty) cfg.lastPostTs = Date.now();
  if (!store.set('ott_offers', cfg)) {
    toast('Storage full — the rotation list was not updated', 'err');
    return 0;
  }
  if (openFeatureId === 'autopost') refreshPanel('autopost');
  toast(`Added ${added} to the product rotation list. Nothing was posted.`
    + (dup ? ` ${dup} already there.` : '')
    + (empty ? ` ${empty} skipped — no caption or image.` : ''));
  return added;
}

// ================= Auto Offer Post =================
RENDER.autopost = (b) => {
  const cfg = store.get('ott_offers', { on: false, accId: activeId, timezone: 'Asia/Kolkata', startHour: 9, endHour: 22, intervalMin: 60, targets: [], offers: [], nextIndex: 0, lastPostTs: 0, logs: [] });
  cfg.offers = cfg.offers || []; cfg.targets = cfg.targets || []; cfg.logs = cfg.logs || [];
  const save = () => store.set('ott_offers', cfg);

  const chip = el('span', { className: 'chip ' + (cfg.on ? 'on' : 'off') }, cfg.on ? 'Running' : 'Off');
  const on = chk(cfg.on);
  on.onchange = () => { cfg.on = on.checked; chip.className = 'chip ' + (cfg.on ? 'on' : 'off'); chip.textContent = cfg.on ? 'Running' : 'Off'; save(); updateTimer(); };

  const accSel = el('select'); accounts.forEach(a => accSel.append(el('option', { value: a.id }, a.name))); accSel.value = cfg.accId || activeId; accSel.onchange = () => { cfg.accId = accSel.value; save(); };
  const tz = el('select'); ['Asia/Kolkata', 'Asia/Dubai', 'Asia/Karachi', 'Asia/Dhaka', 'Asia/Jakarta', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'Australia/Sydney', 'UTC'].forEach(z => tz.append(el('option', { value: z }, z))); tz.value = cfg.timezone || 'Asia/Kolkata'; tz.onchange = () => { cfg.timezone = tz.value; save(); updateTimer(); };
  const sh = el('input', { type: 'number', min: '0', max: '23', value: String(cfg.startHour ?? 9), style: { maxWidth: '80px' } });
  const eh = el('input', { type: 'number', min: '1', max: '24', value: String(cfg.endHour ?? 22), style: { maxWidth: '80px' } });
  const iv = el('input', { type: 'number', min: '1', value: String(cfg.intervalMin || 60), style: { maxWidth: '90px' } });
  [sh, eh, iv].forEach(x => x.onchange = () => { cfg.startHour = +sh.value || 0; cfg.endHour = +eh.value || 24; cfg.intervalMin = Math.max(1, +iv.value || 60); save(); updateTimer(); });

  // targets
  const gbox = el('div', {}); let tlist = null;
  const tsum = el('div', { className: 'muted', style: { fontSize: '12px' } }, cfg.targets.length ? cfg.targets.length + ' groups selected' : 'No target groups selected');
  async function loadTargets() {
    if (!(await isConnected())) return toast('WhatsApp not linked', 'err');
    const gs = await waExec("(async()=>{try{const g=await window.__ottListGroups();return g.map(x=>({jid:x.id&&x.id._serialized,name:(x.groupMetadata&&x.groupMetadata.subject)||x.name||x.formattedTitle||''}))}catch(e){return[]}})()").catch(() => []);
    if (!gs.length) return toast('No groups found', 'err');
    tlist = checkList(gs, new Set(cfg.targets)); gbox.innerHTML = ''; gbox.append(tlist.node); toast(`${gs.length} groups`);
  }
  const saveTargets = () => { if (!tlist) return toast('Load groups first', 'err'); cfg.targets = tlist.selected().map(x => x.jid); tsum.textContent = cfg.targets.length + ' groups selected'; save(); toast('Targets saved'); };

  // offers
  const offText = el('textarea', { placeholder: 'Offer text / caption' });
  const offAtt = attachControl('*');
  const offList = el('div', { className: 'rules' });
  const drawOffers = () => {
    offList.innerHTML = ''; if (!cfg.offers.length) offList.append(el('div', { className: 'muted empty-state' }, 'No offers on the rotation list yet.'));
    cfg.offers.forEach((o, i) => {
      const name = o.title || o.text || o.filename || 'offer';
      offList.append(el('div', { className: 'qr-item' },
        el('div', { className: 'txt' }, el('b', {}, (o.data ? '📎 ' : '') + name.slice(0, 40)), el('div', { className: 'muted', style: { fontSize: '12px' } }, (o.text || '').slice(0, 50))),
        el('button', { className: 'btn small ghost', onclick: () => { cfg.offers.splice(i, 1); drawOffers(); save(); updateTimer(); } }, '✕')));
    });
  };
  const holdForSchedule = (wasEmpty) => {
    if (!cfg.lastPostTs || wasEmpty) cfg.lastPostTs = Date.now();
  };
  const addOffer = () => {
    const f = offAtt.get();
    if (!offText.value.trim() && !f) return toast('Add offer text or a file', 'err');
    const item = { title: '', text: offText.value.trim(), data: f ? f.data : undefined, filename: f ? f.name : undefined };
    const dup = cfg.offers.some((o) => (o.title || '') === '' && (o.text || '') === item.text && (o.data || '') === (item.data || ''));
    if (dup) return toast('Already on the product rotation list', 'err');
    const wasEmpty = cfg.offers.length === 0;
    cfg.offers.push(item);
    holdForSchedule(wasEmpty);
    if (save()) { offText.value = ''; drawOffers(); updateTimer(); toast('Added to the product rotation list. It will post on the schedule, not now.'); }
  };
  const prodPick = el('select');
  const fillProdPick = () => {
    const cur = prodPick.value;
    prodPick.innerHTML = '';
    const qs = store.get('ott_quick', []);
    prodPick.append(el('option', { value: '' }, qs.length ? 'Choose a saved product…' : 'No saved products yet'));
    qs.forEach((p, i) => prodPick.append(el('option', { value: String(i) }, p.title || deriveTitle(p.text) || 'Untitled')));
    if ([...prodPick.options].some((o) => o.value === cur)) prodPick.value = cur;
  };
  const addPickedProduct = () => {
    if (prodPick.value === '') return toast('Choose a saved product', 'err');
    const qs = store.get('ott_quick', []);
    const it = qs[Number(prodPick.value)];
    if (!it) return toast('Choose a saved product', 'err');
    const text = String(it.text || '').trim();
    const data = it.data || undefined;
    if (!text && !data) return toast('That product needs a caption or image before it can rotate', 'err');
    const title = it.title || '';
    const dup = cfg.offers.some((o) => (o.title || '') === title && (o.text || '') === text && (o.data || '') === (data || ''));
    if (dup) return toast('Already on the product rotation list', 'err');
    const wasEmpty = cfg.offers.length === 0;
    cfg.offers.push({ title, text, data, filename: it.filename });
    holdForSchedule(wasEmpty);
    if (save()) { drawOffers(); updateTimer(); toast('Added to the product rotation list. Nothing was posted.'); }
  };

  // timer + logs
  const timerEl = el('div', { className: 'fp-note' }, '—');
  const logs = el('div', { className: 'log' });
  const drawLogs = () => { logs.innerHTML = ''; if (!cfg.logs.length) { line(logs, 'No posts yet.'); return; } const newest = cfg.logs[0]; if (newest.fail) logs.append(el('button', { className: 'btn small ghost', style: { display: 'block', marginBottom: '8px' }, onclick: () => copySendErrorReport(cfg.accId || activeId, 'Auto Offer Post', newest) }, 'Copy error report')); cfg.logs.slice(0, 30).forEach(l => { const mostly = l.fail && gbTopReason(l.errs); line(logs, `${new Date(l.ts).toLocaleString()} — ${l.text} (${l.ok} ok${l.fail ? ', ' + l.fail + ' fail' : ''}${mostly ? ' · mostly: ' + mostly : ''})${l.note ? ' · ' + l.note : ''}${l.manual ? ' [manual]' : ''}`, l.ok ? 'ok' : 'bad'); if (l.failed && l.failed.length) logs.append(el('details', { className: 'gb-log-fail' }, el('summary', {}, `Failure details (${l.failed.length})`), el('div', {}, gbFailureText(l.failed)))); }); };
  function updateTimer() {
    const c = store.get('ott_offers', cfg);
    if (!c.on) return void (timerEl.textContent = 'Auto-post is off.');
    if (!(c.offers || []).length || !(c.targets || []).length) return void (timerEl.textContent = 'Add offers and target groups.');
    const h = hourInTz(c.timezone);
    if (h < (c.startHour ?? 9) || h >= (c.endHour ?? 22)) return void (timerEl.textContent = `Outside window — resumes at ${c.startHour}:00 ${c.timezone}.`);
    const ms = ((c.lastPostTs || 0) + (c.intervalMin || 60) * 60000) - Date.now();
    timerEl.textContent = ms <= 0 ? 'Next post: due now…' : `Next post in ${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
  }
  const timerIv = setInterval(() => { if (!document.body.contains(timerEl)) return clearInterval(timerIv); updateTimer(); }, 1000);

  b.append(
    el('div', { className: 'fp-note' }, 'Automatically posts your offers to selected groups on a schedule. Runs while the app is open.'),
    el('label', { style: { flexDirection: 'row', alignItems: 'center', gap: '10px' } }, on, 'Enable auto-post', chip),
    el('div', { className: 'row' }, lbl('Post from account', accSel), lbl('Timezone', tz)),
    el('div', { className: 'row' }, lbl('Start hour (0-23)', sh), lbl('End hour (1-24)', eh), lbl('Every N minutes', iv)),
    timerEl,
    el('div', { className: 'fp-sec' }, 'Target groups'),
    el('div', { className: 'row' }, el('button', { className: 'btn small', onclick: loadTargets }, 'Load groups'), el('button', { className: 'btn small', onclick: saveTargets }, 'Save targets')), tsum, gbox,
    el('div', { style: { borderTop: '1px solid var(--line)', margin: '2px 0' } }),
    el('div', { className: 'fp-note' }, 'Product rotation list — added offers wait for the schedule. Post now is the only button that sends immediately.'),
    el('div', { className: 'row' }, lbl('Saved product', prodPick), el('button', { className: 'btn small', onclick: addPickedProduct }, 'Add product to list')),
    lbl('Offer text / caption', offText), offAtt.node, el('button', { className: 'btn', onclick: addOffer }, '＋ Add offer to list'), offList,
    el('div', { style: { borderTop: '1px solid var(--line)', margin: '2px 0' } }),
    el('div', { className: 'row' }, el('button', { className: 'btn primary', onclick: () => postOffer(true) }, 'Post now'), el('button', { className: 'btn ghost', onclick: () => { cfg.logs = []; save(); drawLogs(); } }, 'Clear logs')),
    lbl('Logs', logs));
  fillProdPick();
  drawOffers(); drawLogs(); updateTimer();
};

// ================= Group Broadcast =================
// A saved directory of the account's groups, labels that bundle them (one group may carry
// several labels), and offers — each with its own timing (one time, daily, weekly) aimed at
// one or more labels. Labels outlive the offers that use them, so the same groups are ready
// for the next one-time post without picking them all over again.
const GB_KEY = 'ott_gb';
const GB_COLORS = ['#22c55e', '#3b82f6', '#f59e0b', '#ef4444', '#a855f7', '#14b8a6', '#ec4899', '#84cc16'];
const GB_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
let gbTab = null;            // which tab the panel last showed; survives refreshes
let gbLabelFilter = 'all';   // 'all' | 'none' | label id
let gbProgress = null;       // { offerId, done, total } while a post is going out

function gbLoad() {
  const c = store.get(GB_KEY, null) || {};
  return {
    accId: c.accId || activeId, groups: c.groups || {}, fetchedAt: c.fetchedAt || 0,
    labels: c.labels || [], offers: c.offers || [], logs: c.logs || [],
    gapMin: c.gapMin ?? 4, gapMax: c.gapMax ?? 10,
  };
}
function gbSave(c) { return store.set(GB_KEY, c); }
const gbId = () => Math.random().toString(36).slice(2, 10);
// Groups the offer reaches: every label's groups, once each, skipping ones we have left.
function gbTargets(c, labelIds) {
  const s = new Set();
  for (const l of c.labels) if ((labelIds || []).includes(l.id)) l.jids.forEach((j) => { if (!(c.groups[j] && c.groups[j].gone)) s.add(j); });
  return [...s];
}
// Next time an offer should fire, in local time. 0 means it never will.
function gbNextRun(o, from = Date.now()) {
  if (o.mode === 'once') return o.at ? new Date(o.at).getTime() : 0;
  const times = (o.times || []).slice().sort();
  const days = o.mode === 'weekly' ? (o.days || []) : [0, 1, 2, 3, 4, 5, 6];
  if (!times.length || !days.length) return 0;
  const base = new Date(from);
  for (let d = 0; d < 8; d++) {
    const day = new Date(base.getFullYear(), base.getMonth(), base.getDate() + d);
    if (!days.includes(day.getDay())) continue;
    for (const t of times) {
      const [h, m] = t.split(':').map(Number);
      const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime();
      if (at > from) return at;
    }
  }
  return 0;
}
function gbFmt(ts) {
  if (!ts) return '—';
  const d = new Date(ts), now = new Date();
  const tm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const tom = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (d.toDateString() === now.toDateString()) return 'Today ' + tm;
  if (d.toDateString() === tom.toDateString()) return 'Tomorrow ' + tm;
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) + ', ' + tm;
}
function gbIn(ms) {
  if (ms <= 0) return 'due now';
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
  if (d) return `in ${d}d ${h % 24}h`;
  if (h) return `in ${h}h ${m % 60}m`;
  return `in ${m}m ${Math.floor((ms % 60000) / 1000)}s`;
}
function gbScheduleText(o) {
  if (o.mode === 'once') return 'One time · ' + (o.at ? gbFmt(new Date(o.at).getTime()) : 'no time set');
  const t = (o.times || []).slice().sort().join(', ') || 'no times';
  if (o.mode === 'daily') return 'Daily · ' + t;
  const ds = (o.days || []).slice().sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)).map((d) => GB_DAYS[d]).join(' '); // Mon first
  return 'Weekly · ' + (ds || 'no days') + ' · ' + t;
}
function gbInitials(name) {
  const w = String(name || '?').replace(/[^\p{L}\p{N} ]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  return ((w[0] || '?')[0] + (w[1] ? w[1][0] : '')).toUpperCase();
}
function gbHue(s) { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; }
function gbFailureText(failed) {
  return (failed || []).map((x) => typeof x === 'string' ? x : `${x.name || 'Group'}: ${x.err || 'failed'}`).join(' · ');
}
function gbTopReason(errs) {
  const a = Object.entries(errs || {}).sort((x, y) => y[1] - x[1]); if (!a.length) return '';
  const n = a[0][1]; return a.filter((x) => x[1] === n).slice(0, 2).map((x) => x[0]).join(', ');
}
function gbShouldStop(results) {
  const sent = (results || []).filter((x) => !x.skipped);
  if (sent.length >= 5 && sent.slice(0, 5).every((x) => !x.ok)) return true;
  let streak = 0; for (const x of sent) { streak = x.ok ? 0 : streak + 1; if (streak >= 8) return true; }
  return false;
}
function gbFailureStreak(results) {
  let n = 0; for (let i = (results || []).length - 1; i >= 0; i--) { const x = results[i]; if (x.skipped) continue; if (x.ok) break; n++; } return n;
}
function gbLogResult(l) {
  if (l.note && !l.ok && !l.fail) return l.note;
  const mostly = l.fail && gbTopReason(l.errs); const s = `${l.ok || 0} sent${l.fail ? ` · ${l.fail} failed` : ''}${mostly ? ` · mostly: ${mostly}` : ''}`;
  return l.note ? `${s} · ${l.note}` : s;
}

// What the engine knows about each group. Member count and admin status come from the
// group metadata WhatsApp has already loaded; on a group it has not opened yet they can be
// missing, and the row simply leaves them out rather than guessing.
const GB_FETCH = `(async()=>{try{/*__ott_gb_fetch*/
  var me=WPP.conn.getMyUserId(),meS=me&&me._serialized,meL='';
  try{var l=WPP.conn.getMyUserLid&&WPP.conn.getMyUserLid();meL=l&&l._serialized||''}catch(e){}
  var g=await window.__ottListGroups();
  return g.map(function(x){
    var md=x.groupMetadata||{},pc=md.participants,ps=[];
    try{ps=pc?(pc.getModelsArray?pc.getModelsArray():(pc._models||[])):[]}catch(e){}
    var admin=null;
    for(var i=0;i<ps.length;i++){var pid=ps[i].id&&ps[i].id._serialized;if(pid&&(pid===meS||pid===meL)){admin=!!(ps[i].isAdmin||ps[i].isSuperAdmin);break;}}
    return {id:x.id&&x.id._serialized,name:md.subject||x.name||x.formattedTitle||'',size:ps.length||md.size||0,
      admin:admin,announce:!!md.announce,community:!!(x.isParentGroup||md.isParentGroup)};
  }).filter(function(x){return x.id});
}catch(e){return[]}})()`;

// Short fingerprint of a post, so resume progress never stores a second copy of its media.
function lockSig(parts) {
  const t = JSON.stringify(parts); let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return t.length + ':' + h.toString(36);
}
let _gbBusy = false;
async function gbTick() {
  if (licLocked) return;
  if (_gbBusy) return;
  const c = gbLoad(); const now = Date.now();
  const due = c.offers.find((o) => o.on && o.nextRun && o.nextRun <= now);
  if (!due) return;
  const late = now - due.nextRun;
  // The app was closed through a slot. A recurring offer skips to its next slot instead
  // of firing a pile of catch-up posts; a one-time offer still goes out if it is same-day.
  if (due.mode !== 'once' && late > 30 * 60000) { due.nextRun = gbNextRun(due); gbSave(c); refreshPanel('gbroadcast'); return; }
  if (due.mode === 'once' && late > 12 * 3600000) {
    due.on = false; due.status = 'missed'; due.nextRun = 0;
    c.logs = [{ ts: now, title: due.title || 'Offer', ok: 0, fail: 0, note: 'missed — app was closed at the scheduled time' }, ...c.logs].slice(0, 80);
    gbSave(c); refreshPanel('gbroadcast'); return;
  }
  await gbPost(due.id, false);
}
async function gbPost(offerId, manual) {
  if (licLocked) return;
  if (_gbBusy) { if (manual) toast('Another group post is still going out', 'err'); return; }
  const c = gbLoad(); const o = c.offers.find((x) => x.id === offerId); if (!o) return;
  const jids = gbTargets(c, o.labelIds);
  if (!jids.length) {
    if (manual) return toast('Pick a label that has groups in it', 'err');
    o.nextRun = o.mode === 'once' ? 0 : gbNextRun(o); if (o.mode === 'once') { o.on = false; o.status = 'missed'; }
    c.logs = [{ ts: Date.now(), title: o.title || 'Offer', ok: 0, fail: 0, note: 'skipped — its labels have no groups' }, ...c.logs].slice(0, 80);
    gbSave(c); refreshPanel('gbroadcast'); return;
  }
  const accId = c.accId && document.querySelector(`webview[data-acc="${c.accId}"]`) ? c.accId : activeId;
  // Not linked: a scheduled post retries on the next tick until it is too late (see gbTick).
  const connected = await isConnectedOn(accId);
  if (licLocked) return;
  if (!connected) { if (manual) toast('WhatsApp not linked', 'err'); return; }
  _gbBusy = true; gbProgress = { offerId, done: 0, total: jids.length };
  let ok = 0, fail = 0; const failed = [], errs = {}, results = []; let stopNote = '';
  let lockRemaining = null, lockSignature = '', resumed = false;
  const sentJids = [];
  const addFailure = (jid, reason, skipped) => {
    fail++; errs[reason] = (errs[reason] || 0) + 1;
    if (failed.length < 10) failed.push(`${(c.groups[jid] && c.groups[jid].name) || jidNumber(jid)} — ${reason}`);
    results.push({ ok: false, skipped: !!skipped });
  };
  try {
    const signature = lockSig([o.text || '', o.data || '', o.filename || '', o.labelIds || [], jids]);
    lockSignature = signature;
    const resume = o.lockResume && o.lockResume.sig === signature && Date.now() - o.lockResume.ts <= 86400000 ? o.lockResume.jids : null;
    resumed = !!resume;
    const roundJids = resume ? jids.filter(jid => resume.includes(jid)) : jids;
    for (let ji = 0; ji < roundJids.length; ji++) {
      const jid = roundJids[ji];
      if (licLocked) break;
      const g = c.groups[jid];
      if (g && g.announce && g.admin === false) { addFailure(jid, 'only admins can post', true); gbProgress.done++; continue; }
      const r = o.data ? await sendMediaToJidOn(accId, jid, o.data, o.text, o.filename) : await sendToJidOn(accId, jid, o.text);
      if (licLocked && !(r && r.ok)) break;
      if (r && r.locked) break;
      if (r && r.ok) { sentJids.push(jid); ok++; results.push({ ok: true }); }
      else { addFailure(jid, (r && r.err) || 'failed', false); }
      gbProgress.done++;
      if (!(r && r.ok) && gbShouldStop(results)) {
        const stillConnected = await isConnectedOn(accId);
        if (licLocked) break;
        stopNote = stillConnected ? `stopped after ${gbFailureStreak(results)} failures in a row — ${gbTopReason(errs) || 'failed'}` : 'stopped — WhatsApp disconnected';
        break;
      }
      if (ji + 1 < roundJids.length) { await sleep((c.gapMin + Math.random() * Math.max(0, c.gapMax - c.gapMin)) * 1000); if (licLocked) break; }
    }
    if (licLocked) lockRemaining = roundJids.filter(jid => !sentJids.includes(jid));
  } finally {
    _gbBusy = false; gbProgress = null;
    // Re-read: the user may have edited other offers while this one was sending.
    const fresh = gbLoad(); const f = fresh.offers.find((x) => x.id === offerId);
    // Locked part-way: keep the offer due and remember who is left. A lock that lands after
    // the last group is a finished round, or everyone would get the post again.
    if (lockRemaining && lockRemaining.length) {
      if (f && (sentJids.length || resumed)) f.lockResume = { jids: lockRemaining, ts: Date.now(), sig: lockSignature };
      gbSave(fresh); refreshPanel('gbroadcast');
      return;
    }
    if (f) {
      delete f.lockResume;
      f.lastRun = Date.now(); f.lastOk = ok; f.lastFail = fail; f.runs = (f.runs || 0) + 1;
      if (f.mode === 'once' && !manual) { f.on = false; f.status = stopNote ? 'stopped' : 'sent'; f.nextRun = 0; }
      else if (f.mode !== 'once') f.nextRun = f.on ? gbNextRun(f) : 0;
    }
    fresh.logs = [{ ts: Date.now(), title: o.title || deriveTitle(o.text || '') || o.filename || 'Offer', kind: sendAttachmentKind(o.data, o.filename), ok, fail, manual: !!manual, failed: failed.slice(0, 10), errs, note: stopNote }, ...fresh.logs].slice(0, 80);
    gbSave(fresh);
    refreshPanel('gbroadcast');
    toast(stopNote || `${o.title || 'Offer'} posted to ${ok}/${jids.length} groups`, (stopNote || fail) ? 'err' : 'ok');
  }
}

RENDER.gbroadcast = (b) => {
  const c = gbLoad();
  const save = () => gbSave(c);
  const groupList = () => Object.entries(c.groups).map(([jid, g]) => ({ jid, ...g }));
  if (!gbTab) gbTab = c.labels.length ? 'offers' : 'groups';
  if (gbLabelFilter !== 'all' && gbLabelFilter !== 'none' && !c.labels.some((l) => l.id === gbLabelFilter)) gbLabelFilter = 'all';

  // ---- tab strip ----
  const tabs = el('div', { className: 'gb-tabs', role: 'tablist' });
  const body = el('div', { className: 'gb-body' });
  const TABS = [['groups', 'Groups & Labels', () => Object.keys(c.groups).length], ['offers', 'Offers', () => c.offers.length], ['activity', 'Activity & Settings', () => null]];
  const drawTabs = () => {
    tabs.innerHTML = '';
    TABS.forEach(([id, name, count]) => {
      const n = count();
      tabs.append(el('button', { className: 'gb-tab' + (gbTab === id ? ' active' : ''), role: 'tab', onclick: () => { gbTab = id; drawTabs(); drawBody(); } },
        name, n != null ? el('span', { className: 'gb-count' }, String(n)) : null));
    });
  };
  const drawBody = () => { body.innerHTML = ''; ({ groups: drawGroups, offers: drawOffers, activity: drawActivity })[gbTab](); };

  // ================= Groups & Labels =================
  const selected = new Set();
  function drawGroups() {
    const all = groupList();
    const search = el('input', { type: 'search', className: 'gb-search', placeholder: 'Search groups…' });
    const show = el('select', { className: 'gb-show' });
    [['all', 'All groups'], ['admin', 'I am admin'], ['canpost', 'I can post'], ['locked', 'Admins-only groups'], ['community', 'Communities']].forEach(([v, t]) => show.append(el('option', { value: v }, t)));
    const fetchedNote = el('span', { className: 'muted gb-fetched' }, all.length
      ? `${all.length} groups saved · fetched ${gbFmt(c.fetchedAt).toLowerCase()}`
      : 'No groups saved yet');
    const fetchBtn = el('button', { className: 'btn primary small', onclick: fetchGroups }, all.length ? '↻ Refresh groups' : 'Fetch groups');

    // label sidebar
    const side = el('div', { className: 'gb-side' });
    const unlabelled = all.filter((g) => !c.labels.some((l) => l.jids.includes(g.jid))).length;
    const sideItem = (id, name, count, color) => el('button', {
      className: 'gb-side-item' + (gbLabelFilter === id ? ' active' : ''),
      onclick: () => { gbLabelFilter = id; selected.clear(); drawBody(); },
    }, el('span', { className: 'gb-dot', style: { background: color || 'var(--muted-2)' } }), el('span', { className: 'gb-side-name' }, name), el('span', { className: 'gb-side-count' }, String(count)));
    side.append(
      el('div', { className: 'gb-side-head' }, 'Labels'),
      sideItem('all', 'All groups', all.length, 'var(--text)'),
      sideItem('none', 'Unlabelled', unlabelled, 'transparent'),
      el('div', { className: 'gb-side-sep' }));
    if (!c.labels.length) side.append(el('div', { className: 'muted gb-side-empty' }, 'Make a label, then add groups to it. Offers post to labels.'));
    c.labels.forEach((l) => side.append(sideItem(l.id, l.name, l.jids.filter((j) => c.groups[j] && !c.groups[j].gone).length, l.color)));
    side.append(el('button', { className: 'gb-side-add', onclick: () => newLabel() }, '＋ New label'));

    // list header (label being viewed)
    const curLabel = c.labels.find((l) => l.id === gbLabelFilter);
    const listHead = el('div', { className: 'gb-list-head' },
      el('div', { className: 'gb-list-title' },
        curLabel ? el('span', { className: 'gb-dot', style: { background: curLabel.color } }) : null,
        curLabel ? curLabel.name : gbLabelFilter === 'none' ? 'Unlabelled groups' : 'All groups'),
      curLabel ? el('div', { className: 'row', style: { gap: '6px' } },
        el('button', { className: 'btn ghost small', onclick: () => renameLabel(curLabel) }, 'Rename'),
        el('button', { className: 'btn ghost small', onclick: () => recolorLabel(curLabel) }, 'Colour'),
        el('button', { className: 'btn ghost small gb-danger', onclick: () => deleteLabel(curLabel) }, 'Delete')) : null);

    const list = el('div', { className: 'gb-list' });
    const selAll = chk(false);
    const listBar = el('label', { className: 'gb-selall' }, selAll, el('span', {}, 'Select all shown'));
    const actionBar = el('div', { className: 'gb-actionbar hidden' });

    let shown = [];
    const visible = () => {
      const q = search.value.trim().toLowerCase();
      return all.filter((g) => {
        if (gbLabelFilter === 'none' && c.labels.some((l) => l.jids.includes(g.jid))) return false;
        if (curLabel && !curLabel.jids.includes(g.jid)) return false;
        if (q && !(g.name || '').toLowerCase().includes(q) && !g.jid.includes(q)) return false;
        if (show.value === 'admin' && g.admin !== true) return false;
        if (show.value === 'canpost' && g.announce && g.admin !== true) return false;
        if (show.value === 'locked' && !g.announce) return false;
        if (show.value === 'community' && !g.community) return false;
        return true;
      }).sort((a, b) => (a.gone - b.gone) || (a.name || '').localeCompare(b.name || ''));
    };
    const drawActionBar = () => {
      actionBar.classList.toggle('hidden', !selected.size);
      actionBar.innerHTML = '';
      if (!selected.size) return;
      const addSel = el('select', { className: 'gb-addsel' });
      addSel.append(el('option', { value: '' }, 'Add to label…'));
      c.labels.forEach((l) => addSel.append(el('option', { value: l.id }, l.name)));
      addSel.append(el('option', { value: '__new' }, '＋ New label from selection'));
      addSel.onchange = async () => {
        const v = addSel.value; addSel.value = '';
        if (!v) return;
        const l = v === '__new' ? await newLabel(true) : c.labels.find((x) => x.id === v);
        if (!l) return;
        let n = 0; selected.forEach((j) => { if (!l.jids.includes(j)) { l.jids.push(j); n++; } });
        save(); toast(`${n} group${n === 1 ? '' : 's'} added to ${l.name}`); selected.clear(); drawTabs(); drawBody();
      };
      actionBar.append(el('span', { className: 'gb-selcount' }, `${selected.size} selected`), addSel);
      if (curLabel) actionBar.append(el('button', { className: 'btn ghost small', onclick: () => {
        curLabel.jids = curLabel.jids.filter((j) => !selected.has(j)); save();
        toast(`Removed ${selected.size} from ${curLabel.name}`); selected.clear(); drawBody();
      } }, 'Remove from ' + curLabel.name));
      actionBar.append(el('button', { className: 'btn ghost small', onclick: () => { selected.clear(); drawList(); } }, 'Clear'));
    };
    const drawList = () => {
      shown = visible(); list.innerHTML = '';
      selAll.checked = shown.length > 0 && shown.every((g) => selected.has(g.jid));
      listBar.style.display = shown.length ? '' : 'none';
      if (!all.length) {
        list.append(el('div', { className: 'gb-empty' },
          el('div', { className: 'gb-empty-icon' }, svg(IC.group)),
          el('b', {}, 'No groups fetched yet'),
          el('div', { className: 'muted' }, 'Fetch the groups this WhatsApp account is in. They are saved here, so you only fetch again when you join new ones.'),
          el('button', { className: 'btn primary small', onclick: fetchGroups }, 'Fetch groups')));
      } else if (!shown.length) {
        list.append(el('div', { className: 'gb-empty' }, el('b', {}, curLabel ? 'This label has no groups yet' : 'No groups match'),
          el('div', { className: 'muted' }, curLabel ? 'Open All groups, tick the ones you want and use “Add to label”.' : 'Try another search or filter.')));
      }
      shown.forEach((g) => {
        const cb = chk(selected.has(g.jid));
        cb.onchange = () => { cb.checked ? selected.add(g.jid) : selected.delete(g.jid); row.classList.toggle('sel', cb.checked); drawActionBar(); selAll.checked = shown.every((x) => selected.has(x.jid)); };
        const meta = [];
        if (g.size) meta.push(`${g.size} members`);
        if (g.community) meta.push('Community');
        const badges = el('span', { className: 'gb-badges' });
        if (g.admin === true) badges.append(el('span', { className: 'gb-badge admin' }, 'Admin'));
        if (g.announce) badges.append(el('span', { className: 'gb-badge ' + (g.admin === true ? '' : 'lock'), title: g.admin === true ? 'Only admins can post — you are an admin' : 'Only admins can post here, so posts from this account will fail' }, '🔒 Admins only'));
        if (g.gone) badges.append(el('span', { className: 'gb-badge lock', title: 'Not in the last fetch — you may have left this group' }, 'Not found'));
        const pills = el('span', { className: 'gb-pills' });
        c.labels.filter((l) => l.jids.includes(g.jid)).forEach((l) => pills.append(el('span', { className: 'gb-pill', style: { '--c': l.color } }, l.name)));
        const row = el('label', { className: 'gb-row' + (selected.has(g.jid) ? ' sel' : '') + (g.gone ? ' gone' : '') },
          cb,
          el('span', { className: 'gb-avatar', style: { background: `oklch(55% .12 ${gbHue(g.jid)})` } }, gbInitials(g.name)),
          el('span', { className: 'gb-main' },
            el('span', { className: 'gb-name' }, g.name || jidNumber(g.jid)),
            el('span', { className: 'gb-meta' }, meta.join(' · '), badges)),
          pills);
        list.append(row);
      });
      drawActionBar();
    };
    selAll.onchange = () => { shown.forEach((g) => (selAll.checked ? selected.add(g.jid) : selected.delete(g.jid))); drawList(); };
    search.oninput = drawList; show.onchange = drawList;

    body.append(
      el('div', { className: 'gb-toolbar' }, fetchBtn, fetchedNote, el('span', { style: { flex: '1' } }), show, search),
      el('div', { className: 'gb-split' }, side,
        el('div', { className: 'gb-main-col' }, listHead, all.length ? listBar : null, list, actionBar)));
    drawList();
  }

  async function fetchGroups() {
    if (!(await isConnected())) return toast('WhatsApp not linked', 'err');
    toast('Fetching groups…');
    const gs = await waExec(GB_FETCH).catch(() => []);
    if (!gs || !gs.length) return toast('No groups found on this account', 'err');
    const seen = new Set();
    gs.forEach((g) => {
      seen.add(g.id);
      const prev = c.groups[g.id] || {};
      c.groups[g.id] = { name: g.name || prev.name || '', size: g.size || prev.size || 0, admin: g.admin == null ? prev.admin ?? null : g.admin, announce: !!g.announce, community: !!g.community, gone: false };
    });
    // Keep groups that vanished instead of deleting them, so a label never shrinks silently.
    let gone = 0;
    for (const jid of Object.keys(c.groups)) if (!seen.has(jid)) { if (c.labels.some((l) => l.jids.includes(jid))) { c.groups[jid].gone = true; gone++; } else delete c.groups[jid]; }
    c.fetchedAt = Date.now(); c.accId = activeId; save();
    toast(`${gs.length} groups saved${gone ? ` · ${gone} labelled group${gone === 1 ? '' : 's'} not found` : ''}`);
    drawTabs(); drawBody();
  }
  async function newLabel(silent) {
    const name = await promptModal('New label', 'Name this set of groups, e.g. “Retail buyers” or “Delhi wholesale”', '');
    if (!name || !name.trim()) return null;
    const l = { id: gbId(), name: name.trim().slice(0, 40), color: GB_COLORS[c.labels.length % GB_COLORS.length], jids: [] };
    c.labels.push(l); save();
    if (!silent) { gbLabelFilter = l.id; drawTabs(); drawBody(); toast('Label created — now add groups from All groups'); }
    return l;
  }
  async function renameLabel(l) {
    const name = await promptModal('Rename label', '', l.name);
    if (!name || !name.trim()) return;
    l.name = name.trim().slice(0, 40); save(); drawBody();
  }
  function recolorLabel(l) { l.color = GB_COLORS[(GB_COLORS.indexOf(l.color) + 1) % GB_COLORS.length]; save(); drawBody(); }
  async function deleteLabel(l) {
    const users = c.offers.filter((o) => (o.labelIds || []).includes(l.id));
    if (!(await confirmModal(`Delete label “${l.name}”?`, users.length ? `${users.length} offer${users.length === 1 ? '' : 's'} post to it and will stop reaching these groups. The groups themselves are kept.` : 'The groups themselves are kept.', 'Delete'))) return;
    c.labels = c.labels.filter((x) => x.id !== l.id);
    users.forEach((o) => { o.labelIds = o.labelIds.filter((id) => id !== l.id); });
    gbLabelFilter = 'all'; save(); drawTabs(); drawBody();
  }

  // ================= Offers =================
  let editing = null; // offer being composed: a copy, saved back on Save
  function drawOffers() {
    const head = el('div', { className: 'gb-toolbar' },
      el('div', { className: 'muted', style: { fontSize: '12.5px' } }, 'Each offer has its own timing and labels. One-time offers switch off after posting — their labels stay ready for the next one.'),
      el('span', { style: { flex: '1' } }),
      editing ? null : el('button', { className: 'btn primary small', onclick: () => { editing = { id: null, title: '', text: '', labelIds: [], mode: 'once', at: '', times: ['10:00'], days: [1, 2, 3, 4, 5, 6], on: true }; drawBody(); } }, '＋ New offer'));
    body.append(head);
    if (editing) body.append(composer());
    const listEl = el('div', { className: 'gb-offers' });
    if (!c.offers.length && !editing) {
      listEl.append(el('div', { className: 'gb-empty' }, el('div', { className: 'gb-empty-icon' }, svg(IC.broadcast)), el('b', {}, 'No offers yet'),
        el('div', { className: 'muted' }, c.labels.length ? 'Create an offer, choose labels and set when it posts.' : 'Start in Groups & Labels: fetch your groups and sort them into labels.')));
    }
    // Live first, then scheduled-off, then finished.
    const rank = (o) => (o.on ? 0 : o.status === 'sent' || o.status === 'missed' ? 2 : 1);
    c.offers.slice().sort((a, b) => rank(a) - rank(b) || (a.nextRun || 9e15) - (b.nextRun || 9e15)).forEach((o) => listEl.append(offerCard(o)));
    body.append(listEl);
  }
  function offerCard(o) {
    const reach = gbTargets(c, o.labelIds).length;
    const isImg = o.data && /^data:image\//.test(o.data);
    const status = gbProgress && gbProgress.offerId === o.id ? ['sending', `Sending ${gbProgress.done}/${gbProgress.total}`]
      : o.on ? ['live', o.mode === 'once' ? 'Scheduled' : 'Running']
      : o.status === 'sent' ? ['done', 'Sent'] : o.status === 'missed' ? ['missed', 'Missed'] : ['off', 'Paused'];
    const nextEl = el('span', { className: 'gb-next' });
    const tickNext = () => {
      const cur = gbLoad().offers.find((x) => x.id === o.id) || o;
      nextEl.textContent = gbProgress && gbProgress.offerId === o.id ? `Sending ${gbProgress.done} of ${gbProgress.total}…`
        : cur.on && cur.nextRun ? `Next: ${gbFmt(cur.nextRun)} (${gbIn(cur.nextRun - Date.now())})`
        : cur.lastRun ? `Last posted ${gbFmt(cur.lastRun)} · ${cur.lastOk || 0}/${(cur.lastOk || 0) + (cur.lastFail || 0)} groups` : 'Not posted yet';
    };
    tickNext(); nextEl._tick = tickNext;
    const toggle = chk(!!o.on);
    toggle.title = o.on ? 'Pause this offer' : 'Turn this offer on';
    toggle.onchange = () => {
      if (toggle.checked) {
        const nr = gbNextRun(o);
        if (!nr || (o.mode === 'once' && nr <= Date.now())) { toggle.checked = false; toast(o.mode === 'once' ? 'Pick a future time first (Edit)' : 'Add a time first (Edit)', 'err'); return; }
        o.on = true; o.status = ''; o.nextRun = nr;
      } else { o.on = false; o.nextRun = 0; }
      save(); drawBody();
    };
    const labelPills = el('div', { className: 'gb-pills' });
    (o.labelIds || []).forEach((id) => { const l = c.labels.find((x) => x.id === id); if (l) labelPills.append(el('span', { className: 'gb-pill', style: { '--c': l.color } }, l.name)); });
    if (!labelPills.children.length) labelPills.append(el('span', { className: 'gb-pill warn' }, 'No label'));
    const actions = el('div', { className: 'gb-card-actions' },
      el('button', { className: 'btn small', onclick: async () => {
        if (await confirmModal('Post this offer now?', `It goes to ${reach} group${reach === 1 ? '' : 's'} right away. Its schedule is not changed.`, 'Post now')) gbPost(o.id, true);
      } }, 'Post now'),
      el('button', { className: 'btn ghost small', onclick: () => { editing = JSON.parse(JSON.stringify(o)); if (editing.mode === 'once' && (o.status === 'sent' || o.status === 'missed')) editing.at = ''; drawBody(); body.scrollTop = 0; } }, o.status === 'sent' || o.status === 'missed' ? 'Schedule again' : 'Edit'),
      el('button', { className: 'btn ghost small', onclick: () => { const d = JSON.parse(JSON.stringify(o)); d.id = null; d.title = (o.title || 'Offer') + ' (copy)'; d.at = ''; d.on = true; d.status = ''; editing = d; drawBody(); body.scrollTop = 0; } }, 'Duplicate'),
      el('button', { className: 'btn ghost small gb-danger', onclick: async () => {
        if (!(await confirmModal('Delete this offer?', 'Its labels and groups are kept.', 'Delete'))) return;
        c.offers = c.offers.filter((x) => x.id !== o.id); save(); drawTabs(); drawBody();
      } }, 'Delete'));
    return el('div', { className: 'gb-card ' + status[0] },
      el('div', { className: 'gb-thumb' + (isImg ? '' : ' txt') }, isImg ? el('img', { src: o.data, alt: '' }) : el('span', {}, o.data ? '📎' : 'Aa')),
      el('div', { className: 'gb-card-main' },
        el('div', { className: 'gb-card-top' },
          el('b', { className: 'gb-card-title' }, o.title || deriveTitle(o.text || '') || o.filename || 'Untitled offer'),
          el('span', { className: 'gb-status ' + status[0] }, status[1]),
          el('span', { style: { flex: '1' } }),
          el('label', { className: 'gb-switch', title: 'On / off' }, toggle, el('span', {}))),
        o.text ? el('div', { className: 'gb-card-text' }, o.text.slice(0, 140) + (o.text.length > 140 ? '…' : '')) : null,
        el('div', { className: 'gb-card-meta' }, el('span', { className: 'gb-sched' }, '🕒 ' + gbScheduleText(o)), el('span', {}, `→ ${reach} group${reach === 1 ? '' : 's'}`)),
        labelPills,
        el('div', { className: 'gb-card-foot' }, nextEl, actions)));
  }
  function composer() {
    const e = editing;
    const title = el('input', { placeholder: 'e.g. Diwali sale — 30% off', value: e.title || '' });
    const text = el('textarea', { placeholder: 'Offer message. {Hi|Hello} picks one at random per group, so posts do not look identical.', value: e.text || '', rows: 4 });
    const att = attachControl('image/*,video/*,.pdf');
    const keepFile = el('span', { className: 'muted', style: { fontSize: '12px' } }, e.data ? `Keeping current file: ${e.filename || 'attachment'}` : '');
    // saved product shortcut (Quick Replies products)
    const prod = el('select');
    const qs = store.get('ott_quick', []);
    prod.append(el('option', { value: '' }, qs.length ? 'Fill from a saved product…' : 'No saved products'));
    qs.forEach((p, i) => prod.append(el('option', { value: String(i) }, p.title || deriveTitle(p.text) || 'Untitled')));
    prod.onchange = () => { const p = qs[Number(prod.value)]; if (!p) return; title.value = p.title || title.value; text.value = p.text || ''; if (p.data) { e.data = p.data; e.filename = p.filename; keepFile.textContent = 'Using product image: ' + (p.filename || 'image'); } };

    // labels
    const labelBox = el('div', { className: 'gb-labelpick' });
    const reachEl = el('span', { className: 'muted', style: { fontSize: '12px' } });
    const drawLabelPick = () => {
      labelBox.innerHTML = '';
      if (!c.labels.length) labelBox.append(el('span', { className: 'muted', style: { fontSize: '12px' } }, 'No labels yet — create them in Groups & Labels.'));
      c.labels.forEach((l) => {
        const on = e.labelIds.includes(l.id);
        const n = l.jids.filter((j) => c.groups[j] && !c.groups[j].gone).length;
        labelBox.append(el('button', { className: 'gb-lp' + (on ? ' on' : ''), style: { '--c': l.color }, onclick: () => { on ? e.labelIds = e.labelIds.filter((x) => x !== l.id) : e.labelIds.push(l.id); drawLabelPick(); drawSummary(); } },
          el('span', { className: 'gb-dot', style: { background: l.color } }), `${l.name}`, el('span', { className: 'gb-lp-n' }, String(n))));
      });
      const r = gbTargets(c, e.labelIds).length;
      reachEl.textContent = e.labelIds.length ? `${r} unique group${r === 1 ? '' : 's'} — a group in two labels gets the offer once` : '';
    };

    // timing
    const seg = el('div', { className: 'gb-seg' });
    const timing = el('div', { className: 'gb-timing' });
    const summary = el('div', { className: 'gb-summary' });
    const drawSummary = () => {
      const nr = gbNextRun(e);
      const r = gbTargets(c, e.labelIds).length;
      summary.textContent = !e.labelIds.length ? 'Choose at least one label.'
        : !nr || (e.mode === 'once' && nr <= Date.now()) ? (e.mode === 'once' ? 'Pick a date and time in the future.' : 'Add at least one time' + (e.mode === 'weekly' ? ' and day.' : '.'))
        : `Posts to ${r} group${r === 1 ? '' : 's'} · first post ${gbFmt(nr)} (${gbIn(nr - Date.now())})`;
    };
    const drawSeg = () => {
      seg.innerHTML = '';
      [['once', 'One time'], ['daily', 'Daily'], ['weekly', 'Weekly']].forEach(([m, t]) => seg.append(el('button', { className: 'gb-seg-btn' + (e.mode === m ? ' on' : ''), onclick: () => { e.mode = m; drawSeg(); drawTiming(); drawSummary(); } }, t)));
    };
    const drawTiming = () => {
      timing.innerHTML = '';
      if (e.mode === 'once') {
        const dt = el('input', { type: 'datetime-local', value: e.at || '' });
        dt.oninput = () => { e.at = dt.value; drawSummary(); };
        const quick = el('div', { className: 'row', style: { gap: '6px', flexWrap: 'wrap' } });
        const pad = (n) => String(n).padStart(2, '0');
        const local = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
        [['In 1 hour', () => new Date(Date.now() + 3600000)], ['Tonight 7 PM', () => { const d = new Date(); d.setHours(19, 0, 0, 0); if (d <= new Date()) d.setDate(d.getDate() + 1); return d; }], ['Tomorrow 10 AM', () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d; }]]
          .forEach(([t, f]) => quick.append(el('button', { className: 'btn ghost small', onclick: () => { e.at = local(f()); dt.value = e.at; drawSummary(); } }, t)));
        timing.append(lbl('Post at', dt), quick);
        return;
      }
      if (e.mode === 'weekly') {
        const days = el('div', { className: 'gb-days' });
        GB_DAYS.forEach((d, i) => days.append(el('button', { className: 'gb-day' + (e.days.includes(i) ? ' on' : ''), onclick: () => { e.days.includes(i) ? e.days = e.days.filter((x) => x !== i) : e.days.push(i); drawTiming(); drawSummary(); } }, d)));
        timing.append(el('div', { className: 'gb-sub' }, 'On these days'), days);
      }
      const times = el('div', { className: 'gb-times' });
      e.times.slice().sort().forEach((t) => times.append(el('span', { className: 'gb-time' }, t, el('button', { title: 'Remove', onclick: () => { e.times = e.times.filter((x) => x !== t); drawTiming(); drawSummary(); } }, '✕'))));
      const add = el('input', { type: 'time', value: '18:00', className: 'gb-time-in' });
      times.append(add, el('button', { className: 'btn ghost small', onclick: () => { if (add.value && !e.times.includes(add.value)) e.times.push(add.value); drawTiming(); drawSummary(); } }, '＋ Add time'));
      timing.append(el('div', { className: 'gb-sub' }, 'At these times (posts once at each)'), times);
    };

    const saveOffer = () => {
      const f = att.get();
      e.title = title.value.trim(); e.text = text.value.trim();
      if (f) { e.data = f.data; e.filename = f.name; }
      if (!e.text && !e.data) return toast('Write the offer or attach a file', 'err');
      if (!e.labelIds.length) return toast('Choose at least one label', 'err');
      const nr = gbNextRun(e);
      if (!nr || (e.mode === 'once' && nr <= Date.now())) return toast(e.mode === 'once' ? 'Pick a future date and time' : 'Add at least one time', 'err');
      e.on = true; e.status = ''; e.nextRun = nr;
      if (e.id) { const i = c.offers.findIndex((x) => x.id === e.id); if (i >= 0) c.offers[i] = { ...c.offers[i], ...e }; else c.offers.push(e); }
      else { e.id = gbId(); e.created = Date.now(); c.offers.push(e); }
      if (save() === false) return;
      toast(`Saved — first post ${gbFmt(nr)}. Nothing was sent now.`);
      editing = null; drawTabs(); drawBody();
    };

    drawLabelPick(); drawSeg(); drawTiming(); drawSummary();
    return el('div', { className: 'gb-composer' },
      el('div', { className: 'gb-comp-head' }, el('b', {}, e.id ? 'Edit offer' : 'New offer'), el('span', { style: { flex: '1' } }), prod),
      el('div', { className: 'gb-comp-grid' },
        el('div', { className: 'gb-comp-col' },
          lbl('Title (only you see this)', title),
          lbl('Message', text),
          att.node, keepFile),
        el('div', { className: 'gb-comp-col' },
          el('div', { className: 'gb-sub' }, 'Send to labels'), labelBox, reachEl,
          el('div', { className: 'gb-sub', style: { marginTop: '6px' } }, 'When'), seg, timing)),
      el('div', { className: 'gb-comp-foot' }, summary, el('span', { style: { flex: '1' } }),
        el('button', { className: 'btn ghost small', onclick: () => { editing = null; drawBody(); } }, 'Cancel'),
        el('button', { className: 'btn primary small', onclick: saveOffer }, e.id ? 'Save changes' : 'Save offer')));
  }

  // ================= Activity & Settings =================
  function drawActivity() {
    const accSel = el('select'); accounts.forEach((a) => accSel.append(el('option', { value: a.id }, a.name))); accSel.value = c.accId || activeId;
    accSel.onchange = () => { c.accId = accSel.value; save(); };
    const gmin = el('input', { type: 'number', min: '1', value: String(c.gapMin), style: { maxWidth: '90px' } });
    const gmax = el('input', { type: 'number', min: '1', value: String(c.gapMax), style: { maxWidth: '90px' } });
    [gmin, gmax].forEach((x) => x.onchange = () => { c.gapMin = Math.max(1, +gmin.value || 4); c.gapMax = Math.max(c.gapMin, +gmax.value || 10); gmax.value = String(c.gapMax); save(); });
    const logs = el('div', { className: 'gb-logs' });
    if (!c.logs.length) logs.append(el('div', { className: 'muted', style: { padding: '14px' } }, 'Nothing posted yet.'));
    if (c.logs[0] && c.logs[0].fail) logs.append(el('button', { className: 'btn small ghost', style: { margin: '8px 0' }, onclick: () => copySendErrorReport(c.accId || activeId, 'Group Broadcast', c.logs[0]) }, 'Copy error report'));
    c.logs.forEach((l) => logs.append(el('div', { className: 'gb-log ' + (l.note ? 'skip' : l.fail ? 'partial' : 'ok') },
      el('span', { className: 'gb-log-ts' }, gbFmt(l.ts)),
      el('span', { className: 'gb-log-title' }, l.title + (l.manual ? ' · manual' : '')),
      el('span', { className: 'gb-log-res' }, gbLogResult(l)),
       l.failed && l.failed.length ? el('details', { className: 'gb-log-fail' },
         el('summary', {}, `Failure details (${l.failed.length})`), el('div', {}, gbFailureText(l.failed))) : null)));
    body.append(
      el('div', { className: 'row' }, lbl('Post from account', accSel), lbl('Gap between groups — min (s)', gmin), lbl('max (s)', gmax)),
      el('div', { className: 'fp-note' }, 'Posts go out while the app is open. A random gap between groups keeps WhatsApp from treating it as spam. If the app was closed at a daily or weekly time, that slot is skipped; a one-time offer still posts if you open the app within 12 hours.'),
      el('div', { className: 'row', style: { alignItems: 'center' } }, el('b', { style: { fontSize: '12.5px' } }, 'Recent posts'), el('span', { style: { flex: '1' } }),
        el('button', { className: 'btn ghost small', onclick: () => { c.logs = []; save(); drawBody(); } }, 'Clear')),
      logs);
  }

  // live countdowns and send progress without redrawing the panel
  const iv = setInterval(() => {
    if (!document.body.contains(body)) return clearInterval(iv);
    body.querySelectorAll('.gb-next').forEach((n) => n._tick && n._tick());
  }, 1000);

  b.append(el('div', { className: 'gb' }, tabs, body));
  drawTabs(); drawBody();
};

// ================= Lead Manager =================
// Inject a "+ Lead" button into each chat header + capture incoming replies (for stop-on-reply).
function applyLeadButton(accId) {
  const wv = document.querySelector(`webview[data-acc="${accId}"]`); if (!wv || !wv.dataset.injected) return;
  const C = injectThemeColors();
  const js = `(function(){
    window.__ott_tc=${JSON.stringify(C)};
    ${PH_RESOLVER}
    /* The queues exist from the first run; only the listener is retried. */
    window.__ott_leadq=window.__ott_leadq||[];window.__ott_inq=window.__ott_inq||[];
    window.__ott_cmdq=window.__ott_cmdq||[];window.__ott_actq=window.__ott_actq||[];

    /* This is the ONLY thing that puts an incoming message in front of the AI, and it used
       to set __ott_lead_init BEFORE calling WPP.on - then swallow the failure. This code
       runs the moment the engine is injected, seconds before WhatsApp Web has finished
       booting wa-js, so WPP was routinely still undefined. The call threw, the empty catch
       hid it, and the flag was already claimed - so it never ran again for the life of the
       page. Queues stayed empty, the poll drained nothing, and the panel showed a healthy
       assistant that had simply never been told a message arrived. A race, so it worked
       sometimes, which is worse than never working.

       The flag is now claimed only once the listener is genuinely attached, and it keeps
       trying until it is. */
    function onMsg(m){window.__ott_evt=(window.__ott_evt||0)+1;window.__ott_evt_at=Date.now();(async function(){try{if(!m)return;var body=(m.body||'');
      if(m.fromMe){if(/^\\/invoice/i.test(body.trim()))window.__ott_cmdq.push({chatId:(m.to&&(m.to._serialized||m.to))||'',body:body});
        /* An owner reply is the strongest possible signal that they are present. */
        window.__ott_ownerq=window.__ott_ownerq||[];window.__ott_ownerq.push({to:(m.to&&(m.to._serialized||m.to))||'',ts:Date.now()});return;}
      var u=m.from&&m.from.user;
      /* Carry the body and message id too: the AI assistant needs what was said and a
         stable id to stay idempotent. Lead follow-up only ever reads .number. */
      var isG=!!(m.from&&(m.from.server==='g.us'||/@g\\.us$/.test(String(m.from._serialized||''))));
      var num=await _ph(m.from)||u||'';
      if(u)window.__ott_inq.push({number:num,raw:u,body:body,
        msgId:(m.id&&(m.id._serialized||m.id))||'',isGroup:isG,
        name:(m.sender&&(m.sender.pushname||m.sender.name))||m.notifyName||'',ts:Date.now()});}catch(e){}})();}

    function hook(){
      if(window.__ott_lead_init)return true;
      try{
        if(typeof WPP==='undefined'||typeof WPP.on!=='function')return false;
        /* WPP.on exists the moment the wa-js script loads - long before wa-js has hooked
           itself into WhatsApp's own modules. Attaching then registers a listener on an
           emitter nothing is feeding yet, so it is silently never called. That reads as
           "attached" everywhere while not one message arrives, which is precisely what the
           diagnostic reported: every check green, zero messages handled.

           WPP.isReady is the signal that wa-js is actually wired in - the same one the
           status poll has always used to decide an account is connected. */
        if(!WPP.isReady)return false;
        WPP.on('chat.new_message',onMsg);
        window.__ott_lead_init=true;   /* only now that it is really attached */
        window.__ott_hook_at=Date.now();
        return true;
      }catch(e){return false;}
    }
    if(!hook()){var _t=setInterval(function(){if(hook())clearInterval(_t);},1000);}

    /* Find new messages by reading, not by waiting to be told.
       ------------------------------------------------------------------
       WPP.on('chat.new_message') is registered against a fully-ready engine and never
       fires in this build: a real customer message arrived five minutes after the listener
       attached and the event count stayed at zero. Several releases went into making that
       event attach at the right moment, which was worth doing, but no amount of attaching
       helps an event that is not emitted.

       WPP.chat.list() and WPP.chat.getMessages() are what the Lead Manager and contact
       import already use every day in this app, so they are known to work here. This polls
       them for unread chats and pushes anything new onto the same queue the event handler
       fed, so everything downstream is unchanged.

       Only messages that arrive after the scanner starts are picked up - answering a
       backlog the moment the app opens would be worse than not answering it. */
    window.__ott_seen_ids=window.__ott_seen_ids||{};
    if(!window.__ott_scan_from)window.__ott_scan_from=Date.now();

    async function scan(){
      if(window.__ott_scan_busy)return;   /* getMessages can outlast the 3s interval */
      /* This runs on WhatsApp's own main thread. When a pass measures slow - huge account,
         busy moment - skip every other tick instead of stacking onto a thread the user is
         typing on. Replies arrive 3s later in the worst case; jank is forever. */
      window.__ott_scan_tick=(window.__ott_scan_tick||0)+1;
      /* Every other tick, always: a 6-second pickup is invisible next to the typing lag a
         3-second full pass was causing. A pass that measures slow drops to every fourth. */
      if(window.__ott_scan_tick%2===0)return;
      if((window.__ott_scan_ms||0)>200&&(window.__ott_scan_tick%4!==1))return;
      window.__ott_scan_busy=true;
      var t0=Date.now();
      try{ await _scan(); }finally{ window.__ott_scan_ms=Date.now()-t0; window.__ott_scan_busy=false; }
    }
    async function _scan(){
      /* Instrumented at every step. Three times today a check reported a stage healthy when
         it had only confirmed something was scheduled or registered, never that it ran or
         produced anything. A silent catch here would do it again, so record what actually
         happened: how many times this ran, how many chats came back, how many looked worth
         reading, and the last error. */
      window.__ott_scan_runs=(window.__ott_scan_runs||0)+1;
      try{
        if(typeof WPP==='undefined'||!WPP.isReady||!WPP.chat||!WPP.chat.list){
          window.__ott_scan_err='WPP.chat.list is not available';return;}
        var chats=await WPP.chat.list();
        window.__ott_scan_chats=(chats&&chats.length)||0;
        var hot=[];
        for(var i=0;i<chats.length&&hot.length<25;i++){
          var ch=chats[i];
          /* Do not depend on unreadCount alone - if that property is named differently in
             this build, every chat looks read and nothing is ever examined. Recent activity
             is the more reliable signal, so either one qualifies. */
          var lastT=(ch.t||ch.lastReceivedKey&&0||0)*1000;
          if((ch.unreadCount||0)>0||(lastT&&lastT>=window.__ott_scan_from))hot.push(ch);
        }
        window.__ott_scan_hot=hot.length;
        for(var k=0;k<hot.length;k++){
          var c=hot[k];
          var cid=(c.id&&(c.id._serialized||c.id))||'';
          if(!cid)continue;
          var isG=/@g\\.us$/.test(String(cid));
          /* Read the chat model's own message collection - the same store the WhatsApp UI
             renders from. WPP.chat.getMessages is broken for @lid chats in this engine
             build (it dies parsing the id), and this account's chats ARE @lid - both facts
             verified live over CDP against the running app. The collection needs no id
             parsing at all, so it works for either address form. getMessages stays only as
             a fallback for a chat whose collection happens to be empty, called with the
             chat id FIRST and options second, which is the engine's actual signature. */
          var msgs=[];
          try{msgs=(c.msgs&&c.msgs.getModelsArray&&c.msgs.getModelsArray())||[];}catch(e){msgs=[];}
          msgs=msgs.slice(-6);
          if(!msgs.length){
            try{msgs=await WPP.chat.getMessages(cid,{count:6})||[];}
            catch(e){window.__ott_scan_err='getMessages: '+String((e&&e.message)||e);continue;}
          }
          for(var j=0;j<msgs.length;j++){
            var m=msgs[j];
            /* getMessages returns raw models, and on a model fromMe lives on the KEY -
               m.id.fromMe - not at the top level. Checking only m.fromMe let the owner's
               own outbound messages through, and the assistant must never answer those. */
            if(!m||m.fromMe||(m.id&&m.id.fromMe))continue;
            var mid=(m.id&&(m.id._serialized||m.id))||'';
            if(!mid||window.__ott_seen_ids[mid])continue;
            var ts=(m.t||0)*1000;
            if(!ts){window.__ott_scan_skip='message has no timestamp';continue;}
            if(ts<window.__ott_scan_from){window.__ott_scan_skip='older than app start';continue;}
            window.__ott_seen_ids[mid]=1;
            var body=(m.body||m.caption||'');
            if(!body){window.__ott_scan_skip='message had no text (image, sticker or reaction)';continue;}
            if(/^\\s*(\\/9j\\/|data:)/.test(body)||/^[A-Za-z0-9+\\/=\\s]{160,}$/.test(body)){
              window.__ott_scan_skip='photo or media thumbnail, not typed text';continue;}
            /* The chat id is already known and is the most reliable source of the number.
               Depending on m.from being shaped a particular way would skip every message
               with no way to see why - the same trap as everything else today. */
            /* On a @lid chat the raw digits are WhatsApp's privacy identifier, NOT a phone
               number - falling back to them would send the reply to a wrong or nonexistent
               number, which is far worse than skipping. Resolver on the sender, resolver on
               the chat, then the contact record; only a genuine @c.us id may contribute its
               digits. Verified live over CDP: getPhoneNumber resolves this account's @lid
               chats to real numbers. */
            var num='';
            try{num=await _ph(m.from)||'';}catch(e){num='';}
            if(!num){try{num=await _ph(c.id)||'';}catch(e){}}
            if(!num&&c.contact&&c.contact.phoneNumber)num=String(c.contact.phoneNumber.user||c.contact.phoneNumber).replace(/@.*$/,'');
            if(!num&&m.from&&m.from.server==='c.us')num=m.from.user||'';
            if(!num&&/@c\\.us$/.test(String(cid)))num=String(cid).replace(/@.*$/,'');
            if(!num||!/^[0-9]{6,}$/.test(num)){window.__ott_scan_skip='could not resolve a real phone for '+String(cid);continue;}
            window.__ott_inq.push({number:num,raw:num,body:body,msgId:mid,isGroup:isG,
              name:(m.sender&&(m.sender.pushname||m.sender.name))||m.notifyName||'',ts:ts});
            window.__ott_evt=(window.__ott_evt||0)+1;window.__ott_evt_at=Date.now();
            window.__ott_scan_hits=(window.__ott_scan_hits||0)+1;
          }
        }
        /* Keep the dedupe table from growing without bound over a long session. */
        var ids=Object.keys(window.__ott_seen_ids);
        if(ids.length>4000){for(var z=0;z<2000;z++)delete window.__ott_seen_ids[ids[z]];}
        window.__ott_scan_err='';
      }catch(e){window.__ott_scan_err=String((e&&e.message)||e);}
    }
    if(!window.__ott_scan_init){window.__ott_scan_init=true;setInterval(scan,3000);}

    if(!window.__ott_place_init){window.__ott_place_init=true;setInterval(place,4000);}
    async function grab(){try{var c=WPP.chat.getActiveChat&&WPP.chat.getActiveChat();if(!c)return;var u=await _ph(c.id);if(!u&&c.contact&&c.contact.id)u=await _ph(c.contact.id);var nm=(c.contact&&c.contact.name)||c.name||c.formattedTitle||u;var b=document.getElementById('ott-lead-btn');if(!u){if(b){b.textContent='no number';setTimeout(function(){b.textContent='\uFF0B Lead';},1600);}return;}window.__ott_leadq.push({number:u,name:nm});if(b){b.textContent='\u2713 Lead saved';setTimeout(function(){b.textContent='\uFF0B Lead';},1500);}}catch(e){}}
    function place(){var header=document.querySelector('#main header');if(!header)return;var tc=window.__ott_tc||{};var bg=tc.green||'#12b866';var on=tc.on||'#fff';var b=document.getElementById('ott-lead-btn');if(b){b.style.background=bg;b.style.color=on;return;}b=document.createElement('button');b.id='ott-lead-btn';b.type='button';b.textContent='\\uFF0B Lead';b.style.cssText='margin:0 6px;background:'+bg+';color:'+on+';border:none;border-radius:16px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;align-self:center;';b.onclick=function(e){e.preventDefault();e.stopPropagation();grab();};var actions=header.lastElementChild||header;try{actions.insertBefore(b,actions.firstChild);}catch(e){header.appendChild(b);}}
    place();
  })();`;
  wv.executeJavaScript(js).catch(() => {});
}

// ---- In-chat action widget (injected into the WhatsApp webview) ----
// Same shape as the Chrome extension: one handle above the message box that fans out into
// labelled actions. The guest page cannot reach the CRM, so a click pushes onto
// window.__ott_actq and pollTick drains it — the queue pattern already used for leads.
let pendingChatAction = null;   // read by the Schedule / Reminder / Invoice panels

function applyChatWidget(accId) {
  const wv = document.querySelector(`webview[data-acc="${accId}"]`); if (!wv || !wv.dataset.injected) return;
  const C = injectThemeColors();
  const js = `(function(){
    window.__ott_tc=${JSON.stringify(C)};
    function paint(){
      var tc=window.__ott_tc||{};
      var g=tc.green||'#12a054', soft=tc.soft||'#2ee178', g2=tc.green2||'#109a4f', elev=tc.elev||'#fff',
          p2=tc.panel2||'#f2f6f4', on=tc.on||'#fff', text=tc.text||'#04240f', line=tc.line||'rgba(9,30,22,.12)';
      var s=document.getElementById('ott-w-css');
      if(!s){s=document.createElement('style');s.id='ott-w-css';document.documentElement.appendChild(s);}
      s.textContent='#ott-w{position:fixed;z-index:101;pointer-events:none;display:flex;flex-direction:column;align-items:flex-start;gap:7px}'
      +'#ott-w .h{pointer-events:auto}'
      +'#ott-w.open .a{pointer-events:auto}'
      +'#ott-w .acts{display:flex;flex-direction:column;gap:6px;opacity:0;visibility:hidden;pointer-events:none;transform:translateY(8px) scale(.97);transform-origin:bottom left;transition:opacity .18s cubic-bezier(.2,0,0,1),transform .18s cubic-bezier(.2,0,0,1),visibility 0s linear .18s}'
      +'#ott-w.open .acts{opacity:1;visibility:visible;pointer-events:auto;transform:none;transition:opacity .18s cubic-bezier(.2,0,0,1),transform .18s cubic-bezier(.2,0,0,1),visibility 0s}'
      +'#ott-w .a{display:flex;align-items:center;gap:9px;height:36px;padding:0 14px 0 11px;border-radius:18px;cursor:pointer;white-space:nowrap;'
      +'font:600 12.5px Inter,-apple-system,"Segoe UI",sans-serif;color:'+g+';background:linear-gradient(180deg,'+elev+' 0%,'+p2+' 100%);'
      +'border:1px solid '+line+';box-shadow:inset 0 1px 0 rgba(255,255,255,.35),0 1px 2px rgba(11,20,26,.18),0 6px 16px -6px rgba(11,20,26,.35);transition:all .16s cubic-bezier(.2,0,0,1)}'
      +'#ott-w .a:hover{color:'+on+';transform:translateX(3px);background:linear-gradient(180deg,'+soft+' 0%,'+g+' 100%)}'
      +'#ott-w .a:active{transform:translateY(1px)}'
      +'#ott-w .h{position:relative;width:42px;height:42px;border-radius:50%;cursor:pointer;display:grid;place-items:center;color:'+text+';'
      +'font:800 12px Inter,sans-serif;background:linear-gradient(180deg,'+soft+' 0%,'+g+' 46%,'+g2+' 100%);border:1px solid rgba(255,255,255,.3);'
      +'box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 2px 4px rgba(11,20,26,.28),0 10px 24px -8px rgba(11,20,26,.45);transition:transform .2s}'
      +'#ott-w .h:hover{transform:translateY(-2px)}'
      +'@media (prefers-reduced-motion:reduce){#ott-w .acts,#ott-w .a,#ott-w .h{transition:none}}';
    }
    paint();
    if(window.__ott_widget_init)return; window.__ott_widget_init=true;
    ${MENU_GUARD}
    ${PH_RESOLVER}
    window.__ott_actq=window.__ott_actq||[];
    var A=[['deal','Deal done','M20.6 13.4 12 22l-9-9V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01'],
           ['note','Chat note','M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M9 15h6M9 11h6'],
           ['lead','Save as lead','M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M22 11h-6'],
           ['later','Schedule to this chat','M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z'],
           ['remind','Remind me about this','M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0'],
           ['invoice','Send an invoice','M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5']];
    function ico(d){return '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'"/></svg>';}
    function css(){paint();}
    function build(){
      var ex=document.getElementById('ott-w'); if(ex)return ex;
      css();
      var w=document.createElement('div'); w.id='ott-w';
      var acts=document.createElement('div'); acts.className='acts';
      A.forEach(function(a){
        var b=document.createElement('button'); b.className='a'; b.type='button';
        b.innerHTML=ico(a[2])+'<span>'+a[1]+'</span>';
        b.onclick=function(e){e.preventDefault();e.stopPropagation();push(a[0]);w.classList.remove('open');};
        acts.appendChild(b);
      });
      var h=document.createElement('button'); h.className='h'; h.type='button'; h.title=BRAND.name+' actions'; h.textContent='WA';
      h.onclick=function(e){e.preventDefault();e.stopPropagation();w.classList.toggle('open');};
      w.appendChild(acts); w.appendChild(h);
      document.body.appendChild(w);
      document.addEventListener('click',function(e){if(!w.contains(e.target))w.classList.remove('open');},true);
      document.addEventListener('keydown',function(e){if(e.key==='Escape')w.classList.remove('open');});
      return w;
    }
    async function push(op){
      try{
        var c=WPP.chat.getActiveChat&&WPP.chat.getActiveChat();
        if(!c)return;
        // c.id.user is an internal LID on many chats now, not a phone number. Resolve it,
        // and refuse rather than hand the CRM an id that can never be messaged.
        var u=await _ph(c.id);
        if(!u&&c.contact&&c.contact.id)u=await _ph(c.contact.id);
        var nm=(c.contact&&c.contact.name)||c.name||c.formattedTitle||u;
        if(!u){alert('WhatsApp does not expose a phone number for this chat, so it cannot be saved.');return;}
        window.__ott_actq.push({op:op,number:u,name:nm});
      }catch(e){}
    }
    // Anchor to the composer so the widget sits inside the conversation at any width and
    // never lands on WhatsApp's own left rail.
    function place(){
      var w=build();
      var main=document.querySelector('#main');
      if(!main){w.style.display='none';return;}
      var r=main.getBoundingClientRect();
      if(r.width<320){w.style.display='none';return;}
      /* WhatsApp's own menus (attach, emoji, context) open over the composer — exactly
         where this sits. Ours is on a higher layer, so it would swallow their clicks.
         Stand down while any of them is open. */
      var f=main.querySelector('footer'); var fr=f?f.getBoundingClientRect():null;
      var bottom=(fr&&fr.height>20)?fr.top:r.bottom;
      /* The quick-reply strip occupies the same left edge just above the composer, and we
         sit on a higher layer — so without this the handle covered the first chips and ate
         their clicks. Stack above the strip whenever it is showing. */
      var qb=document.getElementById('ott-qr-bar');
      if(qb&&qb.style.display!=='none'){
        var qr=qb.getBoundingClientRect();
        if(qr.height>0)bottom=Math.min(bottom,qr.top-8);
      }
      var h=w.offsetHeight||250;
      var left=Math.round(r.left+14), top=Math.round(Math.max(r.top+8,bottom-h-14));
      /* Collapsed, the action column is still laid out (opacity 0, no pointer events), so
         w's own box is ~250px of mostly nothing. Test the handle instead, or a tall menu
         overlapping only the invisible part would hide the widget for no reason. */
      var hit=w.querySelector('.h'), hh=(hit&&hit.offsetHeight)||42, hw=(hit&&hit.offsetWidth)||42;
      var open=w.className.indexOf('open')>-1;
      var box=open?{left:left,top:top,right:left+(w.offsetWidth||220),bottom:top+h}
                  :{left:left,top:top+h-hh,right:left+hw,bottom:top+h};
      if(window.__ottMenuOpen(box)){w.style.display='none';return;}
      w.style.display='flex';
      w.style.left=left+'px';
      w.style.top=top+'px';
      /* Only the handle is ever visible when closed, so that is all we reserve. */
      window.__ottReserve('w',hh+10);
    }
    place(); setInterval(place,1200); window.addEventListener('resize',place);
    /* A 1.2s poll would leave the menu blocked for up to a second, which reads as
       "the button does nothing". React to the DOM change instead. */
    window.__ottOnMenu(place);
  })();`;
  wv.executeJavaScript(js).catch(() => {});
}

// One widget click, handled in the host where the CRM data lives. Rather than rebuild
// forms here, this prefills the feature panel that already knows how to do the job.
async function handleChatAction(a) {
  if (!a) return;

  // Opening a manager panel needs no chat context, so it runs before the number check.
  if (a.op === 'quick') { const f = FEATURES.find((x) => x.id === 'quick'); if (f) openFeature(f); return; }

  if (!a.number) return;
  const num = digits(String(a.number));
  if (!num) return;
  const name = a.name || num;

  if (a.op === 'lead') { saveLead({ number: num, name }); return; }

  if (a.op === 'note') { noteModal(num, name); return; }

  // Deliberately NOT taking the conversation over here. Saving a lead or sending an
  // invoice is routine CRM work, not "I am handling this chat" — treating it as takeover
  // silenced the assistant for an hour with nothing on screen explaining the silence.
  // Explicit takeover lives on the "I will handle it" button in the AI inbox.

  if (a.op === 'deal') { dealModal(num, name); return; }

  const target = { later: 'schedule', remind: 'reminder', invoice: 'invoice' }[a.op];
  if (!target) return;
  pendingChatAction = { op: a.op, number: num, name };
  const f = FEATURES.find((x) => x.id === target);
  if (f) openFeature(f);
}

// (queue draining is now folded into pollTick — one IPC round-trip instead of two)
function parseInvoiceCommand(body) {
  const lines = String(body).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  if (lines.length > 1 && /^\/invoice$/i.test(lines[0])) {
    const customer = { name: '', phone: '', email: '', address: '', gstin: '', state: '' }; const items = []; let discount = 0, notes = '', template = '';
    for (const l of lines.slice(1)) {
      const idx = l.indexOf(':'); if (idx < 0) continue;
      const k = l.slice(0, idx).trim().toLowerCase(), val = l.slice(idx + 1).trim();
      if (k === 'to') customer.name = val; else if (k === 'phone') customer.phone = val; else if (k === 'email') customer.email = val;
      else if (k === 'address') customer.address = val; else if (k === 'gstin') customer.gstin = val; else if (k === 'state') customer.state = val;
      else if (k === 'discount') discount = +val || 0; else if (k === 'notes') notes = val; else if (k === 'template') template = val;
      else if (k === 'item') { const p = val.split('|').map(x => x.trim()); items.push({ desc: p[0] || '', qty: +p[1] || 1, price: +p[2] || 0, hsn: p[3] || '', gst: +p[4] || 0 }); }
    }
    return { customer, items, discount, notes, template };
  }
  const rest = lines.join(' ').replace(/^\/invoice/i, '').trim();
  const parts = rest.split('|').map(x => x.trim()).filter(Boolean);
  if (parts.length < 2) return null;
  const customer = { name: parts[0] || '', phone: parts[1] || '', email: '', address: '', gstin: '', state: '' };
  const items = []; let discount = 0;
  for (const p of parts.slice(2)) { if (/^discount\s*=/.test(p)) { discount = +p.split('=')[1] || 0; continue; } const s = p.split(':'); items.push({ desc: s[0] || '', qty: +s[1] || 1, price: +s[2] || 0, hsn: '', gst: 0 }); }
  return { customer, items, discount, notes: '', template: '' };
}
async function processInvoiceCommand(cmd) {
  const parsed = parseInvoiceCommand(cmd.body); if (!parsed || !parsed.items.length) return;
  const cfg = store.get('ott_invoice_cfg', null); if (!cfg || !cfg.name) { toast('/invoice: set up Business in the Invoice tab first', 'err'); return; }
  const v = invoiceCompute(parsed.items.filter(i => i.desc), parsed.discount, cfg, parsed.customer);
  if (!v.rows.length) return;
  const number = (cfg.prefix || 'INV-') + String(cfg.counter || 1).padStart(4, '0');
  const inv = { ...v, number, date: new Date().toLocaleDateString('en-IN'), cfg, customer: parsed.customer, template: parsed.template || cfg.template || 'classic', notes: parsed.notes };
  const res = await ott.renderInvoicePdf(invoiceHtml(inv)); if (!res.ok) { toast('/invoice PDF failed', 'err'); return; }
  const jid = digits(parsed.customer.phone) ? digits(parsed.customer.phone) + '@c.us' : cmd.chatId;
  if (!jid) return;
  await sendMediaToJidOn(activeId, jid, res.data, 'Invoice ' + number, number + '.pdf');
  cfg.counter = (cfg.counter || 1) + 1; store.set('ott_invoice_cfg', cfg);
  logInvoice({ inv, number, customer: parsed.customer });
  toast('Invoice ' + number + ' generated via /invoice');
}
function saveLead(it) {
  const num = digits(it.number || ''); if (!num) return;
  const leads = store.get('ott_leads', []);
  if (leads.some(L => L.number && L.number === num)) { toast((it.name || num) + ' is already a lead'); return; }
  leads.unshift({ id: 'L' + Date.now() + Math.random().toString(36).slice(2, 6), number: num, name: it.name || num, type: 'new', status: 'contacted', notes: '', source: 'chat', createdTs: Date.now(), accId: activeId, seqId: null, seqStep: 0, seqActive: false, seqNextTs: 0, logs: [] });
  store.set('ott_leads', leads); toast('Lead saved: ' + (it.name || num));
  if (openFeatureId === 'leads') refreshPanel('leads');
}
// ---- STOP opt-out ----
// A customer who replies STOP (or a word from the list) is never messaged again by Schedule,
// Broadcast or Lead follow-ups. START puts them back. Numbers match on the last 10 digits so
// 98xxxxxxxx and 9198xxxxxxxx are the same person.
const OPTOUT_KEY = 'ott_optout';
const OPTOUT_DEF = { on: true, reply: true, block: false, words: 'stop, unsubscribe, opt out, optout, band, band karo, band kro, बंद, बंद करो',
  replyText: 'Done — you will not get these messages again. Reply START if you want them back.',
  startText: 'Welcome back — you will get our messages again.', list: [] };
const optoutCfg = () => Object.assign({}, OPTOUT_DEF, store.get(OPTOUT_KEY, {}));
const optoutTail = (n) => digits(String(n || '')).slice(-10);
const optoutNorm = (t) => String(t || '').toLowerCase().replace(/[\s.!?,;:'"*_~-]+/g, ' ').trim();
function optoutHas(n) { const t = optoutTail(n); if (t.length < 7) return false; return optoutCfg().list.some(x => optoutTail(x.number) === t); }
function optoutAdd(number, word, accId, name, options = {}) {
  const c = optoutCfg(); const t = optoutTail(number); if (t.length < 7 || c.list.some(x => optoutTail(x.number) === t)) return false;
  c.list.push({ number: digits(String(number)), name: name || '', word: word || 'manual', acc: accId || '', ts: Date.now() });
  store.set(OPTOUT_KEY, c); optoutSync(); if (!options.silent) cfLocalOptoutChanged(number); return true;
}
function optoutRemove(number) {
  const c = optoutCfg(); const t = optoutTail(number); const n = c.list.length;
  const gone = c.list.filter(x => optoutTail(x.number) === t);
  c.list = c.list.filter(x => optoutTail(x.number) !== t); store.set(OPTOUT_KEY, c); optoutSync();
  gone.forEach(x => { if (x.blocked) optoutBlock(x.blocked, x.number, false); });   // undo our own auto-block
  if (gone.length) cfLocalOptoutChanged(number, gone[0].word || '');
  return c.list.length < n;
}
// Every send path to a person checks this, so an opted-out number never gets anything this app
// sends — on any account. Groups are never matched. Only the STOP/START confirmation bypasses it.
const OPTOUT_RES = { ok: false, err: 'opted out (STOP)', optout: true };
function optoutJid(x) {
  const v = String(x || ''); if (/@(g\.us|broadcast|newsletter)$/.test(v)) return false;
  if (/@lid$/.test(v)) return false;
  return optoutHas(v.replace(/@.*$/, ''));
}
// Push the list into each account's page so the Autoreply BOT stays quiet for these numbers too.
function optoutSync() {
  const c = optoutCfg();
  const tails = c.list.map(x => optoutTail(x.number)).filter(t => t.length >= 7);
  const words = c.on ? String(c.words || '').split(',').map(optoutNorm).filter(Boolean) : [];
  const js = `window.__ott_optout=${JSON.stringify(tails)};window.__ott_optwords=${JSON.stringify(words)};`;
  document.querySelectorAll('webview[data-acc]').forEach(w => { if (w.dataset.injected) w.executeJavaScript(js).catch(() => {}); });
  try { if (window.ott && typeof ott.cloudapi === 'function') ott.cloudapi('optoutsSet', { list: c.list.map(x => x.number), words: String(c.words || '').split(',').map(optoutNorm).filter(Boolean), on: !!c.on }).catch(() => {}); } catch (_) {}
}
async function optoutBlock(accId, num, block) {
  const jid = JSON.stringify(digits(String(num)) + '@c.us');
  const fn = block ? 'blockContact' : 'unblockContact';
  try { return await waExecOn(accId, `(async()=>{try{await WPP.blocklist.${fn}(${jid});return true}catch(e){return String(e)}})()`); } catch (e) { return String(e); }
}
function optoutHandle(accId, items) {
  const c = optoutCfg(); if (!c.on) return;
  const words = new Set(String(c.words || '').split(',').map(optoutNorm).filter(Boolean));
  let ch = false;
  for (const m of items) {
    if (!m || m.isGroup || typeof m !== 'object') continue;
    const num = digits(String(m.number || '')); if (!/^\d{7,15}$/.test(num)) continue;
    const said = optoutNorm(m.body); if (!said) continue;
    if (words.has(said)) {
      if (optoutAdd(num, said, accId, m.name)) {
        ch = true; toast(`${m.name || '+' + num} replied "${said}" — added to the opt-out list`);
        (async () => {
          if (c.reply && c.replyText) { try { await sendTextOn(accId, num, c.replyText, true); } catch (_) {} }
          if (c.block) { await sleep(1500); const r = await optoutBlock(accId, num, true); if (r === true) { const cc = optoutCfg(); const x = cc.list.find(y => optoutTail(y.number) === optoutTail(num)); if (x) { x.blocked = accId; store.set(OPTOUT_KEY, cc); } } }
        })();
      }
    } else if (said === 'start' || said === 'subscribe') {
      const cur = optoutCfg().list.find(x => optoutTail(x.number) === optoutTail(num));
      // A catch-up scan can replay an old START; only a message newer than the STOP counts.
      if (cur && (!m.ts || m.ts > cur.ts) && optoutRemove(num)) {
        ch = true; toast(`${m.name || '+' + num} replied START — removed from the opt-out list`);
        if (c.reply && c.startText) sendTextOn(accId, num, c.startText, true).catch(() => {});
      }
    }
  }
  if (ch) optoutSync();
  if (ch && openFeatureId === 'optout') refreshPanel('optout');
}
function markRepliedLeads(nums) {
  // The queue used to carry bare user ids and now carries message objects; accept both so
  // an older injected script still stops follow-ups correctly.
  const set = new Set(nums.map(n => digits(String((n && n.number) || (n && n.raw) || n)))); const leads = store.get('ott_leads', []); const seqs = store.get('ott_lead_seqs', []); let ch = false;
  for (const L of leads) if (L.seqActive && set.has(L.number)) { const seq = seqs.find(s => s.id === L.seqId); if (!seq || seq.stopOnReply !== false) { L.seqActive = false; L.logs = [{ ts: Date.now(), text: 'Follow-up stopped (lead replied)', ok: true }, ...(L.logs || [])].slice(0, 30); ch = true; } }
  if (ch) { store.set('ott_leads', leads); if (openFeatureId === 'leads') refreshPanel('leads'); }
}
// ---- CommentFlow leads ----
// The rules live in commentflow.js; the key stays in the main process. Syncing only ever stores
// leads, it never sends a message or starts a follow-up.
const CF_STATE_KEY = 'ott_cf_state', CF_AUD_ID = 'cf_leads', CF_EVERY = 15 * 60000;
const cfState = () => Object.assign({ connectionId: '', lastSyncAt: 0, lastCount: 0, lastError: '', deleted: [], sentOptouts: [], userClearedOptouts: [] }, CommentFlow.freshSync, store.get(CF_STATE_KEY, {}));
const cfPatch = (p) => store.set(CF_STATE_KEY, { ...cfState(), ...p });
let cfTimer = 0, cfBackoff = 0, cfEngine = null, cfConnected = false, cfOptoutBusy = false;
const cfView = { card: null, list: null };
const cfPaint = (withList) => { try { cfView.card && cfView.card(); if (withList && cfView.list) cfView.list(); } catch (_) {} };
// create: only when the user presses Sync now or connects, so a deleted audience stays deleted.
function rebuildCfAudience(create) {
  const aud = audList(); let a = aud.find(x => x.id === CF_AUD_ID);
  if (!a) { if (!create) return; a = { id: CF_AUD_ID, name: 'CommentFlow leads', created: Date.now(), lastSentAt: 0, lastSent: 0 }; aud.push(a); }
  a.items = CommentFlow.audienceItems(store.get('ott_leads', []), optoutCfg().list);
  store.set(AUD_KEY, aud);
}
function cfLocalOptoutChanged(number, removedWord) {
  const t = optoutTail(number), s = cfState(), same = (x) => optoutTail(x) === t;
  if (removedWord === undefined) s.userClearedOptouts = s.userClearedOptouts.filter(x => !same(x));
  else {
    // Removed here on purpose (or the customer replied START): CommentFlow still lists the old
    // STOP, so remember not to import it again.
    const known = removedWord === 'CommentFlow' || s.sentOptouts.some(same) || store.get('ott_leads', []).some(L => L.cf && L.cf.optedOut && same(L.number));
    if (known && !s.userClearedOptouts.some(same)) s.userClearedOptouts.push(digits(String(number)));
    s.sentOptouts = s.sentOptouts.filter(x => !same(x));
  }
  store.set(CF_STATE_KEY, s); rebuildCfAudience();
  flushCfOptouts().catch(() => {});
}
async function flushCfOptouts() {
  if (!cfConnected || cfOptoutBusy) return; cfOptoutBusy = true;
  try {
    while (cfConnected) {
      const batch = CommentFlow.optoutsToSend(store.get('ott_leads', []), optoutCfg().list, cfState()).slice(0, 100);
      if (!batch.length) break;
      const id = cfState().connectionId, r = await ott.commentflowSendOptouts(batch);
      if (!r || !r.ok || cfState().connectionId !== id) break;   // tried again on the next sync
      cfPatch({ sentOptouts: [...new Set([...cfState().sentOptouts, ...batch])] });
    }
  } finally { cfOptoutBusy = false; }
}
function cfImportOptouts(rows) {
  const s = cfState(); let cleared = s.userClearedOptouts;
  for (const x of rows) {
    const t = optoutTail(x.phone); if (t.length < 10) continue;
    if (!x.optedOut) cleared = cleared.filter(n => optoutTail(n) !== t);
    else if (!cleared.some(n => optoutTail(n) === t)) optoutAdd(x.phone, 'CommentFlow', '', x.name, { silent: true });
  }
  if (cleared.length !== s.userClearedOptouts.length) cfPatch({ userClearedOptouts: cleared });
  rebuildCfAudience();
}
const CF_ERRORS = {
  bad_format: 'That does not look like a CommentFlow key. It starts with cfw_live_.',
  no_secure_storage: 'This PC cannot store the key safely, so it was not saved.',
  key_unreadable: 'The saved key could not be read. Paste a new key from CommentFlow.',
  not_connected: 'Connect CommentFlow to sync leads.',
  unauthorized: 'This key is wrong or was turned off. Paste a new key from CommentFlow.',
  not_eligible: 'Your CommentFlow plan does not include WA-CRM sync.',
  not_available: 'CommentFlow sync is switched off right now. Try again later.',
  rate_limited: 'CommentFlow is busy. Sync will try again shortly.',
  offline: 'Could not reach CommentFlow. Check your internet; sync will try again.',
  timeout: 'CommentFlow took too long to reply. Sync will try again.',
  server: 'CommentFlow is having a problem. Sync will try again.',
  bad_response: 'CommentFlow sent a reply this app could not read. Sync will try again.',
};
const cfError = (code) => CF_ERRORS[code] || 'Sync could not finish. Try Sync now.';
function getCommentFlowEngine() {
  return cfEngine || (cfEngine = CommentFlow.createSyncEngine({
    status: () => ott.commentflowStatus(), page: (p) => ott.commentflowPage(p),
    getState: cfState, setState: (s) => store.set(CF_STATE_KEY, s),
    getLeads: () => store.get('ott_leads', []), setLeads: (l) => store.set('ott_leads', l),
    wait: sleep, afterPage: cfImportOptouts, flush: flushCfOptouts,
  }));
}
// One timer for everything, so retries and the regular sync can never pile up.
function cfSchedule(ms) { clearTimeout(cfTimer); cfTimer = setTimeout(() => runCommentFlowSync(), ms); }
async function runCommentFlowSync(force = false) {
  if (licLocked) { cfSchedule(60000); return { ok: false, code: 'licence_locked' }; }
  const engine = getCommentFlowEngine(); if (engine.busy) return { ok: false, code: 'busy' };
  clearTimeout(cfTimer);
  const running = engine.run(force); cfPaint(false);
  let r; try { r = await running; } catch (_) { r = { ok: false, code: 'failed' }; }
  if (licLocked) { cfSchedule(60000); cfPaint(true); return { ok: false, code: 'licence_locked' }; }
  if (r.code === 'cancelled') return r;   // whoever cancelled it decides what happens next
  rebuildCfAudience();
  if (r.ok) { cfBackoff = 0; cfSchedule(CF_EVERY); }
  else if (['not_connected', 'key_unreadable'].includes(r.code)) cfConnected = false;
  else if (!['unauthorized', 'not_eligible'].includes(r.code)) {   // those two need the user
    cfBackoff = r.code === 'not_available' ? 60 : Math.min(60, cfBackoff ? cfBackoff * 2 : 1);
    cfSchedule(Math.max(cfBackoff * 60000, Number(r.retryAfterMs) || 0));
  }
  cfPaint(true); return r;
}
async function initCommentFlow() {
  try { const st = await ott.commentflowStatus(); cfConnected = !!(st && st.connected); } catch (_) { cfConnected = false; }
  if (cfConnected) cfSchedule(30000);
}
function updateLead(id, patch) { const leads = store.get('ott_leads', []); const L = leads.find(x => x.id === id); if (L) { Object.assign(L, patch); store.set('ott_leads', leads); if (L.cf) rebuildCfAudience(); } }
function deleteLead(id) {
  const leads = store.get('ott_leads', []), L = leads.find(x => x.id === id);
  store.set('ott_leads', leads.filter(x => x.id !== id));
  // Remember it, or the next full sync would bring the lead straight back.
  if (L && L.cf) { cfPatch({ deleted: [...new Set([...cfState().deleted, ...CommentFlow.cfIds(L)])] }); rebuildCfAudience(); }
}
const stepDelayMs = (s) => (s.delayValue || 0) * ({ minutes: 60000, hours: 3600000, days: 86400000 }[s.delayUnit] || 86400000);
function startSequence(leadId, seqId) {
  const seq = store.get('ott_lead_seqs', []).find(s => s.id === seqId); if (!seq || !seq.steps.length) return;
  const leads = store.get('ott_leads', []); const L = leads.find(x => x.id === leadId); if (!L) return;
  if (!digits(L.number || '')) return toast('Add a phone number before starting a follow-up.', 'err');
  L.seqId = seqId; L.seqStep = 0; L.seqActive = true; L.seqNextTs = Date.now() + stepDelayMs(seq.steps[0]); L.status = 'followup';
  L.logs = [{ ts: Date.now(), text: 'Follow-up "' + seq.name + '" started', ok: true }, ...(L.logs || [])].slice(0, 30);
  store.set('ott_leads', leads); toast('Follow-up started');
}
function leadFollowupTick() {
  if (licLocked) return;
  const leads = store.get('ott_leads', []); const seqs = store.get('ott_lead_seqs', []); const now = Date.now(); let ch = false;
  for (const L of leads) {
    if (!L.seqActive || !L.seqId) continue;
    if (!digits(L.number || '')) { L.seqActive = false; L.logs = [{ ts: now, text: 'Follow-up stopped — no phone number', ok: false }, ...(L.logs || [])].slice(0, 30); ch = true; continue; }
    const seq = seqs.find(s => s.id === L.seqId); if (!seq || !seq.steps.length) { L.seqActive = false; ch = true; continue; }
    if (optoutHas(L.number)) { L.seqActive = false; L.logs = [{ ts: now, text: 'Follow-up stopped — customer opted out (STOP)', ok: false }, ...(L.logs || [])].slice(0, 30); ch = true; continue; }
    if (L.seqNextTs && L.seqNextTs <= now) {
      const step = seq.steps[L.seqStep]; if (step) sendFollowup(L, step);
      L.seqStep++;
      if (L.seqStep >= seq.steps.length) { L.seqActive = false; L.logs = [{ ts: now, text: 'Sequence completed', ok: true }, ...(L.logs || [])].slice(0, 30); }
      else L.seqNextTs = now + stepDelayMs(seq.steps[L.seqStep]);
      ch = true;
    }
  }
  if (ch) { store.set('ott_leads', leads); if (openFeatureId === 'leads') refreshPanel('leads'); }
}
async function sendFollowup(L, step) {
  if (!digits(L.number || '')) return;
  if (optoutHas(L.number)) {
    const leads = store.get('ott_leads', []); const LL = leads.find(x => x.id === L.id);
    if (LL) { LL.seqActive = false; LL.logs = [{ ts: Date.now(), text: 'Follow-up stopped — customer opted out (STOP)', ok: false }, ...(LL.logs || [])].slice(0, 30); store.set('ott_leads', leads); }
    L.seqActive = false; return;
  }
  const accId = L.accId && document.querySelector(`webview[data-acc="${L.accId}"]`) ? L.accId : activeId;
  const jid = digits(L.number) + '@c.us';
  const r = step.data ? await sendMediaToJidOn(accId, jid, step.data, step.text, step.filename) : await sendToJidOn(accId, jid, step.text);
  if (r && r.locked) return r;
  if (licLocked && !(r && r.ok)) return { ok: false, locked: true };
  const leads = store.get('ott_leads', []); const LL = leads.find(x => x.id === L.id);
  if (LL) { LL.logs = [{ ts: Date.now(), text: (step.text || step.filename || 'follow-up').slice(0, 40), ok: r.ok }, ...(LL.logs || [])].slice(0, 30); store.set('ott_leads', leads); }
}

const LEAD_TYPES = [['new', 'New'], ['hot', 'Hot'], ['warm', 'Warm'], ['cold', 'Cold']];
const LEAD_STATUSES = [['contacted', 'Contacted'], ['followup', 'Follow-up'], ['proposal', 'Proposal sent'], ['won', 'Won'], ['lost', 'Lost']];
const isoDay = (ts) => new Date(ts).toISOString().slice(0, 10);
// One-time migration: give older leads a type, and move legacy 'new' status into the type field.
function migrateLeads() {
  const leads = store.get('ott_leads', []); let ch = false;
  for (const L of leads) {
    if (!L.type) { L.type = (L.status === 'new') ? 'new' : 'warm'; ch = true; }
    if (L.status === 'new') { L.status = 'contacted'; ch = true; }
  }
  if (ch) store.set('ott_leads', leads);
}
function exportLeadsCsv(rows, from, to) {
  const acctName = (id) => (accounts.find(a => a.id === id) || {}).name || '';
  const out = rows.map(L => ({
    name: L.name || '', number: L.number || '', type: L.type || 'new', status: L.status || '',
    source: L.source || '', created: new Date(L.createdTs || Date.now()).toLocaleString(),
    notes: (L.notes || '').replace(/[\r\n]+/g, ' '), followup: L.seqActive ? 'active' : '', account: acctName(L.accId),
  }));
  downloadCsv(`${BRAND.slug}-leads-${from || 'all'}_to_${to || 'all'}.csv`, out, ['name', 'number', 'type', 'status', 'source', 'created', 'notes', 'followup', 'account']);
  toast(`Exported ${rows.length} lead(s)`);
}

RENDER.leads = (b) => {
  migrateLeads();
  const mode = el('select'); [['leads', 'Leads'], ['report', 'Reports'], ['seqs', 'Follow-up Sequences']].forEach(([v, n]) => mode.append(el('option', { value: v }, n)));
  const boxc = el('div', { className: 'fp-stack' });
  mode.onchange = render;
  b.append(el('div', { className: 'fp-note' }, 'Save any chat as a lead with the “＋ Lead” button in its header. Set a type & status, track the pipeline, and export reports.'), segOf(mode), boxc);
  render();
  function render() { boxc.innerHTML = ''; mode.value === 'leads' ? leadsView() : mode.value === 'report' ? reportView() : seqsView(); }

  function leadsView() {
    const typeF = el('select'); [['all', 'All types'], ...LEAD_TYPES].forEach(([v, n]) => typeF.append(el('option', { value: v }, n)));
    const filter = el('select'); [['all', 'All statuses'], ...LEAD_STATUSES].forEach(([v, n]) => filter.append(el('option', { value: v }, n)));
    const search = el('input', { placeholder: 'Search name / number' });
    const list = el('div', {});
    const draw = () => {
      list.innerHTML = '';
      const q = (search.value || '').toLowerCase(), f = filter.value, tf = typeF.value;
      const leads = store.get('ott_leads', []).filter(L =>
        (f === 'all' || L.status === f) && (tf === 'all' || (L.type || 'new') === tf) &&
        (!q || (L.name || '').toLowerCase().includes(q) || String(L.number || '').includes(q)));
      if (!leads.length) {
        if (store.get('ott_leads', []).length) list.append(el('div', { className: 'muted empty-state' }, 'No leads match these filters.'));
        else list.append(emptyState('No leads yet', 'Open any chat in WhatsApp and click “＋ Lead” — the customer lands here with follow-up reminders.',
          [el('button', { type: 'button', className: 'btn small primary', onclick: () => closeFeature() }, 'Go to WhatsApp')]));
        return;
      }
      list.append(el('div', { className: 'muted', style: { fontSize: '12.5px', margin: '0 0 8px' } }, leads.length + ' lead(s)'));
      if (viewMode === 'board') { list.append(leadBoard(leads, draw)); return; }
      leads.forEach(L => list.append(leadCard(L, draw)));
    };
    typeF.onchange = draw; filter.onchange = draw; search.oninput = draw;
    // List / Board is a view preference only; the board moves cards with the same updateLead().
    let viewMode = store.get('ott_ui_leads_view', 'list');
    const viewSeg = el('div', { className: 'fp-seg lead-view', role: 'group', 'aria-label': 'Leads view' });
    const paintSeg = () => { viewSeg.innerHTML = ''; [['list', 'List'], ['board', 'Board']].forEach(([v, n]) => viewSeg.append(el('button', { type: 'button', className: viewMode === v ? 'active' : '', 'aria-pressed': viewMode === v ? 'true' : 'false', onclick: () => { viewMode = v; store.set('ott_ui_leads_view', v); paintSeg(); draw(); } }, n))); };
    paintSeg();
    boxc.append(commentFlowCard(), el('div', { className: 'row lead-tools' }, lbl('Type', typeF), lbl('Status', filter), lbl('Search', search), viewSeg), list);
    draw();

    function commentFlowCard() {
      const card = el('section', { className: 'card', 'aria-label': 'CommentFlow leads', style: { padding: '10px 14px', marginBottom: '10px' } });
      let notice = '', working = '', paintId = 0, keyInput = null;
      const btn = (text, kind, onclick) => el('button', { type: 'button', className: 'btn small ' + kind, disabled: !!working, onclick }, text);
      const act = async (label, fn) => { working = label; notice = ''; await paint(true); try { await fn(); } catch (_) { notice = cfError(); } working = ''; await paint(true); };
      const connect = () => {
        const key = keyInput.value; keyInput.value = '';
        return act('Connecting…', async () => {
          const r = await ott.commentflowConnect(key);
          if (!r || !r.ok) { notice = cfError(r && r.code); return; }
          getCommentFlowEngine().cancel(); cfConnected = true; cfBackoff = 0;
          cfPatch({ ...CommentFlow.freshSync, connectionId: r.connectionId, sentOptouts: [], lastError: '' });
          rebuildCfAudience(true); runCommentFlowSync(true);
        });
      };
      const syncNow = () => act('Syncing…', async () => { rebuildCfAudience(true); await runCommentFlowSync(); });
      const testKey = () => act('Testing…', async () => {
        const r = await ott.commentflowTest(); notice = r && r.ok ? 'Connection is working.' : cfError(r && r.code);
        if (r && r.ok && cfState().lastError) runCommentFlowSync();
      });
      const disconnect = async () => {
        if (!(await confirmModal('Disconnect CommentFlow?', 'The key is removed from this computer and syncing stops. You choose what happens to the leads next.', 'Disconnect'))) return;
        getCommentFlowEngine().cancel(); clearTimeout(cfTimer); cfConnected = false;
        await ott.commentflowDisconnect();
        cfPatch({ ...CommentFlow.freshSync, connectionId: '', sentOptouts: [], lastSyncAt: 0, lastCount: 0, lastError: '' });
        notice = ''; paint(true);
        const plain = (L) => L.cf && L.source === 'commentflow' && !CommentFlow.hasWork(L), n = store.get('ott_leads', []).filter(plain).length;
        if (n && await confirmModal('Remove synced leads too?', `${n} CommentFlow lead(s) you have not worked on can be removed. Leads with notes, follow-ups or your own changes always stay. Press Cancel to keep everything.`, 'Remove')) {
          const leads = store.get('ott_leads', []), kept = leads.filter(L => !plain(L));
          store.set('ott_leads', kept); toast(`Removed ${leads.length - kept.length} CommentFlow lead(s)`);
        }
        rebuildCfAudience();
        const a = audList().find(x => x.id === CF_AUD_ID); if (a && !a.items.length) store.set(AUD_KEY, audList().filter(x => x.id !== CF_AUD_ID));
        draw();
      };
      // Repainted by background syncs too, so it must not wipe a key that is being pasted.
      async function paint(own) {
        const id = ++paintId, st = await ott.commentflowStatus().catch(() => null);
        if (id !== paintId) return;
        if (own !== true && keyInput && keyInput.isConnected && (keyInput.value || document.activeElement === keyInput)) return;
        const s = cfState(), on = !!(st && st.connected), code = on ? s.lastError : (st && st.code), busy = working || (on && getCommentFlowEngine().busy ? 'Syncing…' : '');
        const askKey = !on || code === 'unauthorized';
        const info = busy || (on ? `${s.lastCount} lead(s)${s.lastSyncAt ? ' · synced ' + new Date(s.lastSyncAt).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}` : 'Bring in the leads from your Instagram automations.');
        const form = el('form', { className: 'row', style: { alignItems: 'center', gap: '7px', margin: 0 }, onsubmit: (e) => { e.preventDefault(); if (!working && keyInput.value.trim()) connect(); } });
        keyInput = null;
        if (askKey) { keyInput = el('input', { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'Paste your CommentFlow key', 'aria-label': 'CommentFlow key', disabled: !!working, style: { width: '230px' } }); form.append(keyInput, el('button', { type: 'submit', className: 'btn small primary', disabled: !!working }, 'Connect')); }
        if (on && !askKey) form.append(el('button', { type: 'button', className: 'btn small primary', disabled: !!busy, onclick: syncNow }, 'Sync now'), btn('Test', 'ghost', testKey));
        if (on) form.append(btn('Disconnect', 'ghost', disconnect));
        const text = notice || (code ? cfError(code) : '');
        card.replaceChildren(el('div', { className: 'row', style: { alignItems: 'center', justifyContent: 'space-between', gap: '10px' } },
          el('div', { role: 'status' }, el('b', {}, 'CommentFlow'), el('div', { className: 'muted', style: { fontSize: '12px' } }, info)), form),
          ...(text ? [el('div', { className: 'muted', role: 'status', style: { fontSize: '12px', marginTop: '6px' } }, text)] : []));
      }
      cfView.card = () => { if (card.isConnected) paint(); else if (cfView.list && !list.isConnected) cfView.card = cfView.list = null; };
      cfView.list = () => { if (list.isConnected && !list.contains(document.activeElement)) draw(); };
      paint(true); return card;
    }
  }

  function leadBars(title, pairs, total) {
    const max = Math.max(1, ...pairs.map(p => p[1]));
    return el('figure', { className: 'lead-bars' }, el('figcaption', {}, title),
      ...pairs.map(([n, c]) => el('div', { className: 'lbar' }, el('span', { className: 'lbar-n' }, n),
        el('span', { className: 'lbar-track' }, el('i', { style: { '--w': (c / max * 100).toFixed(1) + '%' } })),
        el('b', {}, String(c), total ? el('small', {}, ' ' + Math.round(c / total * 100) + '%') : null))));
  }

  function reportView() {
    const all = store.get('ott_leads', []);
    const fromEl = el('input', { type: 'date', value: isoDay(Date.now() - 29 * 86400000) });
    const toEl = el('input', { type: 'date', value: isoDay(Date.now()) });
    const body = el('div', {});
    const compute = () => {
      const f = fromEl.value ? new Date(fromEl.value + 'T00:00:00').getTime() : 0;
      const t = toEl.value ? new Date(toEl.value + 'T23:59:59').getTime() : Date.now();
      return all.filter(L => (L.createdTs || 0) >= f && (L.createdTs || 0) <= t);
    };
    const chip = (label, val, color) => el('div', { className: 'card', style: { padding: '12px 14px', flex: '1', minWidth: '96px' } },
      el('div', { className: 'muted', style: { fontSize: '10.5px', textTransform: 'uppercase', letterSpacing: '.4px' } }, label),
      el('div', { style: { fontSize: '24px', fontWeight: '800', color: color || 'var(--text)' } }, String(val)));
    const draw = () => {
      body.innerHTML = '';
      const rows = compute();
      const byStatus = {}, byType = {};
      rows.forEach(L => { byStatus[L.status] = (byStatus[L.status] || 0) + 1; byType[L.type || 'new'] = (byType[L.type || 'new'] || 0) + 1; });
      const won = byStatus.won || 0, lost = byStatus.lost || 0;
      const rate = (won + lost) ? Math.round(won / (won + lost) * 100) : 0;
      body.append(
        el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '10px' } },
          chip('Total', rows.length), chip('Won', won, '#12b866'), chip('Lost', lost, '#e5484d'), chip('Win rate', rate + '%', '#3b82f6')),
        leadBars('Pipeline by status', LEAD_STATUSES.map(([v, n]) => [n, byStatus[v] || 0]), rows.length),
        leadBars('Leads by type', LEAD_TYPES.map(([v, n]) => [n, byType[v] || 0]), rows.length),
        el('div', { className: 'fp-note', style: { marginTop: '14px' } }, 'By status'),
        el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } }, ...LEAD_STATUSES.map(([v]) => el('div', { className: 'card', style: { padding: '8px 12px', display: 'flex', alignItems: 'center', gap: '8px' } }, statusTag(v), el('b', {}, String(byStatus[v] || 0))))),
        el('div', { className: 'fp-note', style: { marginTop: '14px' } }, 'By type'),
        el('div', { className: 'row', style: { flexWrap: 'wrap', gap: '8px' } }, ...LEAD_TYPES.map(([v]) => el('div', { className: 'card', style: { padding: '8px 12px', display: 'flex', alignItems: 'center', gap: '8px' } }, typeTag(v), el('b', {}, String(byType[v] || 0))))),
        el('div', { className: 'row', style: { marginTop: '16px' } },
          el('button', { className: 'btn primary', onclick: () => exportLeadsCsv(compute(), fromEl.value, toEl.value) }, '⬇ Export CSV (' + rows.length + ')')));
    };
    const quick = el('select'); [['0', 'Custom'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['365', 'Last year']].forEach(([v, n]) => quick.append(el('option', { value: v }, n))); quick.value = '30';
    quick.onchange = () => { const d = +quick.value; if (d > 0) { fromEl.value = isoDay(Date.now() - (d - 1) * 86400000); toEl.value = isoDay(Date.now()); draw(); } };
    fromEl.onchange = () => { quick.value = '0'; draw(); };
    toEl.onchange = () => { quick.value = '0'; draw(); };
    boxc.append(el('div', { className: 'row' }, lbl('Range', quick), lbl('From', fromEl), lbl('To', toEl)), body);
    draw();
  }

  function leadBoard(leads, refresh) {
    const board = el('div', { className: 'lead-board' });
    LEAD_STATUSES.forEach(([v, n]) => {
      const col = leads.filter(L => L.status === v);
      const drop = el('div', { className: 'lb-cards' });
      const colEl = el('section', { className: 'lb-col', 'aria-label': n },
        el('header', {}, statusTag(v), el('span', { className: 'lb-n' }, String(col.length))), drop);
      colEl.addEventListener('dragover', (e) => { e.preventDefault(); colEl.classList.add('over'); });
      colEl.addEventListener('dragleave', (e) => { if (!colEl.contains(e.relatedTarget)) colEl.classList.remove('over'); });
      colEl.addEventListener('drop', (e) => { e.preventDefault(); colEl.classList.remove('over'); const id = e.dataTransfer.getData('text/lead'); if (id) { updateLead(id, { status: v }); refresh(); } });
      col.forEach(L => {
        const st = el('select', { 'aria-label': 'Status of ' + (L.name || L.number) }); LEAD_STATUSES.forEach(([sv, sn]) => st.append(el('option', { value: sv }, sn))); st.value = L.status;
        st.onchange = () => { updateLead(L.id, { status: st.value }); refresh(); };
        const card = el('article', { className: 'lb-card', draggable: true },
          el('b', {}, L.name || L.number || 'No phone'), L.cf?.id ? el('span', { className: 'muted', style: { fontSize: '10px' } }, 'CommentFlow') : null, L.cf?.gone ? el('span', { className: 'muted', style: { fontSize: '10px' } }, 'Removed in CommentFlow') : null, el('span', { className: 'lb-num' }, L.number || 'No phone'),
          el('div', { className: 'lb-meta' }, typeTag(L.type || 'new'), L.seqActive && L.seqNextTs ? el('span', { className: 'lb-next' }, 'Next ' + new Date(L.seqNextTs).toLocaleDateString([], { day: 'numeric', month: 'short' })) : null),
          st);
        card.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/lead', L.id); e.dataTransfer.effectAllowed = 'move'; card.classList.add('drag'); });
        card.addEventListener('dragend', () => card.classList.remove('drag'));
        drop.append(card);
      });
      if (!col.length) drop.append(el('div', { className: 'lb-empty' }, 'Drop here'));
      board.append(colEl);
    });
    return board;
  }

  function leadCard(L, refresh) {
    const seqs = store.get('ott_lead_seqs', []);
    const typeSel = el('select'); LEAD_TYPES.forEach(([v, n]) => typeSel.append(el('option', { value: v }, n))); typeSel.value = L.type || 'new';
    typeSel.onchange = () => { updateLead(L.id, { type: typeSel.value }); refresh(); };
    const statusSel = el('select'); LEAD_STATUSES.forEach(([v, n]) => statusSel.append(el('option', { value: v }, n))); statusSel.value = L.status;
    statusSel.onchange = () => { updateLead(L.id, { status: statusSel.value }); refresh(); };
    const seqSel = el('select'); seqSel.append(el('option', { value: '' }, '— sequence —')); seqs.forEach(s => seqSel.append(el('option', { value: s.id }, s.name)));
    const next = L.seqActive && L.seqNextTs ? '  · next ' + new Date(L.seqNextTs).toLocaleString() : '';
    return el('div', { className: 'card', style: { padding: '12px 14px', marginBottom: '8px' } },
      el('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', alignItems: 'center' } },
        el('div', {}, el('b', {}, L.name || L.number || 'No phone'), L.cf?.id ? el('span', { className: 'muted', style: { fontSize: '10px', marginLeft: '6px' } }, 'CommentFlow') : null, L.cf?.gone ? el('span', { className: 'muted', style: { fontSize: '10px', marginLeft: '6px' } }, 'Removed in CommentFlow') : null, el('div', { className: 'muted', style: { fontSize: '12px' } }, (L.number || 'No phone') + (L.seqActive ? '  · follow-up active' + next : ''))),
        el('div', { style: { display: 'flex', gap: '6px' } }, typeTag(L.type || 'new'), statusTag(L.status))),
      L.notes ? el('div', { className: 'muted', style: { fontSize: '12px', marginTop: '6px' } }, '📝 ' + L.notes) : null,
      el('div', { className: 'row', style: { marginTop: '8px' } }, lbl('Type', typeSel), lbl('Status', statusSel)),
      el('div', { className: 'row', style: { marginTop: '6px' } },
        el('button', { className: 'btn small', disabled: !L.number, title: L.number ? '' : 'This lead has no phone number yet', onclick: async () => { const m = await promptModal('Message ' + (L.name || L.number), 'Type a message'); if (m) { const r = await sendToJidOn(L.accId || activeId, digits(L.number) + '@c.us', m); toast(r.ok ? 'Sent' : 'Failed', r.ok ? 'ok' : 'err'); } } }, 'Message'),
        seqSel,
        el('button', { className: 'btn small', disabled: !L.number, title: L.number ? '' : 'This lead has no phone number yet', onclick: () => { if (!seqSel.value) return toast('Pick a sequence', 'err'); startSequence(L.id, seqSel.value); refresh(); } }, 'Start follow-up'),
        L.seqActive ? el('button', { className: 'btn small ghost', onclick: () => { updateLead(L.id, { seqActive: false }); refresh(); } }, 'Stop') : null),
      el('div', { className: 'row', style: { marginTop: '6px' } },
        el('button', { className: 'btn small ghost', onclick: async () => { const n = await promptModal('Note for ' + (L.name || L.number), 'Add a note', L.notes || ''); if (n != null) { updateLead(L.id, { notes: n }); refresh(); } } }, 'Note'),
        el('button', { className: 'btn small ghost', style: { color: 'var(--danger)' }, onclick: async () => { if (await confirmModal('Delete this lead?', 'This cannot be undone.', 'Delete')) { deleteLead(L.id); refresh(); } } }, 'Delete')));
  }

  function seqsView() {
    const name = el('input', { placeholder: 'Sequence name' });
    const stopReply = chk(true);
    let steps = []; const stepsBox = el('div', { className: 'rules' });
    const stepText = el('textarea', { placeholder: 'Step message / caption' });
    const stepAtt = attachControl('*'); stepAtt.node.style.display = 'flex';
    const dval = el('input', { type: 'number', value: '1', min: '0', style: { maxWidth: '80px' } });
    const dunit = el('select'); ['minutes', 'hours', 'days'].forEach(u => dunit.append(el('option', { value: u }, u))); dunit.value = 'days';
    const drawSteps = () => { stepsBox.innerHTML = ''; if (!steps.length) stepsBox.append(el('div', { className: 'muted empty-state' }, 'No steps yet.')); steps.forEach((s, i) => stepsBox.append(el('div', { className: 'qr-item' }, el('div', { className: 'txt' }, el('b', {}, 'After ' + s.delayValue + ' ' + s.delayUnit), el('div', { className: 'muted', style: { fontSize: '12px' } }, (s.data ? '📎 ' : '') + (s.text || s.filename || '').slice(0, 50))), el('button', { className: 'btn small ghost', onclick: () => { steps.splice(i, 1); drawSteps(); } }, '✕')))); };
    const listSeqs = el('div', {});
    const drawList = () => { listSeqs.innerHTML = ''; const seqs = store.get('ott_lead_seqs', []); if (!seqs.length) { listSeqs.append(el('div', { className: 'muted empty-state' }, 'No sequences.')); return; } seqs.forEach(s => listSeqs.append(el('div', { className: 'qr-item' }, el('div', { className: 'txt' }, el('b', {}, s.name), el('div', { className: 'muted', style: { fontSize: '12px' } }, s.steps.length + ' steps' + (s.stopOnReply ? ' · stops on reply' : ''))), el('button', { className: 'btn small ghost', onclick: () => { store.set('ott_lead_seqs', store.get('ott_lead_seqs', []).filter(x => x.id !== s.id)); drawList(); } }, 'Delete')))); };
    boxc.append(
      el('div', { className: 'fp-note' }, 'A sequence auto-sends its steps to a lead at the set delays, once you start it on that lead.'),
      lbl('Name', name), chkRow(stopReply, 'Stop follow-ups when the lead replies'),
      el('div', { className: 'fp-note' }, 'Add a step:'),
      lbl('Message', stepText), stepAtt.node,
      el('div', { className: 'row' }, lbl('Send after', dval), lbl('Unit', dunit), el('button', { className: 'btn small', onclick: () => { const f = stepAtt.get(); if (!stepText.value.trim() && !f) return toast('Add step message or file', 'err'); steps.push({ text: stepText.value.trim(), data: f ? f.data : undefined, filename: f ? f.name : undefined, delayValue: Math.max(0, +dval.value || 0), delayUnit: dunit.value }); stepText.value = ''; drawSteps(); } }, '＋ Add step')),
      stepsBox,
      el('button', { className: 'btn primary', onclick: () => { if (!name.value.trim()) return toast('Name the sequence', 'err'); if (!steps.length) return toast('Add at least one step', 'err'); const seqs = store.get('ott_lead_seqs', []); seqs.push({ id: 'S' + Date.now(), name: name.value.trim(), stopOnReply: stopReply.checked, steps: steps.slice() }); if (store.set('ott_lead_seqs', seqs)) { name.value = ''; steps = []; drawSteps(); drawList(); toast('Sequence saved'); } } }, 'Save sequence'),
      el('div', { style: { borderTop: '1px solid var(--line)', margin: '6px 0' } }),
      lbl('Saved sequences', listSeqs));
    drawSteps(); drawList();
  }
};

// ================= Invoice =================
const escHtml = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function toWordsINR(num) {
  num = Math.round(num); if (num === 0) return 'Zero Rupees Only';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const two = n => n < 20 ? a[n] : b[Math.floor(n / 10)] + (n % 10 ? ' ' + a[n % 10] : '');
  const three = n => (n >= 100 ? a[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' : '') : '') + (n % 100 ? two(n % 100) : '');
  let out = ''; const cr = Math.floor(num / 1e7); num %= 1e7; const l = Math.floor(num / 1e5); num %= 1e5; const t = Math.floor(num / 1e3); num %= 1e3;
  if (cr) out += three(cr) + ' Crore '; if (l) out += two(l) + ' Lakh '; if (t) out += two(t) + ' Thousand '; if (num) out += three(num);
  return out.trim() + ' Rupees Only';
}
function invoiceCompute(items, discount, cfg, customer) {
  const gstOn = !!cfg.gstEnabled;
  const intra = gstOn && cfg.state && customer.state && String(cfg.state).trim() === String(customer.state).trim();
  let subtotal = 0, gstTotal = 0, cgst = 0, sgst = 0, igst = 0;
  const rows = items.map(it => {
    const qty = +it.qty || 0, price = +it.price || 0, pct = gstOn ? (+it.gst || 0) : 0;
    const amount = qty * price, g = amount * pct / 100; subtotal += amount; gstTotal += g;
    if (intra) { cgst += g / 2; sgst += g / 2; } else igst += g;
    return { desc: it.desc, qty, price, hsn: it.hsn || '', pct, amount, gst: g };
  });
  const grandRaw = subtotal - (discount || 0) + gstTotal; const grand = Math.round(grandRaw);
  return { rows, subtotal, discount: discount || 0, gstTotal, cgst, sgst, igst, intra, gstOn, roundOff: grand - grandRaw, grandTotal: grand, amountWords: toWordsINR(grand) };
}
function invoiceHtml(v) {
  const c = v.cfg, cust = v.customer, gst = v.gstOn;
  const accent = { classic: '#2563eb', minimal: '#334155', taxpro: '#059669', corporate: '#475569', luxury: '#b45309', teal: '#0d9488', royal: '#7c3aed', crimson: '#be123c' }[v.template] || '#2563eb';
  const money = n => '₹' + (Math.round(n * 100) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const br = s => escHtml(s).replace(/\n/g, '<br>');
  const head = `<tr><th>#</th><th>Item</th>${gst ? '<th>HSN</th>' : ''}<th class=r>Qty</th><th class=r>Rate</th>${gst ? '<th class=r>GST</th>' : ''}<th class=r>Amount</th></tr>`;
  const body = v.rows.map((r, i) => `<tr><td>${i + 1}</td><td>${escHtml(r.desc)}</td>${gst ? `<td>${escHtml(r.hsn)}</td>` : ''}<td class=r>${r.qty}</td><td class=r>${money(r.price)}</td>${gst ? `<td class=r>${r.pct}%</td>` : ''}<td class=r>${money(r.amount)}</td></tr>`).join('');
  const taxRows = gst ? (v.intra ? `<tr><td>CGST</td><td class=r>${money(v.cgst)}</td></tr><tr><td>SGST</td><td class=r>${money(v.sgst)}</td></tr>` : `<tr><td>IGST</td><td class=r>${money(v.igst)}</td></tr>`) : '';
  const logo = c.logo ? `<img src="${c.logo}" style="max-height:64px;max-width:200px;object-fit:contain">` : `<div style="font-size:22px;font-weight:800;color:${accent}">${escHtml(c.name || 'Your Business')}</div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>*{box-sizing:border-box;margin:0;padding:0}body{font-family:Arial,Helvetica,sans-serif;color:#1f2937;font-size:12px;padding:28px}.top{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid ${accent};padding-bottom:14px}.biz{font-size:11px;color:#4b5563;line-height:1.5;margin-top:6px}.title{text-align:right}.title h1{font-size:26px;color:${accent};letter-spacing:1px}.title .meta{font-size:11px;color:#4b5563;margin-top:6px;line-height:1.6}.parties{display:flex;justify-content:space-between;margin:18px 0}.box{width:48%}.box .lbl{font-size:10px;text-transform:uppercase;letter-spacing:.5px;color:#9ca3af;margin-bottom:4px}.box .nm{font-weight:700;font-size:13px}.box .sub{font-size:11px;color:#4b5563;line-height:1.5}table{width:100%;border-collapse:collapse;margin-top:8px}th{background:${accent};color:#fff;font-size:11px;text-align:left;padding:8px 10px}td{padding:8px 10px;border-bottom:1px solid #e5e7eb;font-size:11px}.r{text-align:right}.totals{display:flex;justify-content:flex-end;margin-top:14px}.totals table{width:280px}.totals td{border:none;padding:5px 10px}.totals .grand td{border-top:2px solid ${accent};font-weight:800;font-size:14px;color:${accent}}.words{margin-top:14px;font-size:11px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:6px;padding:10px}.foot{margin-top:22px;font-size:10px;color:#9ca3af;border-top:1px solid #e5e7eb;padding-top:10px;display:flex;justify-content:space-between}</style></head><body>
  <div class="top"><div>${logo}<div class="biz">${br(c.address || '')}${c.phone ? '<br>' + escHtml(c.phone) : ''}${c.email ? ' · ' + escHtml(c.email) : ''}${gst && c.gstin ? '<br>GSTIN: ' + escHtml(c.gstin) : ''}</div></div><div class="title"><h1>${gst ? 'TAX INVOICE' : 'INVOICE'}</h1><div class="meta"><b>${escHtml(v.number)}</b><br>Date: ${escHtml(v.date)}</div></div></div>
  <div class="parties"><div class="box"><div class="lbl">Bill To</div><div class="nm">${escHtml(cust.name)}</div><div class="sub">${br(cust.address || '')}${cust.phone ? '<br>' + escHtml(cust.phone) : ''}${gst && cust.gstin ? '<br>GSTIN: ' + escHtml(cust.gstin) : ''}</div></div></div>
  <table><thead>${head}</thead><tbody>${body}</tbody></table>
  <div class="totals"><table><tr><td>Subtotal</td><td class=r>${money(v.subtotal)}</td></tr>${v.discount ? `<tr><td>Discount</td><td class=r>- ${money(v.discount)}</td></tr>` : ''}${taxRows}${v.roundOff ? `<tr><td>Round off</td><td class=r>${money(v.roundOff)}</td></tr>` : ''}<tr class="grand"><td>Grand Total</td><td class=r>${money(v.grandTotal)}</td></tr></table></div>
  <div class="words"><b>Amount in words:</b> ${escHtml(v.amountWords)}</div>${v.notes ? `<div class="words"><b>Notes:</b> ${escHtml(v.notes)}</div>` : ''}${c.bank ? `<div class="words"><b>Payment details:</b><br>${br(c.bank)}</div>` : ''}
  <div class="foot"><span>Thank you for your business.</span><span>${escHtml(c.name || '')}</span></div></body></html>`;
}
function logInvoice(r) { const inv = store.get('ott_invoices', []); inv.unshift({ number: r.number, name: r.customer.name, phone: r.customer.phone, total: r.inv.grandTotal, ts: Date.now() }); store.set('ott_invoices', inv.slice(0, 200)); }
// Pick a customer from the WhatsApp chat list (single-select modal).
async function pickCustomer(onPick) {
  if (!(await isConnected())) return toast('WhatsApp not linked', 'err');
  const chats = await waExec(`(async()=>{try{${PH_RESOLVER};const l=await WPP.chat.list();var o=[];for(var i=0;i<l.length;i++){var c=l[i];if(c.isGroup||(c.id&&c.id.server==='g.us'))continue;var ph=await _ph(c.id);if(!ph)continue;o.push({number:ph,name:(c.contact&&c.contact.name)||c.name||''});}return o;}catch(e){return[]}})()`).catch(() => []);
  if (!chats.length) return toast('No customers with a real number found (WhatsApp hides some as privacy LIDs)', 'err');
  const search = el('input', { placeholder: 'Search name / number' });
  const list = el('div', { className: 'checklist-body', style: { maxHeight: '320px' } });
  const close = () => scrim.remove();
  const draw = () => { list.innerHTML = ''; const q = (search.value || '').toLowerCase(); chats.filter(c => !q || (c.name || '').toLowerCase().includes(q) || c.number.includes(q)).slice(0, 250).forEach(c => list.append(el('div', { className: 'checkrow', style: { cursor: 'pointer' }, onclick: () => { onPick(c); close(); } }, (c.name || c.number) + '  ', el('span', { className: 'muted', style: { fontSize: '11px' } }, c.number)))); };
  search.oninput = draw; draw();
  const box = el('div', { className: 'modal-box', style: { width: '420px' } }, el('h3', {}, 'Choose customer'), search, list, el('div', { className: 'row', style: { justifyContent: 'flex-end' } }, el('button', { className: 'btn ghost', onclick: close }, 'Cancel')));
  const scrim = el('div', { className: 'modal-scrim', onclick: (e) => { if (e.target === scrim) close(); } }, box);
  document.body.append(scrim);
}
// Live HTML preview of an invoice in a modal iframe.
function previewInvoice(html) {
  const iframe = el('iframe', { style: { width: '100%', height: '70vh', border: 'none', background: '#fff', borderRadius: '8px' } });
  const box = el('div', { className: 'modal-box', style: { width: '720px', maxWidth: '94vw' } }, el('h3', {}, 'Invoice preview'), iframe, el('div', { className: 'row', style: { justifyContent: 'flex-end' } }, el('button', { className: 'btn ghost', onclick: () => scrim.remove() }, 'Close')));
  const scrim = el('div', { className: 'modal-scrim', onclick: (e) => { if (e.target === scrim) scrim.remove(); } }, box);
  document.body.append(scrim); iframe.srcdoc = html;
}

RENDER.invoice = (b) => {
  const cfg = store.get('ott_invoice_cfg', { name: '', address: '', gstin: '', state: '', gstEnabled: true, logo: '', phone: '', email: '', bank: '', prefix: 'INV-', counter: 1, template: 'classic' });
  const saveCfg = () => store.set('ott_invoice_cfg', cfg);
  const inp = (v, ph) => el('input', { value: v || '', placeholder: ph || '' });
  const ta = (v, ph) => { const t = el('textarea', { placeholder: ph || '' }); t.value = v || ''; return t; };
  const mode = el('select'); [['create', 'Create Invoice'], ['items', 'Saved Items'], ['templates', 'Templates'], ['business', 'Business Settings']].forEach(([v, n]) => mode.append(el('option', { value: v }, n)));
  const boxc = el('div', { className: 'fp-stack' }); mode.onchange = render;
  b.append(el('div', { className: 'fp-note' }, 'Generate GST invoices and send them as a PDF on WhatsApp. Set up your business first.'), segOf(mode), boxc);
  if (!cfg.name) mode.value = 'business';
  render();
  function render() { boxc.innerHTML = ''; const v = mode.value; if (v === 'create') createView(); else if (v === 'items') itemsView(); else if (v === 'templates') templatesView(); else businessView(); }
  const TEMPLATE_NAMES = { classic: 'Classic Blue', minimal: 'Minimal', taxpro: 'GST Tax Pro', corporate: 'Corporate Grey', luxury: 'Luxury Gold', teal: 'Teal Stripe', royal: 'Royal Purple', crimson: 'Crimson' };

  function itemsView() {
    const name = inp('', 'Item / service name'), price = el('input', { type: 'number', value: '0' });
    const hsn = cfg.gstEnabled ? inp('', 'HSN') : null, gst = cfg.gstEnabled ? el('input', { type: 'number', value: '18' }) : null;
    const list = el('div', { className: 'rules' });
    const draw = () => {
      list.innerHTML = ''; const its = store.get('ott_invoice_items', []);
      if (!its.length) { list.append(el('div', { className: 'muted empty-state' }, 'No saved items yet.')); return; }
      its.forEach((it, i) => list.append(el('div', { className: 'qr-item' }, el('div', { className: 'txt' }, el('b', {}, it.name), el('div', { className: 'muted', style: { fontSize: '12px' } }, '₹' + it.price + (cfg.gstEnabled && it.gst ? ' · GST ' + it.gst + '%' : '') + (it.hsn ? ' · HSN ' + it.hsn : ''))), el('button', { className: 'btn small ghost', onclick: () => { const a = store.get('ott_invoice_items', []); a.splice(i, 1); store.set('ott_invoice_items', a); draw(); } }, '✕'))));
    };
    boxc.append(el('div', { className: 'fp-note' }, 'Save your products/services once — then add them to any invoice in one click.'),
      lbl('Item name', name), el('div', { className: 'row' }, lbl('Price ₹', price), ...(cfg.gstEnabled ? [lbl('HSN', hsn), lbl('GST%', gst)] : [])),
      el('button', { className: 'btn primary', onclick: () => { if (!name.value.trim()) return toast('Item name required', 'err'); const a = store.get('ott_invoice_items', []); a.push({ name: name.value.trim(), price: +price.value || 0, hsn: hsn ? hsn.value.trim() : '', gst: gst ? +gst.value || 0 : 0 }); if (store.set('ott_invoice_items', a)) { name.value = ''; price.value = '0'; draw(); toast('Item saved'); } } }, 'Save item'),
      el('div', { style: { borderTop: '1px solid var(--line)', margin: '6px 0' } }), lbl('Saved items', list));
    draw();
  }
  function templatesView() {
    boxc.innerHTML = '';
    const sampleCust = { name: 'Sample Customer', phone: '', address: '123 Business Road, City', gstin: '29ABCDE1234F1Z5', state: cfg.state || '29' };
    const data = invoiceCompute([{ desc: 'Sample Product', qty: 2, price: 499, hsn: '998361', gst: 18 }, { desc: 'Service Fee', qty: 1, price: 1000, hsn: '998361', gst: 18 }], 100, cfg, sampleCust);
    boxc.append(el('div', { className: 'fp-note' }, 'Preview any template and set it as your default. You can still switch template per-invoice in Create Invoice.'),
      el('div', { className: 'muted', style: { fontSize: '12px', marginBottom: '6px' } }, 'Current default: ' + (TEMPLATE_NAMES[cfg.template] || 'Classic Blue')));
    Object.entries(TEMPLATE_NAMES).forEach(([id, nm]) => boxc.append(el('div', { className: 'qr-item' },
      el('div', { className: 'txt' }, el('b', {}, nm), cfg.template === id ? el('span', { className: 'muted', style: { fontSize: '11px' } }, 'default') : null),
      el('div', { className: 'row' },
        el('button', { className: 'btn small', onclick: () => previewInvoice(invoiceHtml({ ...data, cfg, customer: sampleCust, template: id, number: (cfg.prefix || 'INV-') + '0001', date: new Date().toLocaleDateString('en-IN'), notes: 'This is a sample preview.' })) }, 'Preview'),
        el('button', { className: 'btn small primary', onclick: () => { cfg.template = id; saveCfg(); toast(nm + ' set as default'); templatesView(); } }, 'Set default'))))); }


  function businessView() {
    const name = inp(cfg.name, 'Business name'), addr = ta(cfg.address, 'Address'), gstin = inp(cfg.gstin, 'GSTIN'), state = inp(cfg.state, 'State code e.g. 29'), phone = inp(cfg.phone, 'Phone'), email = inp(cfg.email, 'Email'), bank = ta(cfg.bank, 'Bank / UPI details'), prefix = inp(cfg.prefix, 'INV-'), counter = el('input', { type: 'number', value: String(cfg.counter || 1) });
    const gstOn = chk(cfg.gstEnabled); const logoAtt = attachControl('image/*'); logoAtt.node.style.display = 'flex';
    boxc.append(lbl('Business name', name), lbl('Address', addr), chkRow(gstOn, 'GST invoices (CGST/SGST/IGST)'),
      el('div', { className: 'row' }, lbl('GSTIN', gstin), lbl('Home state code', state)),
      el('div', { className: 'row' }, lbl('Phone', phone), lbl('Email', email)), lbl('Bank / UPI details', bank),
      el('div', { className: 'row' }, lbl('Invoice prefix', prefix), lbl('Next number', counter)), lbl('Logo (optional)', logoAtt.node),
      el('button', { className: 'btn primary', onclick: () => { Object.assign(cfg, { name: name.value.trim(), address: addr.value, gstin: gstin.value.trim(), state: state.value.trim(), gstEnabled: gstOn.checked, phone: phone.value.trim(), email: email.value.trim(), bank: bank.value, prefix: prefix.value.trim() || 'INV-', counter: +counter.value || 1 }); const f = logoAtt.get(); if (f) cfg.logo = f.data; if (saveCfg()) { toast('Business saved'); } } }, 'Save business'));
  }
  function createView() {
    const cn = inp('', 'Customer name'), cp = inp('', 'Customer phone (country code)'), ce = inp('', 'Email (optional)'), ca = ta('', 'Address'), cg = inp('', 'GSTIN (optional)'), cs = inp('', 'State code');
    // Arrived from the in-chat widget: the customer is already known.
    if (pendingChatAction && pendingChatAction.op === 'invoice') {
      cn.value = pendingChatAction.name;
      cp.value = pendingChatAction.number;
      pendingChatAction = null;
    }
    let items = [{ desc: '', qty: 1, price: 0, hsn: '', gst: 18 }];
    const itemsBox = el('div', {});
    const catalog = store.get('ott_invoice_items', []);
    const quickAdd = el('select');
    quickAdd.append(el('option', { value: '' }, catalog.length ? '＋ Quick add a saved item…' : 'No saved items (add them in “Saved Items”)'));
    catalog.forEach((it, i) => quickAdd.append(el('option', { value: String(i) }, it.name + ' — ₹' + it.price)));
    quickAdd.onchange = () => { if (quickAdd.value !== '') { const it = catalog[+quickAdd.value]; items.push({ desc: it.name, qty: 1, price: it.price, hsn: it.hsn || '', gst: it.gst || 18 }); drawItems(); quickAdd.value = ''; } };
    const drawItems = () => {
      itemsBox.innerHTML = '';
      items.forEach((it, i) => {
        const d = el('input', { value: it.desc, placeholder: 'Item' }); const q = el('input', { type: 'number', value: String(it.qty), style: { maxWidth: '58px' } }); const p = el('input', { type: 'number', value: String(it.price), style: { maxWidth: '86px' } });
        const h = cfg.gstEnabled ? el('input', { value: it.hsn, placeholder: 'HSN', style: { maxWidth: '78px' } }) : null;
        const g = cfg.gstEnabled ? el('input', { type: 'number', value: String(it.gst), placeholder: 'GST%', style: { maxWidth: '66px' } }) : null;
        d.oninput = () => it.desc = d.value; q.oninput = () => it.qty = +q.value; p.oninput = () => it.price = +p.value; if (h) h.oninput = () => it.hsn = h.value; if (g) g.oninput = () => it.gst = +g.value;
        itemsBox.append(el('div', { className: 'row', style: { marginBottom: '4px' } }, d, q, p, ...(h ? [h] : []), ...(g ? [g] : []), el('button', { className: 'btn small ghost', onclick: () => { items.splice(i, 1); drawItems(); } }, '✕')));
      });
    };
    const discount = el('input', { type: 'number', value: '0' }); const notes = ta('', 'Notes (optional)');
    const tmpl = el('select'); [['classic', 'Classic Blue'], ['minimal', 'Minimal'], ['taxpro', 'GST Tax Pro'], ['corporate', 'Corporate Grey'], ['luxury', 'Luxury Gold'], ['teal', 'Teal Stripe'], ['royal', 'Royal Purple'], ['crimson', 'Crimson']].forEach(([v, n]) => tmpl.append(el('option', { value: v }, n))); tmpl.value = cfg.template || 'classic';
    function computeInvoice() {
      if (!cfg.name) { toast('Set up Business first', 'err'); return null; }
      if (!cn.value.trim()) { toast('Customer name required', 'err'); return null; }
      const customer = { name: cn.value.trim(), phone: cp.value.trim(), email: ce.value.trim(), address: ca.value.trim(), gstin: cg.value.trim(), state: cs.value.trim() };
      const v = invoiceCompute(items.filter(it => it.desc.trim()), +discount.value || 0, cfg, customer);
      if (!v.rows.length) { toast('Add at least one item', 'err'); return null; }
      const number = (cfg.prefix || 'INV-') + String(cfg.counter || 1).padStart(4, '0');
      const inv = { ...v, number, date: new Date().toLocaleDateString('en-IN'), cfg, customer, template: tmpl.value, notes: notes.value.trim() };
      cfg.template = tmpl.value;
      return { inv, html: invoiceHtml(inv), number, customer };
    }
    const afterIssue = (r) => { cfg.counter = (cfg.counter || 1) + 1; saveCfg(); logInvoice({ inv: r.inv, number: r.number, customer: r.customer }); };
    // Live preview: the same invoiceHtml() the PDF uses, rendered quietly (no toasts, no counter bump).
    const pvFrame = el('iframe', { className: 'inv-frame', title: 'Invoice preview', sandbox: '' });
    const pvNote = el('div', { className: 'inv-pv-note' });
    let pvT = 0;
    const paintPreview = () => {
      clearTimeout(pvT);
      pvT = setTimeout(() => {
        try {
          if (!cfg.name) { pvNote.textContent = 'Set up your business in “Business Settings” to see the preview.'; pvFrame.srcdoc = ''; return; }
          const customer = { name: cn.value.trim() || 'Customer name', phone: cp.value.trim(), email: ce.value.trim(), address: ca.value.trim(), gstin: cg.value.trim(), state: cs.value.trim() };
          const rows = items.filter(it => (it.desc || '').trim());
          const v = invoiceCompute(rows.length ? rows : [{ desc: 'Item', qty: 1, price: 0, hsn: '', gst: 18 }], +discount.value || 0, cfg, customer);
          const number = (cfg.prefix || 'INV-') + String(cfg.counter || 1).padStart(4, '0');
          pvFrame.srcdoc = invoiceHtml({ ...v, number, date: new Date().toLocaleDateString('en-IN'), cfg, customer, template: tmpl.value, notes: notes.value.trim() });
          pvNote.textContent = 'Live preview · ' + number;
        } catch (e) { pvNote.textContent = 'Preview unavailable'; }
      }, 180);
    };
    const formCol = el('div', { className: 'inv-form' });
    formCol.addEventListener('input', paintPreview); formCol.addEventListener('change', paintPreview); formCol.addEventListener('click', () => setTimeout(paintPreview, 0));
    boxc.append(el('div', { className: 'inv-split' }, formCol, el('div', { className: 'inv-pv' }, pvNote, el('div', { className: 'inv-paper' }, pvFrame))));
    formCol.append(el('div', {},
      el('div', { className: 'fp-note' }, 'Customer'),
      el('div', { className: 'row' }, el('button', { className: 'btn small', onclick: () => pickCustomer(c => { cn.value = c.name || c.number; cp.value = c.number; }) }, 'Choose from chat list')),
      el('div', { className: 'row' }, lbl('Name', cn), lbl('Phone', cp)),
      el('div', { className: 'row' }, lbl('Email', ce), lbl('State code', cs)), lbl('Address', ca),
      cfg.gstEnabled ? lbl('Customer GSTIN', cg) : null,
      el('div', { className: 'fp-note' }, 'Items · desc / qty / rate' + (cfg.gstEnabled ? ' / HSN / GST%' : '')),
      catalog.length ? el('div', { className: 'row' }, lbl('Quick add saved item', quickAdd)) : null, itemsBox,
      el('button', { className: 'btn small', onclick: () => { items.push({ desc: '', qty: 1, price: 0, hsn: '', gst: 18 }); drawItems(); } }, '＋ Add item'),
      el('div', { className: 'row' }, lbl('Discount ₹', discount), lbl('Template', tmpl)), lbl('Notes', notes),
      el('div', { className: 'row' },
        el('button', { className: 'btn ghost', onclick: () => { const r = computeInvoice(); if (r) previewInvoice(r.html); } }, 'Preview'),
        el('button', { className: 'btn', onclick: async () => { const r = computeInvoice(); if (!r) return; const pdf = await ott.renderInvoicePdf(r.html); if (!pdf.ok) return toast('PDF failed', 'err'); el('a', { href: pdf.data, download: r.number + '.pdf' }).click(); toast('PDF downloaded'); afterIssue(r); } }, 'Download PDF'),
        el('button', { className: 'btn primary', onclick: async () => { const r = computeInvoice(); if (!r) return; if (!digits(r.customer.phone)) return toast('Customer phone needed to send', 'err'); const pdf = await ott.renderInvoicePdf(r.html); if (!pdf.ok) return toast('PDF failed', 'err'); const sr = await sendMediaToJidOn(activeId, digits(r.customer.phone) + '@c.us', pdf.data, 'Invoice ' + r.number, r.number + '.pdf'); toast(sr.ok ? 'Invoice sent to ' + r.customer.name : 'Send failed', sr.ok ? 'ok' : 'err'); afterIssue(r); paintPreview(); } }, 'Generate & Send'))));
    drawItems();
    paintPreview();
  }
};

function renderSoon(b, f) {
  b.append(el('div', { className: 'fp-note' }, `“${f.name}” is planned for the next update. Multi-account, Broadcast, Autoreply, Quick Replies, Number Filter, Data Extractor, Link Generator, Direct Message, Translation and Signature are live now.`));
}

// autoreply injection into a webview
function applyAutoreply(accId) {
  const wv = document.querySelector(`webview[data-acc="${accId}"]`); if (!wv || !wv.dataset.injected) return;
  const cfg = store.get(`ott_ar_${accId}`, { on: false, rules: [], fallback: '' });
  const rules = cfg.on ? cfg.rules.filter(r => r.keyword && r.reply).map(r => ({ type: r.type || 'contains', keyword: r.keyword, reply: r.reply })) : [];
  const fallback = cfg.on ? (cfg.fallback || '') : '';
  const js = `${PH_RESOLVER};window.__ott_rules=${JSON.stringify(rules)};window.__ott_fallback=${JSON.stringify(fallback)};
    if(!window.__ott_ar){window.__ott_ar=true;try{WPP.on('chat.new_message',async(m)=>{try{if(window.__ott_lic_locked)return;
      if(!m||m.fromMe)return;const body=((m.body)||'').toLowerCase().trim();let matched=false;
      var ow=window.__ott_optwords||[];if(ow.length&&ow.indexOf(body.replace(/[\\s.!?,;:'"*_~-]+/g,' ').trim())>=0)return;
      var oo=window.__ott_optout||[];if(oo.length){var pn='';try{pn=String((await _ph(m.from))||(m.from&&m.from.server==='c.us'?m.from.user:'')||'').replace(/\\D/g,'').slice(-10);}catch(e){}if(pn.length>=7&&oo.indexOf(pn)>=0)return;}
      for(const r of (window.__ott_rules||[])){const k=(r.keyword||'').toLowerCase().trim();if(!k)continue;let hit=false;
        if(r.type==='exact')hit=body===k;else if(r.type==='startsWith')hit=body.startsWith(k);else if(r.type==='endsWith')hit=body.endsWith(k);else hit=body.includes(k);
        if(hit){if(window.__ott_lic_locked)return;await WPP.chat.sendTextMessage(m.from,r.reply,{});matched=true;break;}}
      if(!matched&&window.__ott_fallback&&!window.__ott_lic_locked){await WPP.chat.sendTextMessage(m.from,window.__ott_fallback,{});}
    }catch(e){}});}catch(e){}}`;
  wv.executeJavaScript(js).then(() => optoutSync()).catch(() => {});
}

// ================= exec/send on a specific account =================
async function waExecOn(accId, expr) { if (licLocked) throw new Error('licence_locked'); const w = document.querySelector(`webview[data-acc="${accId}"]`); if (!w) throw new Error('no account'); return sendExecTracked(accId, expr, () => w.executeJavaScript(expr)); }
async function sendTextOn(accId, number, text, force) {
  if (licLocked) return { ok: false, locked: true };
  if (!force && optoutJid(number)) return OPTOUT_RES;
  const jid = JSON.stringify(digits(number) + '@c.us'); const body = JSON.stringify(spin(withSignature(text)));
  const expr = `(async()=>{try{if(window.__ott_lic_locked)return{ok:false,locked:true};const r=await WPP.chat.sendTextMessage(${jid},${body},{createChat:true,linkPreview:false});${sendResultSnippet()}if(r&&Number(r.ack)<0)return{ok:false,err:'ACK_'+r.ack};return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`;
  try { return await waExecOn(accId, expr); } catch (e) { return { ok: false, err: String(e) }; }
}
async function isConnectedOn(accId) { try { return await waExecOn(accId, "(async()=>{try{return (await WPP.conn.isAuthenticated())===true}catch(e){return false}})()"); } catch { return false; } }

// ================= scheduler (Schedule + Reminder) =================
let schedulerStarted = false;
function startScheduler() {
  if (schedulerStarted) return; schedulerStarted = true;
  setInterval(() => {
    if (licLocked) return;
    const now = Date.now();
    for (const job of store.get('ott_schedule', [])) {
      const due = job.status === 'pending' && new Date(job.when).getTime() <= now;
      const orphan = job.status === 'sending' && !_schedRunning.has(job.id);  // app closed mid-send
      if (due || orphan) { setJobStatus('ott_schedule', job.id, 'sending'); runSchedule(job); }
    }
    for (const r of store.get('ott_reminders', [])) if (r.status === 'pending' && new Date(r.when).getTime() <= now) { setJobStatus('ott_reminders', r.id, 'firing'); fireReminder(r); }
    autopostTick();
    gbTick();
    leadFollowupTick();
    dealTick();
    memberAddTick();
  }, 15000);
}

// ---- Auto Offer Post ----
function hourInTz(tz) {
  try { return parseInt(new Intl.DateTimeFormat('en-US', { timeZone: tz || 'Asia/Kolkata', hour: '2-digit', hour12: false }).format(new Date()), 10) % 24; }
  catch (e) { return new Date().getHours(); }
}
let _autopostBusy = false;
async function autopostTick() {
  const cfg = store.get('ott_offers', null);
  const ready = !!(cfg && cfg.on && (cfg.offers || []).length && (cfg.targets || []).length);
  try { if (ott.keepAwake) ott.keepAwake(ready).catch(() => {}); } catch (_) {}   // a sleeping Mac posts nothing
  if (_autopostBusy) return;
  if (!ready) return;
  const h = hourInTz(cfg.timezone);
  if (h < (cfg.startHour ?? 9) || h >= (cfg.endHour ?? 22)) return;
  const interval = (cfg.intervalMin || 60) * 60000;
  if (cfg.lastPostTs && (Date.now() - cfg.lastPostTs) < interval) return;
  await postOffer(false);
}
async function postOffer(manual) {
  if (licLocked) return;
  const cfg = store.get('ott_offers', null);
  if (!cfg || !(cfg.offers || []).length || !(cfg.targets || []).length) { if (manual) toast('Add an offer and target groups first', 'err'); return; }
  _autopostBusy = true;
  try {
    const idx = (cfg.nextIndex || 0) % cfg.offers.length;
    const offer = cfg.offers[idx];
    const accId = cfg.accId && document.querySelector(`webview[data-acc="${cfg.accId}"]`) ? cfg.accId : activeId;
    let ok = 0, fail = 0; const failed = [], errs = {}, results = []; let stopNote = '';
    const signature = lockSig([offer.text || '', offer.data || '', offer.filename || '', cfg.targets]);
    const resume = offer.lockResume && offer.lockResume.sig === signature && Date.now() - offer.lockResume.ts <= 86400000 ? offer.lockResume.jids : null;
    const targets = resume ? cfg.targets.filter(jid => resume.includes(jid)) : cfg.targets;
    const sentJids = [];
    const gb = gbLoad(); const groups = gb.accId === accId ? gb.groups : {};
    const addFailure = (jid, reason, skipped) => {
      fail++; errs[reason] = (errs[reason] || 0) + 1;
      if (failed.length < 10) failed.push(`${(groups[jid] && groups[jid].name) || jidNumber(jid)} — ${reason}`);
      results.push({ ok: false, skipped: !!skipped });
    };
    for (let ji = 0; ji < targets.length; ji++) {
      const jid = targets[ji];
      if (licLocked) break;
      const g = groups[jid];
      if (g && g.announce && g.admin === false) { addFailure(jid, 'only admins can post', true); continue; }
      const r = offer.data ? await sendMediaToJidOn(accId, jid, offer.data, offer.text, offer.filename) : await sendToJidOn(accId, jid, offer.text);
      if (licLocked && !(r && r.ok)) break;
      if (r && r.locked) break;
      if (r && r.ok) { sentJids.push(jid); ok++; results.push({ ok: true }); }
      else {
        addFailure(jid, (r && r.err) || 'failed', false);
        if (gbShouldStop(results)) {
          const stillConnected = await isConnectedOn(accId);
          if (licLocked) break;
          stopNote = stillConnected ? `stopped after ${gbFailureStreak(results)} failures in a row — ${gbTopReason(errs) || 'failed'}` : 'stopped — WhatsApp disconnected';
          break;
        }
      }
      await sleep(1500);
      if (licLocked) break;
    }
    const remaining = licLocked ? targets.filter(jid => !sentJids.includes(jid)) : [];
    if (remaining.length) {
      const fresh = store.get('ott_offers', null);
      // These offers have no id, so find this one by its content.
      const f = fresh && (fresh.offers || []).find(x => lockSig([x.text || '', x.data || '', x.filename || '', fresh.targets || []]) === signature);
      if (f) {
        if (sentJids.length || resume) f.lockResume = { jids: remaining, ts: Date.now(), sig: signature };
        store.set('ott_offers', fresh);
      }
      return;
    }
    // Re-read: the user may have switched auto-post off or edited offers while this was sending.
    const fresh = store.get('ott_offers', null) || cfg;
    fresh.lastPostTs = Date.now(); fresh.nextIndex = (idx + 1) % Math.max(1, (fresh.offers || []).length);
    (fresh.offers || []).forEach(x => { delete x.lockResume; });
    fresh.logs = [{ ts: Date.now(), text: (offer.text || offer.filename || 'offer').slice(0, 40), kind: sendAttachmentKind(offer.data, offer.filename), ok, fail, manual: !!manual, failed: failed.slice(0, 10), errs, note: stopNote }, ...(fresh.logs || [])].slice(0, 60);
    store.set('ott_offers', fresh);
    if (openFeatureId === 'autopost') refreshPanel('autopost');
    if (stopNote) toast(stopNote, 'err'); else if (manual) toast(`Posted to ${ok}/${cfg.targets.length} groups`);
  } finally { _autopostBusy = false; }
}
async function sendToJidOn(accId, jid, text) {
  if (licLocked) return { ok: false, locked: true };
  if (optoutJid(jid)) return OPTOUT_RES;
  const body = JSON.stringify(spin(text || ''));
  return waExecOnTimed(accId, `(async()=>{try{if(window.__ott_lic_locked)return{ok:false,locked:true};const r=await WPP.chat.sendTextMessage(${JSON.stringify(jid)},${body},{createChat:true,linkPreview:false});${sendResultSnippet()}if(r&&Number(r.ack)<0)return{ok:false,err:'ACK_'+r.ack};return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`);
}
async function sendMediaToJidOn(accId, jid, dataUrl, caption, filename) {
  if (licLocked) return { ok: false, locked: true };
  if (optoutJid(jid)) return OPTOUT_RES;
  const c = JSON.stringify(dataUrl), cap = JSON.stringify(spin(caption || '')), fn = JSON.stringify(filename || 'file');
  return waExecOnTimed(accId, `(async()=>{try{if(window.__ott_lic_locked)return{ok:false,locked:true};const r=await WPP.chat.sendFileMessage(${JSON.stringify(jid)},${c},{type:'auto',caption:${cap},filename:${fn},createChat:true});${sendResultSnippet()}if(r&&Number(r.ack)<0)return{ok:false,err:'ACK_'+r.ack};return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`);
}
async function waExecOnTimed(accId, expr) {
  let timer;
  try {
    return await Promise.race([waExecOn(accId, expr), new Promise((resolve) => { timer = setTimeout(() => resolve({ ok: false, err: 'timed out' }), 60000); })]);
  } catch (e) { return { ok: false, err: String(e) }; } finally { clearTimeout(timer); }
}
function setJobStatus(key, id, status, extra) { const arr = store.get(key, []); const j = arr.find(x => x.id === id); if (j) { j.status = status; if (extra) Object.assign(j, extra); store.set(key, arr); } }
// A scheduled broadcast keeps its place (job.idx) so it can pause, stop at a daily limit
// and carry on later. Older jobs without idx/dailyLimit start at 0 with no limit.
const _schedRunning = new Set();
const _schedSending = new Set();   // jobs with a message going out right now; saving an edit waits for it
// Numbers typed in the edit form, minus those the job got through while the form was open.
function schedUnsent(typed, handled) {
  const skip = new Map();
  for (const n of handled) { const d = digits(n); skip.set(d, (skip.get(d) || 0) + 1); }
  return typed.filter((n) => { const d = digits(n), c = skip.get(d) || 0; if (c) skip.set(d, c - 1); return !c; });
}
// Ready-made gaps between two messages: [label, min seconds, max seconds, max per hour that fits the gap].
const SCHED_GAPS = [['20 min', 1200, 1500, 3], ['30 min', 1800, 2400, 2], ['45 min', 2700, 3600, 2], ['1 hour', 3600, 4500, 1]];
const SCHED_LONG_GAP = 60;   // seconds; from here on the wait is saved in the job, so closing the app cannot cut it short
let _schedRedraw = null;   // set by the open Schedule panel; redraws only its list
function schedRedraw() { try { if (_schedRedraw) _schedRedraw(); refreshRailBadges(); } catch (_) {} }
// Night pause: no sends from 22:00 to 08:00 local time when job.night is on.
const SCHED_NIGHT_FROM = 22, SCHED_NIGHT_TO = 8;
function schedIsNight(t) { const h = new Date(t).getHours(); return h >= SCHED_NIGHT_FROM || h < SCHED_NIGHT_TO; }
function schedMorning() {
  // Next 08:00 (today if before 8, otherwise tomorrow), a few random minutes in.
  const n = new Date(); if (n.getHours() >= SCHED_NIGHT_TO) n.setDate(n.getDate() + 1);
  n.setHours(SCHED_NIGHT_TO, 1 + Math.floor(Math.random() * 15), 0, 0); return n.toISOString();
}
function schedHourKey(t) { const d = new Date(t); return schedDayKey(t) + ' ' + d.getHours(); }
function schedDayKey(t) { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
function schedNextDay(job) {
  // Same clock time as the original schedule, on the next calendar day.
  const base = new Date(job.firstWhen || job.when); const n = new Date(); n.setDate(n.getDate() + 1);
  n.setHours(base.getHours(), base.getMinutes(), 0, 0);
  if (job.night && schedIsNight(n)) n.setHours(SCHED_NIGHT_TO, 1 + Math.floor(Math.random() * 15), 0, 0);
  return n.toISOString();
}
function schedPatch(id, patch) { const arr = store.get('ott_schedule', []); const j = arr.find(x => x.id === id); if (!j) return null; Object.assign(j, patch); store.set('ott_schedule', arr); return j; }
async function runSchedule(job) {
  if (_schedRunning.has(job.id)) return;
  _schedRunning.add(job.id);
  try {
    const connected = await isConnectedOn(job.accId);
    if (licLocked) return;
    if (!connected) {
      const j = store.get('ott_schedule', []).find(x => x.id === job.id);
      if (!j || j.status !== 'sending') return;   // paused or cancelled meanwhile
      if (j.idx || j.prevSent) {
        // Part-way through: WhatsApp may still be loading after an app start, so try again instead of giving up.
        const note = 'WhatsApp not connected — trying again every 2 minutes';
        if (j.note !== note) toast(`Schedule is waiting: ${j.accName || 'account'} is not connected`, 'err');
        schedPatch(j.id, { status: 'pending', when: new Date(Date.now() + 120000).toISOString(), firstWhen: j.firstWhen || j.when, note });
        schedRedraw(); return;
      }
      schedPatch(job.id, { status: 'failed', note: 'account not linked' }); toast(`Scheduled broadcast failed: ${job.accName} not linked`, 'err'); schedRedraw(); return;
    }
    // Remember the original clock time once, so hourly shifts of `when` do not move the next-day start.
    { const j0 = store.get('ott_schedule', []).find(x => x.id === job.id); if (j0) schedPatch(j0.id, { firstWhen: j0.firstWhen || j0.when, note: '' }); }
    schedRedraw();
    for (;;) {
      if (licLocked) break;
      const j = store.get('ott_schedule', []).find(x => x.id === job.id);
      if (!j || j.status !== 'sending') break;                   // paused, edited or cancelled
      const idx = j.idx || 0;
      if (idx >= j.numbers.length) {
        schedPatch(j.id, { status: 'sent', note: '' });
        toast(`Scheduled broadcast sent: ${j.ok || 0}/${j.numbers.length + (j.prevSent || 0)}`); break;
      }
      if (j.night && schedIsNight(Date.now())) {
        const m = schedMorning();
        schedPatch(j.id, { status: 'pending', when: m, note: 'night pause — continues ' + new Date(m).toLocaleString() });
        break;
      }
      const today = schedDayKey(Date.now());
      const dayCount = j.dayKey === today ? (j.dayCount || 0) : 0;
      if (j.dailyLimit > 0 && dayCount >= j.dailyLimit) {
        const next = schedNextDay(j);
        schedPatch(j.id, { status: 'pending', when: next, dayKey: today, dayCount, note: `daily limit ${j.dailyLimit} reached` });
        toast(`Daily limit reached — the rest goes out ${new Date(next).toLocaleString()}`); break;
      }
      const hour = schedHourKey(Date.now());
      const hourCount = j.hourKey === hour ? (j.hourCount || 0) : 0;
      if (j.hourlyLimit > 0 && hourCount >= j.hourlyLimit) {
        // Next clock hour, a few random minutes in, so sends do not land on the same minute every hour.
        const n = new Date(); n.setHours(n.getHours() + 1, 1 + Math.floor(Math.random() * 15), 0, 0);
        schedPatch(j.id, { status: 'pending', when: n.toISOString(), hourKey: hour, hourCount, dayKey: today, dayCount, note: `hourly limit ${j.hourlyLimit} reached` });
        break;
      }
      if (optoutHas(j.numbers[idx])) {
        // Opted out: skip without a send, without a delay and without using up the limits.
        schedPatch(j.id, { idx: idx + 1, skipped: (j.skipped || 0) + 1 }); schedRedraw(); continue;
      }
      let r; _schedSending.add(j.id);
      try { r = await sendTextOn(j.accId, j.numbers[idx], j.optNote ? j.message + '\n\n' + j.optNote : j.message); }
      finally { _schedSending.delete(j.id); }
      if (licLocked && !(r && r.ok)) break;
      if (r && r.locked) break;
      const cur = store.get('ott_schedule', []).find(x => x.id === job.id);
      if (!cur) break;
      // Count the send even if the user paused meanwhile; the pause applies before the next number.
      const streak = r.ok ? 0 : (cur.failStreak || 0) + 1;
      schedPatch(cur.id, { idx: idx + 1, ok: (cur.ok || 0) + (r.ok ? 1 : 0), fail: (cur.fail || 0) + (r.ok ? 0 : 1), failStreak: streak, dayKey: today, dayCount: dayCount + 1, hourKey: hour, hourCount: hourCount + 1 });
      if (licLocked) break;
      // Several failures in a row usually mean the account is restricted or logged out, or the
      // list is bad. Stop before it gets worse; the user checks and presses Resume.
      if (cur.stopAfter > 0 && streak >= cur.stopAfter) {
        const why = `auto-paused: ${streak} failed in a row` + (r.err ? ` (${String(r.err).slice(0, 60)})` : '') + ' — check the account and the numbers, then Resume';
        schedPatch(cur.id, { status: 'paused', note: why }); schedRedraw();
        toast(`Schedule paused: ${streak} messages failed in a row`, 'err');
        try { new Notification(BRAND.name + ' · Schedule paused', { body: `${streak} messages failed in a row on ${cur.accName || 'this account'}. Check WhatsApp, then press Resume.` }); } catch (_) {}
        break;
      }
      const gap = cur.delayMin + Math.random() * Math.max(0, cur.delayMax - cur.delayMin);
      if (idx + 1 < cur.numbers.length && gap >= SCHED_LONG_GAP) {
        // Also moved when paused meanwhile, so Resume keeps the gap too.
        const next = new Date(Date.now() + gap * 1000);
        schedPatch(cur.id, { when: next.toISOString(), ...(cur.status === 'sending' ? { status: 'pending', note: 'next message at ' + next.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) } : {}) });
        break;
      }
      schedRedraw();
      if (idx + 1 < cur.numbers.length) { await sleep(gap * 1000); if (licLocked) break; }
    }
  } finally { _schedRunning.delete(job.id); schedRedraw(); }
}
async function fireReminder(r) {
  if (licLocked) { setJobStatus('ott_reminders', r.id, 'pending'); return { locked: true }; }
  // Optional WhatsApp send is still supported, but a reminder is now primarily an alarm.
  if (r.number) {
    const connected = await isConnectedOn(r.accId);
    if (licLocked) { setJobStatus('ott_reminders', r.id, 'pending'); return { locked: true }; }
    if (connected) {
    const sent = await sendTextOn(r.accId, r.number, r.text);
    if ((sent && sent.locked) || (licLocked && !(sent && sent.ok))) { setJobStatus('ott_reminders', r.id, 'pending'); return { locked: true }; }
    }
  }
  try { new Notification(BRAND.name + ' · Reminder', { body: r.title || r.text }); } catch (_) {}
  showAlarm(r);
  if (r.repeat === 'daily') {
    // Roll forward to the same clock time tomorrow rather than marking it done.
    const next = new Date(r.when); next.setDate(next.getDate() + 1);
    const rs = store.get('ott_reminders', []); const it = rs.find((x) => x.id === r.id);
    if (it) { it.when = next.toISOString(); it.status = 'pending'; store.set('ott_reminders', rs); }
  } else {
    setJobStatus('ott_reminders', r.id, 'done');
  }
  refreshPanel('reminder');
}

// ---- Alarm: looping chime + a modal the user must acknowledge ----
let _alarmAudio = null;
function startChime() {
  stopChime();
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    // Two-tone bell, synthesised so there is no audio asset to ship.
    const beat = (t0, f) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.45, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
      o.connect(g); g.connect(ctx.destination); o.start(t0); o.stop(t0 + 0.5);
    };
    const loop = () => { const n = ctx.currentTime; beat(n, 880); beat(n + 0.28, 1174.7); };
    loop();
    _alarmAudio = { ctx, iv: setInterval(loop, 1600) };
  } catch (_) { _alarmAudio = null; }
}
function stopChime() {
  if (!_alarmAudio) return;
  try { clearInterval(_alarmAudio.iv); _alarmAudio.ctx.close(); } catch (_) {}
  _alarmAudio = null;
}

function showAlarm(r) {
  const when = new Date(r.when);
  const hhmm = when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (r.sound !== false) startChime();

  const close = () => { stopChime(); scrim.remove(); };
  const snooze = (mins) => {
    const rs = store.get('ott_reminders', []);
    const it = rs.find((x) => x.id === r.id);
    const next = new Date(Date.now() + mins * 60000).toISOString();
    if (it) { it.when = next; it.status = 'pending'; }
    else rs.push(Object.assign({}, r, { when: next, status: 'pending' }));
    store.set('ott_reminders', rs);
    close(); refreshPanel('reminder'); toast('Snoozed ' + mins + ' min');
  };

  const card = el('div', { className: 'alarm-card' },
    el('div', { className: 'alarm-ring' }, el('span', {}, '\u23F0')),
    el('div', { className: 'alarm-time' }, hhmm),
    el('div', { className: 'alarm-date' }, when.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' })),
    r.title ? el('h2', { className: 'alarm-title' }, r.title) : null,
    r.text ? el('div', { className: 'alarm-note' }, r.text) : null,
    r.number ? el('div', { className: 'alarm-sent' }, 'Also sent on WhatsApp to ' + r.number) : null,
    el('div', { className: 'alarm-snooze' },
      el('span', { className: 'muted', style: { fontSize: '12px', alignSelf: 'center' } }, 'Snooze'),
      el('button', { className: 'btn small', onclick: () => snooze(5) }, '5 min'),
      el('button', { className: 'btn small', onclick: () => snooze(10) }, '10 min'),
      el('button', { className: 'btn small', onclick: () => snooze(30) }, '30 min')),
    el('button', { className: 'btn primary block', onclick: close }, 'Dismiss'));

  const scrim = el('div', { className: 'alarm-scrim' }, card);
  document.body.append(scrim);
  // Never let a ringing alarm run forever if nobody is at the machine.
  setTimeout(stopChime, 120000);
}
function refreshPanel(id) { if (openFeatureId === id) { const f = FEATURES.find(x => x.id === id); if (f) openFeature(f); } }

// ================= Group Guard injection =================
function applyGuard(accId) {
  const wv = document.querySelector(`webview[data-acc="${accId}"]`); if (!wv || !wv.dataset.injected) return;
  const cfg = store.get(`ott_guard_${accId}`, { on: false, groups: {} });
  const conf = cfg.on ? { on: true, groups: cfg.groups || {} } : { on: false, groups: {} };
  const js = `window.__ott_guard=${JSON.stringify(conf)};
    /* Same race as the lead/AI hook: claiming the flag before WPP.on succeeds meant that if
       wa-js was not ready yet - the normal case this soon after injection - Group Guard
       silently never watched anything, with nothing anywhere to say so. */
    window.__ott_gw=window.__ott_gw||{};
    function _ghook(){
      if(window.__ott_guard_init)return true;
      try{ if(typeof WPP==='undefined'||typeof WPP.on!=='function')return false;
        if(!WPP.isReady)return false;   /* same premature-attach trap as the AI listener */
        WPP.on('chat.new_message',_gOnMsg); window.__ott_guard_init=true; return true;
      }catch(e){return false;}
    }
    function _gOnMsg(m){(async(m)=>{try{if(window.__ott_lic_locked)return;
      const g=window.__ott_guard; if(!g||!g.on||!m||m.fromMe)return;
      const chatId=m.from&&(m.from._serialized||m.from); if(!chatId||!String(chatId).endsWith('@g.us'))return;
      const cfg=(g.groups||{})[chatId]; if(!cfg)return;
      const body=(m.body||''); const low=body.toLowerCase();
      const hasLink=/(https?:\\/\\/|www\\.|wa\\.me|t\\.me|chat\\.whatsapp\\.com|bit\\.ly)/i.test(body);
      const hasBanned=(cfg.banned||[]).some(w=>w&&low.includes(String(w).toLowerCase()));
      if((cfg.deleteLinks&&hasLink)||hasBanned){
        try{await WPP.chat.deleteMessage(chatId,[m.id&&(m.id._serialized||m.id)],true,true)}catch(e){}
        if(window.__ott_lic_locked)return;
        if(cfg.warn){const s=m.author&&(m.author._serialized||m.author); if(s){window.__ott_gw[chatId]=window.__ott_gw[chatId]||{};const c=(window.__ott_gw[chatId][s]||0)+1;window.__ott_gw[chatId][s]=c; if(c>=(cfg.max||3)&&!window.__ott_lic_locked){try{await WPP.group.removeParticipants(chatId,[s])}catch(e){}}}}
      }
    }catch(e){}})(m);}
    if(!_ghook()){var _gt=setInterval(function(){if(_ghook())clearInterval(_gt);},1000);}`;
  wv.executeJavaScript(js).catch(() => {});
}

// ================= Schedule feature =================
RENDER.schedule = (b) => {
  const acc = accounts.find(a => a.id === activeId);
  const numbers = el('textarea', { placeholder: 'One number per line', style: { minHeight: '120px', fontFamily: 'JetBrains Mono, monospace' } });
  const msg = el('textarea', { placeholder: 'Message · {a|b} spin, signature auto-appended' });
  const when = el('input', { type: 'datetime-local' });
  const dMin = el('input', { type: 'number', min: '1', oninput: () => markGap() }); const dMax = el('input', { type: 'number', min: '1', oninput: () => markGap() });
  // Safe defaults for a WhatsApp account: a 20-minute gap, 35 per day. 0 turns a limit off.
  const limit = el('input', { type: 'number', value: '35', min: '0', placeholder: '0 = no limit' });
  const hourly = el('input', { type: 'number', min: '0', placeholder: '0 = no limit' });
  const gapBtns = SCHED_GAPS.map((g) => el('button', { type: 'button', className: 'btn small ghost', onclick: () => pickGap(g) }, g[0]));
  const markGap = () => SCHED_GAPS.forEach((g, i) => { const on = +dMin.value === g[1] && +dMax.value === g[2]; gapBtns[i].className = 'btn small ' + (on ? 'primary' : 'ghost'); gapBtns[i].ariaPressed = String(on); });
  const pickGap = (g) => { dMin.value = String(g[1]); dMax.value = String(g[2]); hourly.value = String(g[3]); markGap(); };
  pickGap(SCHED_GAPS[0]);
  const stopAfter = el('input', { type: 'number', value: '3', min: '0', placeholder: '0 = off' });
  const night = chk(true);
  // Opt-out line added under the message, so people know how to stop it (STOP is handled by the STOP Opt-out tool).
  const OPT_DEF = 'Reply STOP to stop these messages.';
  const optOn = chk(true);
  const optTxt = el('input', { value: OPT_DEF, maxLength: 120 });
  optOn.onchange = () => { optTxt.disabled = !optOn.checked; };
  // Arrived from the in-chat widget: prefill the customer so only the message is left to write.
  if (pendingChatAction && pendingChatAction.op === 'later') {
    numbers.value = pendingChatAction.number;
    setTimeout(() => msg.focus(), 0);
    pendingChatAction = null;
  }
  let editId = null;   // id of the job being edited, or null when creating
  let editIdx = 0, editWhen = '';   // where the job stood, and its time, when the form was opened
  const localInput = (iso) => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const title = el('div', { className: 'muted', style: { fontSize: '12px', fontWeight: '600', display: 'none' } });
  const cancelEdit = el('button', { className: 'btn ghost', style: { display: 'none' }, onclick: () => resetForm() }, 'Cancel edit');
  const saveBtn = el('button', { className: 'btn primary', onclick: () => save() }, 'Schedule broadcast');
  const resetForm = () => {
    editId = null; numbers.value = msg.value = when.value = ''; pickGap(SCHED_GAPS[0]); limit.value = '35'; stopAfter.value = '3'; night.checked = true; optOn.checked = true; optTxt.value = OPT_DEF; optTxt.disabled = false;
    saveBtn.textContent = 'Schedule broadcast'; cancelEdit.style.display = 'none'; title.style.display = 'none';
  };
  const startEdit = (j) => {
    // A running job must be paused first so the send loop and the edit cannot race.
    if (j.status === 'sending') return toast('Pause it first, then edit', 'err');
    editId = j.id; editIdx = j.idx || 0; editWhen = localInput(j.when);
    numbers.value = j.numbers.slice(j.idx || 0).join('\n');   // only the numbers not sent yet
    msg.value = j.message; when.value = editWhen;
    stopAfter.value = String(j.stopAfter || 0); dMin.value = String(j.delayMin); dMax.value = String(j.delayMax); limit.value = String(j.dailyLimit || 0); hourly.value = String(j.hourlyLimit || 0); night.checked = !!j.night; markGap();
    optOn.checked = !!j.optNote; optTxt.value = j.optNote || OPT_DEF; optTxt.disabled = !optOn.checked;
    title.textContent = (j.idx ? `Editing — ${j.idx} already sent, ${j.numbers.length - j.idx} left` : 'Editing scheduled broadcast');
    title.style.display = ''; saveBtn.textContent = 'Save changes'; cancelEdit.style.display = '';
    b.scrollTop = 0; msg.focus();
  };
  const save = () => {
    const nums = numbers.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (!nums.length) return toast('Add numbers', 'err'); if (!msg.value.trim()) return toast('Write a message', 'err');
    if (!when.value) return toast('Pick a date & time', 'err'); const t = new Date(when.value).getTime();
    if (isNaN(t)) return toast('Pick a valid time', 'err');
    const dmin = Math.max(1, +dMin.value || 4), dmax = Math.max(dmin, +dMax.value || 9), lim = Math.max(0, Math.floor(+limit.value || 0)), sa = Math.max(0, Math.floor(+stopAfter.value || 0)), hlim = Math.max(0, Math.floor(+hourly.value || 0));
    const optNote = optOn.checked ? optTxt.value.trim() : '';
    const jobs = store.get('ott_schedule', []);
    if (editId) {
      const j = jobs.find(x => x.id === editId);
      if (!j) { resetForm(); draw(); return toast('That schedule no longer exists', 'err'); }
      if (j.status === 'sending') return toast('It started sending — pause it first', 'err');
      if (_schedSending.has(j.id)) return toast('A message is going out right now — try again in a few seconds', 'err');
      // The schedule may have sent more while the form was open. Those people must not get it twice.
      const handled = j.numbers.slice(editIdx, j.idx || 0), left = schedUnsent(nums, handled);
      if (!left.length) return toast('Everyone on this list already got the message', 'err');
      // An untouched time keeps the job's own next run, which may have moved on since the form was opened.
      const at = when.value === editWhen ? { when: j.when, firstWhen: j.firstWhen || j.when } : { when: new Date(t).toISOString(), firstWhen: new Date(t).toISOString() };
      const dup = nums.length - left.length;
      // Already-sent numbers are folded into prevSent so the list holds only what is left.
      Object.assign(j, { prevSent: (j.prevSent || 0) + (j.idx || 0), numbers: left, idx: 0, message: msg.value.trim(), ...at, delayMin: dmin, delayMax: dmax, dailyLimit: lim, hourlyLimit: hlim, stopAfter: sa, failStreak: 0, night: night.checked, optNote, note: '' });
      if (j.status !== 'paused') j.status = 'pending';
      store.set('ott_schedule', jobs); resetForm(); draw(); schedRedraw();
      return toast((new Date(j.when).getTime() <= Date.now() && j.status === 'pending' ? 'Saved — sending starts in a few seconds' : 'Changes saved') + (dup ? ` · ${dup} already sent while you were editing, not repeated` : ''));
    }
    if (t <= Date.now()) return toast('Pick a future time', 'err');
    jobs.push({ id: 's' + Date.now(), accId: activeId, accName: acc ? acc.name : '', numbers: nums, message: msg.value.trim(), when: new Date(t).toISOString(), firstWhen: new Date(t).toISOString(), delayMin: dmin, delayMax: dmax, dailyLimit: lim, hourlyLimit: hlim, stopAfter: sa, failStreak: 0, night: night.checked, optNote, idx: 0, status: 'pending', ok: null });
    store.set('ott_schedule', jobs); resetForm(); draw(); schedRedraw(); toast('Broadcast scheduled');
  };
  const list = el('div', { className: 'rules' });
  const draw = () => {
    list.innerHTML = ''; const jobs = store.get('ott_schedule', []).filter(j => j.accId === activeId).reverse();
    if (!jobs.length) list.append(emptyState('Nothing scheduled', 'Write a message once and let it go out later — even while you are busy.',
      [['Follow-up', 'Hi! Just following up on your enquiry. Shall I share the details?'], ['Festival offer', '🎉 Festival offer: flat 10% off this week only. Reply YES to book.'], ['Payment reminder', 'Gentle reminder: your payment is due. Please ignore if already paid. Thank you!']]
        .map(([n, t]) => el('button', { type: 'button', className: 'btn small', onclick: () => { msg.value = t; numbers.focus(); toast('Template filled — add numbers and a time'); } }, '＋ ' + n))));
    jobs.forEach(j => {
      const total = j.numbers.length + (j.prevSent || 0), done = (j.idx || 0) + (j.prevSent || 0);
      const today = j.dayKey === schedDayKey(Date.now()) ? (j.dayCount || 0) : 0;
      const bits = [`${total} recipients`, j.status];
      if (done) bits.push(`${done}/${total} done${j.ok != null ? ` · ${j.ok} sent` : ''}`); else if (j.ok != null) bits.push(`${j.ok} sent`);
      if (j.delayMin >= SCHED_LONG_GAP) bits.push(`gap ${Math.round(j.delayMin / 60)}–${Math.round(j.delayMax / 60)} min`);
      if (j.hourlyLimit > 0) bits.push(`max ${j.hourlyLimit}/hour`);
      if (j.night) bits.push('no sends 10 PM–8 AM');
      if (j.stopAfter > 0) bits.push(`auto-pause after ${j.stopAfter} fails`);
      if (j.optNote) bits.push('STOP line on');
      if (j.skipped) bits.push(`${j.skipped} opted out, skipped`);
      if (j.dailyLimit > 0) bits.push(`max ${j.dailyLimit}/day · today ${today}`);
      if (j.note) bits.push(j.note);
      const btn = (label, fn, cls) => el('button', { className: 'btn small ' + (cls || 'ghost'), onclick: fn }, label);
      const acts = [];
      if (j.status === 'pending' || j.status === 'sending') acts.push(btn('Pause', () => { schedPatch(j.id, { status: 'paused' }); draw(); toast(j.status === 'sending' ? 'Pausing after the current message' : 'Paused'); }));
      if (j.status === 'paused' || (j.status === 'failed' && (j.idx || 0) < j.numbers.length)) acts.push(btn('Resume', () => {
        schedPatch(j.id, { status: 'pending', note: '', failStreak: 0 }); draw();
        toast(new Date(j.when).getTime() <= Date.now() ? 'Resumed — sending starts in a few seconds' : 'Resumed — sends at ' + new Date(j.when).toLocaleString());
      }, ''));
      if (j.status === 'pending' || j.status === 'paused' || j.status === 'failed') acts.push(btn('Edit', () => startEdit(j)));
      acts.push(btn(j.status === 'sent' ? 'Remove' : 'Cancel', async () => {
        if (j.status !== 'sent' && j.status !== 'failed' && !(await confirmModal('Cancel this schedule?', 'Numbers not sent yet will not get the message.', 'Cancel schedule'))) return;
        store.set('ott_schedule', store.get('ott_schedule', []).filter(x => x.id !== j.id)); if (editId === j.id) resetForm(); draw(); schedRedraw();
      }));
      list.append(el('div', { className: 'qr-item' },
        el('div', { className: 'txt' }, el('b', {}, new Date(j.when).toLocaleString()),
          el('div', { className: 'muted', style: { fontSize: '12px' } }, bits.join(' · '))),
        ...acts));
    });
  };
  _schedRedraw = () => { if (list.isConnected) draw(); else _schedRedraw = null; };
  b.append(el('div', { className: 'fp-note' }, 'Schedules a broadcast on THIS account. Fires only while the app stays open. Pause any time. Hourly and daily limits spread the sends out to keep the account safe.'),
    title,
    lbl('Numbers', numbers), el('div', { className: 'row' }, importBtn(numbers)), lbl('Message', msg),
    el('div', { className: 'row' }, lbl('Send at', when)),
    el('div', { className: 'muted', style: { fontSize: '12px' } }, 'Gap between two messages — tap one, the rest is set for you'),
    el('div', { className: 'row', role: 'group', ariaLabel: 'Gap between two messages' }, ...gapBtns),
    el('div', { className: 'row' }, lbl('Gap min (seconds)', dMin), lbl('Gap max (seconds)', dMax)),
    el('div', { className: 'row' }, lbl('Max per hour', hourly), lbl('Max per day', limit), lbl('Pause after fails in a row', stopAfter)),
    el('div', { className: 'muted', style: { fontSize: '11.5px', marginTop: '-4px' } }, 'Safe for the account: a gap of 20 minutes or more, 30–40 per day. When a limit is hit, the rest waits for the next hour or the next day. If messages keep failing (3 in a row by default), the schedule pauses itself so you can check. 0 = off.'),
    chkRow(night, 'Pause at night (10 PM – 8 AM) — the rest continues in the morning'),
    chkRow(optOn, 'Add an opt-out line at the end of the message'),
    optTxt,
    el('div', { className: 'muted', style: { fontSize: '11.5px', marginTop: '-4px' } }, 'Whoever replies STOP goes on the opt-out list and is skipped automatically. See Tools → STOP Opt-out.'),
    el('div', { className: 'row' }, saveBtn, cancelEdit),
    el('div', { style: { borderTop: '1px solid var(--line)', margin: '4px 0' } }), list);
  draw();
};

// ================= STOP opt-out =================
RENDER.optout = (b) => {
  const c = optoutCfg();
  const on = chk(c.on), reply = chk(c.reply), block = chk(!!c.block);
  const words = el('input', { value: c.words });
  const replyText = el('textarea', { style: { minHeight: '60px' } }); replyText.value = c.replyText;
  const startText = el('textarea', { style: { minHeight: '48px' } }); startText.value = c.startText;
  const addNum = el('input', { placeholder: 'Add a number by hand, e.g. 9198xxxxxxxx' });
  const search = el('input', { placeholder: 'Search number or name' });
  const list = el('div', { className: 'rules' });
  const save = () => {
    const cur = optoutCfg();
    store.set(OPTOUT_KEY, Object.assign(cur, { on: on.checked, reply: reply.checked, block: block.checked, words: words.value.trim() || OPTOUT_DEF.words, replyText: replyText.value.trim(), startText: startText.value.trim() }));
    optoutSync(); toast('Opt-out settings saved');
  };
  const draw = () => {
    list.innerHTML = '';
    const q = search.value.trim().toLowerCase();
    const rows = optoutCfg().list.slice().reverse().filter(x => !q || x.number.includes(digits(q) || '\u0000') || (x.name || '').toLowerCase().includes(q));
    const total = optoutCfg().list.length;
    list.append(el('div', { className: 'muted', style: { fontSize: '12px' } }, `${total} number${total === 1 ? '' : 's'} opted out`));
    if (!total) { list.append(el('div', { className: 'muted empty-state' }, 'Nobody has opted out yet.')); return; }
    rows.slice(0, 300).forEach(x => list.append(el('div', { className: 'qr-item' },
      el('div', { className: 'txt' }, el('b', {}, '+' + x.number + (x.name ? ' · ' + x.name : '')),
        el('div', { className: 'muted', style: { fontSize: '12px' } }, (x.word === 'manual' ? 'added by hand' : 'replied "' + x.word + '"') + (x.blocked ? ' · blocked' : '') + ' · ' + new Date(x.ts).toLocaleString())),
      el('button', { className: 'btn small ghost', onclick: async () => {
        if (!(await confirmModal('Remove from opt-out list?', '+' + x.number + ' will get Schedule, Broadcast and follow-up messages again.', 'Remove'))) return;
        optoutRemove(x.number); draw();
      } }, 'Remove'))));
    if (rows.length > 300) list.append(el('div', { className: 'muted', style: { fontSize: '12px' } }, `Showing 300 of ${rows.length} — search to find others.`));
  };
  search.oninput = draw;
  b.append(
    el('div', { className: 'fp-note' }, 'When a customer replies STOP (or any word below), their number is added here and this app never messages it again — on every WhatsApp account in this app. If they reply START, they are removed. Only the exact word counts — "stop" inside a longer message does not.'),
    chkRow(on, 'Watch replies for STOP words'),
    lbl('STOP words (comma separated)', words),
    chkRow(reply, 'Send a confirmation reply'),
    lbl('Reply after STOP', replyText), lbl('Reply after START', startText),
    chkRow(block, 'Also block them on WhatsApp (off by default)'),
    el('div', { className: 'muted', style: { fontSize: '11.5px', marginTop: '-4px' } }, 'Without blocking, the number is still never messaged by this app — Schedule, Broadcast, follow-ups, Direct Message, Deals and the Autoreply BOT all skip it, on every account. Blocking also stops their messages reaching you, and they cannot send START. Removing a number here unblocks it again.'),
    el('div', { className: 'row' }, el('button', { className: 'btn primary', onclick: save }, 'Save settings')),
    el('div', { style: { borderTop: '1px solid var(--line)', margin: '4px 0' } }),
    el('div', { className: 'row' }, addNum, el('button', { className: 'btn', onclick: () => {
      const n = digits(addNum.value); if (n.length < 7) return toast('Enter a full number', 'err');
      if (!optoutAdd(n, 'manual', activeId)) return toast('Already on the list');
      addNum.value = ''; draw(); toast('Added to the opt-out list');
    } }, 'Add')),
    search, list);
  draw();
};

// ================= Reminder feature =================
RENDER.reminder = (b) => {
  const title = el('input', { placeholder: 'e.g. Call Ravi about the renewal', maxLength: 60 });
  const text = el('textarea', { placeholder: 'Notes shown on the alarm popup' });
  const when = el('input', { type: 'datetime-local' });
  const repeat = el('select');
  [['once', 'Once'], ['daily', 'Every day at this time']].forEach(([v, n]) => repeat.append(el('option', { value: v }, n)));
  const number = el('input', { placeholder: 'Optional - also WhatsApp this number' });
  // Arrived from the in-chat widget: name the customer and fill their number.
  if (pendingChatAction && pendingChatAction.op === 'remind') {
    title.value = 'Follow up · ' + pendingChatAction.name;
    number.value = pendingChatAction.number;
    setTimeout(() => text.focus(), 0);
    pendingChatAction = null;
  }
  const sound = chk(true);
  const list = el('div', { className: 'rules' });

  const draw = () => {
    list.innerHTML = '';
    const rs = store.get('ott_reminders', []).filter((r) => r.accId === activeId)
      .sort((a, c) => new Date(a.when) - new Date(c.when));
    if (!rs.length) { list.append(el('div', { className: 'muted empty-state' }, 'No reminders yet.')); return; }
    rs.forEach((r) => {
      const due = new Date(r.when);
      const late = r.status === 'pending' && due < new Date();
      list.append(el('div', { className: 'qr-item' },
        el('div', { className: 'txt' },
          el('b', {}, r.title || (r.text || '').slice(0, 40) || 'Reminder'),
          el('div', { className: 'muted', style: { fontSize: '12px' } },
            due.toLocaleString()
            + (r.repeat === 'daily' ? '  . daily' : '')
            + (r.number ? '  . WhatsApp ' + r.number : '')
            + '  . ' + (late ? 'overdue' : r.status))),
        el('button', { className: 'btn small', onclick: () => showAlarm(r) }, 'Preview'),
        el('button', { className: 'btn small ghost', onclick: () => {
          store.set('ott_reminders', store.get('ott_reminders', []).filter((x) => x.id !== r.id)); draw();
        } }, r.status === 'pending' ? 'Cancel' : 'Remove')));
    });
  };

  b.append(
    el('div', { className: 'fp-note' }, 'A task reminder rings inside ' + BRAND.name + ' at the set time and shows your note, like an alarm. It can optionally WhatsApp someone too. Reminders fire while the app is open.'),
    lbl('Task', title), lbl('Note', text),
    el('div', { className: 'row' }, lbl('Remind at', when), lbl('Repeat', repeat)),
    lbl('WhatsApp number (optional)', number),
    chkRow(sound, 'Play alarm sound'),
    el('button', { className: 'btn primary', onclick: () => {
      if (!title.value.trim() && !text.value.trim()) return toast('Add a task or note', 'err');
      if (!when.value) return toast('Pick a time', 'err');
      const ts = new Date(when.value).getTime();
      if (isNaN(ts) || ts <= Date.now()) return toast('Pick a future time', 'err');
      const rs = store.get('ott_reminders', []);
      rs.push({ id: 'r' + Date.now(), accId: activeId, title: title.value.trim(), text: text.value.trim(),
        number: digits(number.value), when: new Date(ts).toISOString(), repeat: repeat.value,
        sound: sound.checked, status: 'pending' });
      store.set('ott_reminders', rs);
      title.value = text.value = number.value = ''; draw(); toast('Reminder set');
      try { if (Notification.permission === 'default') Notification.requestPermission(); } catch (_) {}
    } }, 'Set reminder'),
    el('div', { style: { borderTop: '1px solid var(--line)', margin: '6px 0' } }), list);
  draw();
};

// ================= Group Utilities =================
async function loadGroupsInto(sel) {
  if (!(await isConnected())) { toast('WhatsApp not linked', 'err'); return 0; }
  const gs = await waExec("(async()=>{try{const g=await window.__ottListGroups();return g.map(x=>({id:x.id&&x.id._serialized,name:(x.groupMetadata&&x.groupMetadata.subject)||x.name||x.formattedTitle||x.id._serialized}))}catch(e){return[]}})()").catch(() => []);
  sel.innerHTML = ''; if (!gs.length) { sel.append(el('option', {}, 'No groups')); return 0; }
  gs.forEach(g => sel.append(el('option', { value: g.id }, g.name))); return gs.length;
}
RENDER.grouputils = (b) => {
  const mode = el('select');
  [['manage', 'Manage / Message'], ['joiner', 'Group Joiner'], ['destroyer', 'Group Destroyer']].forEach(([v, n]) => mode.append(el('option', { value: v }, n)));
  const box = el('div', { className: 'fp-stack' });
  mode.onchange = () => render();
  b.append(el('div', { className: 'fp-note' }, 'Group tools for THIS account. Admin actions require the right permissions.'), segOf(mode), box);
  render();

  function render() {
    box.innerHTML = '';
    if (mode.value === 'manage') manage();
    else if (mode.value === 'joiner') joiner();
    else destroyer();
  }

  function manage() {
    let picker = null, groups = [];
    const msg = el('textarea', { placeholder: 'Message to send to every selected group' });
    const att = attachControl('*'); att.node.style.display = 'flex';
    const gap = el('input', { type: 'number', value: '6', min: '1', style: { maxWidth: '90px' } });
    const holder = el('div', {});
    const out = el('div', { className: 'log' });
    const bar = el('div', { className: 'progress', style: { display: 'none' } });
    const barI = el('div', { className: 'bar' }); bar.append(barI);

    const load = async () => {
      if (!(await isConnected())) return toast('WhatsApp not linked', 'err');
      holder.innerHTML = '<div class="muted">Loading groups…</div>';
      groups = await waExec("(async()=>{try{const g=await window.__ottListGroups();return g.map(x=>({jid:x.id&&x.id._serialized,name:(x.groupMetadata&&x.groupMetadata.subject)||x.name||x.formattedTitle||''}))}catch(e){return[]}})()").catch(() => []);
      holder.innerHTML = '';
      if (!groups.length) { holder.append(el('div', { className: 'muted empty-state' }, 'No groups found.')); return; }
      picker = checkList(groups);
      holder.append(picker.node);
      toast(groups.length + ' groups loaded');
    };

    box.append(
      el('div', { className: 'row' },
        el('button', { className: 'btn', onclick: load }, 'Load groups'),
        el('button', { className: 'btn', onclick: async () => {
          const sel = picker ? picker.selected() : [];
          if (sel.length !== 1) return toast('Select exactly one group for an invite link', 'err');
          const code = await waExec(`(async()=>{try{return await WPP.group.getInviteCode(${JSON.stringify(sel[0].jid)})}catch(e){return ''}})()`).catch(() => '');
          if (code) { const link = 'https://chat.whatsapp.com/' + code; navigator.clipboard.writeText(link); line(out, 'Invite: ' + link, 'ok'); toast('Invite link copied'); }
          else toast('Need admin, or failed', 'err');
        } }, 'Get invite link')),
      lbl('Groups', holder),
      lbl('Message', msg), quickInsert(msg), att.node,
      el('div', { className: 'row' }, lbl('Delay between groups (seconds)', gap)),
      el('div', { className: 'row' },
        el('button', { className: 'btn primary', onclick: async () => {
          const sel = picker ? picker.selected() : [];
          const file = att.get();
          if (!sel.length) return toast('Select at least one group', 'err');
          if (!msg.value.trim() && !file) return toast('Write a message or attach a file', 'err');
          if (!(await confirmModal(`Send this post to ${sel.length} group(s)?`, null, 'Send'))) return;
          const t = bgBegin('grouputils', b, `Posting to ${sel.length} groups`); if (!t) return;
          const wait = Math.max(1, +gap.value || 6) * 1000;
          const text = withSignature(msg.value.trim());
          bar.style.display = 'block'; barI.style.width = '0%';
          let done = 0, ok = 0;
          try {
            for (const g of sel) {
              if (t.stopped) { line(out, `Stopped after ${done} of ${sel.length}.`, 'bad'); break; }
              const r = file
                ? await sendMediaToJidOn(t.acc, g.jid, file.data, text, file.name)
                : await sendToJidOn(t.acc, g.jid, text);
              if ((licLocked && !(r && r.ok)) || (r && r.locked)) { line(out, 'Stopped — licence expired', 'bad'); break; }
              done++; if (r.ok) ok++;
              line(out, (r.ok ? '✓ ' : '✗ ') + (g.name || g.jid) + (r.ok ? '' : ' — ' + (r.err || 'failed')), r.ok ? 'ok' : 'bad');
              barI.style.width = Math.round((done / sel.length) * 100) + '%';
              if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); break; }
              if (done < sel.length) { await bgSleep(t, wait); if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); break; } }
            }
          } finally { bgEnd(t); }
          if (!licLocked) toast(`Posted to ${ok}/${sel.length} group(s)`, ok ? 'ok' : 'err');
        } }, 'Post to selected groups'),
        el('button', { className: 'btn ghost', style: { color: 'var(--danger)' }, onclick: async () => {
          const sel = picker ? picker.selected() : [];
          if (!sel.length) return toast('Select at least one group', 'err');
          if (!(await confirmModal(`Leave ${sel.length} group(s)?`, null, 'Leave'))) return;
          const t = bgBegin('grouputils', b, `Leaving ${sel.length} groups`); if (!t) return;
          try {
            for (const g of sel) {
              if (t.stopped) { line(out, 'Stopped.', 'bad'); break; }
              const r = await t.exec(`(async()=>{try{await WPP.group.leave(${JSON.stringify(g.jid)});return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`).catch(e => ({ ok: false, err: String(e) }));
              if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); break; }
              line(out, (r.ok ? '✓ left ' : '✗ ') + (g.name || g.jid), r.ok ? 'ok' : 'bad');
              await bgSleep(t, 700);
              if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); break; }
            }
          } finally { bgEnd(t); }
          if (activeId === t.acc && !licLocked) load();
        } }, 'Leave selected')),
      bar, out);
  }


  function joiner() {
    const links = el('textarea', { placeholder: 'One WhatsApp group invite link per line\nhttps://chat.whatsapp.com/XXXX', style: { minHeight: '130px' } });
    const delay = el('input', { type: 'number', value: '8', min: '3', style: { maxWidth: '90px' } });
    const out = el('div', { className: 'log' });
    box.append(el('div', { className: 'fp-note' }, 'Joins each group invite link with a delay. Keep the delay high to stay safe.'),
      lbl('Invite links', links), el('div', { className: 'row' }, importBtn(links, { kind: 'link' }), lbl('Delay (s)', delay)),
      el('div', { className: 'row' }, el('button', { className: 'btn primary', onclick: run }, 'Join groups'), el('button', { className: 'btn ghost', onclick: () => bgTasks.grouputils && bgTasks.grouputils.stop() }, 'Stop')), out);
    async function run() {
      const list = links.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      if (!list.length) return toast('Paste invite links', 'err');
      if (!(await isConnected())) return toast('WhatsApp not linked', 'err');
      const t = bgBegin('grouputils', b, `Joining ${list.length} groups`); if (!t) return;
      out.innerHTML = ''; const d = Math.max(3, +delay.value || 8); let ok = 0, n = 0;
      try {
        for (const lk of list) { if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); break; } if (t.stopped) { line(out, 'Stopped.', 'bad'); break; }
          const r = await t.exec(`(async()=>{try{await WPP.group.join(${JSON.stringify(lk)});return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`).catch(e => ({ ok: false, err: String(e) }));
          if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); break; }
          n++; if (r.ok) ok++; line(out, `${r.ok ? '✓ joined' : '✗ ' + (r.err || 'failed')}  ${lk.slice(0, 42)}`, r.ok ? 'ok' : 'bad'); if (n < list.length) { await bgSleep(t, d * 1000); if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); break; } } }
      } finally { bgEnd(t); }
      if (!licLocked) toast(`Joined ${ok}/${list.length}`);
    }
  }

  function destroyer() {
    const sel = el('select'); const out = el('div', { className: 'log' });
    box.append(el('div', { className: 'fp-note' }, 'Removes ALL members from a group you admin, then leaves it. This cannot be undone.'),
      lbl('Group', sel), el('div', { className: 'row' }, el('button', { className: 'btn', onclick: async () => { const n = await loadGroupsInto(sel); if (n) toast(`${n} groups`); } }, 'Load groups'),
        el('button', { className: 'btn ghost', style: { color: 'var(--danger)' }, onclick: destroy }, 'Destroy group')), out);
    async function destroy() {
      const gid = sel.value; if (!gid) return toast('Load & pick a group', 'err');
      if (!(await confirmModal('Destroy this group?', 'Removes ALL members and leaves the group. This cannot be undone.', 'Destroy'))) return;
      const t = bgBegin('grouputils', b, 'Destroying group'); if (!t) return;
      try { await destroyRun(t, gid); } finally { bgEnd(t); }
    }
    async function destroyRun(t, gid) {
      const waExec = t.exec;
      const me = await waExec("(async()=>{try{return WPP.conn.getMyUserId().user}catch(e){return ''}})()").catch(() => '');
      if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); return; }
      const ids = await waExec(`(async()=>{try{${PH_RESOLVER};const p=await WPP.group.getParticipants(${JSON.stringify(gid)});var o=[];for(var i=0;i<p.length;i++){var ph=await _ph(p[i].id);o.push(ph?ph+'@c.us':((p[i].id&&p[i].id._serialized)||''));}return o.filter(Boolean)}catch(e){return[]}})()`).catch(() => []);
      if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); return; }
      const targets = ids.filter(x => x && (!me || x.indexOf(me) === -1));
      out.innerHTML = ''; line(out, `Removing ${targets.length} members…`);
      for (let i = 0; i < targets.length; i += 5) {
        if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); return; }
        if (t.stopped) { line(out, `Stopped — ${i} of ${targets.length} removed. You are still in the group.`, 'bad'); return; }
        const batch = targets.slice(i, i + 5);
        await waExec(`(async()=>{try{await WPP.group.removeParticipants(${JSON.stringify(gid)},${JSON.stringify(batch)})}catch(e){}})()`).catch(() => {});
        if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); return; }
        line(out, `removed ${Math.min(i + 5, targets.length)}/${targets.length}`); await sleep(900);
        if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); return; }
      }
      if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); return; }
      await waExec(`(async()=>{try{await WPP.group.leave(${JSON.stringify(gid)})}catch(e){}})()`).catch(() => {});
      line(out, 'Group destroyed — members removed, you left.', 'ok'); toast('Group destroyed'); if (activeId === t.acc) loadGroupsInto(sel);
    }
  }
};

// ================= Group Guard (per-group rules) =================
RENDER.guard = (b) => {
  const key = `ott_guard_${activeId}`;
  const cfg = store.get(key, { on: false, groups: {} });
  cfg.groups = cfg.groups || {};
  const persist = () => { store.set(key, cfg); applyGuard(activeId); };

  const chip = el('span', { className: 'chip ' + (cfg.on ? 'on' : 'off') }, cfg.on ? 'Guarding' : 'Off');
  const on = chk(cfg.on);
  on.onchange = () => { cfg.on = on.checked; chip.className = 'chip ' + (cfg.on ? 'on' : 'off'); chip.textContent = cfg.on ? 'Guarding' : 'Off'; persist(); };

  const gsel = el('select', {}, el('option', { value: '' }, 'Load groups to pick one…'));
  const dl = chk(true), warn = chk(false);
  const maxW = el('input', { type: 'number', value: '3', min: '1', style: { maxWidth: '90px' } });
  const banned = el('textarea', { placeholder: 'Banned words / phrases (one per line)' });

  const listBox = el('div', { className: 'rules' });
  const drawList = () => {
    listBox.innerHTML = '';
    const entries = Object.entries(cfg.groups);
    if (!entries.length) { listBox.append(el('div', { className: 'muted empty-state' }, 'No groups guarded yet.')); return; }
    entries.forEach(([gid, g]) => listBox.append(el('div', { className: 'qr-item' },
      el('div', { className: 'txt' }, el('b', {}, g.name || gid),
        el('div', { className: 'muted', style: { fontSize: '12px' } }, `${g.deleteLinks ? 'del links' : ''}${g.banned && g.banned.length ? ' · ' + g.banned.length + ' words' : ''}${g.warn ? ' · remove after ' + (g.max || 3) : ''}`)),
      el('button', { className: 'btn small ghost', onclick: () => { delete cfg.groups[gid]; drawList(); persist(); } }, '✕'))));
  };

  b.append(
    el('div', { className: 'fp-note' }, 'Protects groups where THIS account is admin. On a matching message it deletes it and (optionally) warns/removes the sender after N strikes. Requires admin rights.'),
    el('label', { style: { flexDirection: 'row', alignItems: 'center', gap: '10px' } }, on, 'Enable Group Guard', chip),
    el('div', { className: 'fp-sec' }, 'Configure a group'),
    el('div', { className: 'row' }, el('button', { className: 'btn small', onclick: async () => { const n = await loadGroupsInto(gsel); if (n) toast(`${n} groups`); } }, 'Load groups')), gsel,
    chkRow(dl, 'Delete messages containing links'),
    lbl('Banned words / phrases', banned),
    chkRow(warn, 'Remove the sender after repeated strikes'),
    el('div', { className: 'row' }, lbl('Strikes before removal', maxW)),
    el('button', { className: 'btn', onclick: () => {
      const gid = gsel.value; if (!gid) return toast('Load & pick a group', 'err');
      const name = gsel.options[gsel.selectedIndex]?.text || gid;
      cfg.groups[gid] = { name, deleteLinks: dl.checked, banned: banned.value.split(/\r?\n/).map(s => s.trim()).filter(Boolean), warn: warn.checked, max: +maxW.value || 3 };
      banned.value = ''; drawList(); persist(); toast('Group rule saved');
    } }, 'Save rule for this group'),
    el('div', { style: { borderTop: '1px solid var(--line)', margin: '4px 0' } }),
    lbl('Guarded groups', listBox));
  drawList();
};

// ================= import & attach builders =================
// Every "Import CSV / Excel" button uses the column picker. Panels that only take numbers get no name column.
function importBtn(target, opts = {}) { return importTableBtn(target, { names: false, ...opts }); }
// Attach an image/video/document; returns {node, get()}.
function attachControl(accept) {
  let file = null;
  const label = el('span', { className: 'muted', style: { fontSize: '12.5px' } }, 'No file attached');
  const clear = el('button', { className: 'btn ghost small', style: { display: 'none' }, onclick: () => { file = null; label.textContent = 'No file attached'; clear.style.display = 'none'; } }, 'Remove');
  const inp = el('input', { type: 'file', accept: accept || 'image/*,video/*,.pdf', style: { display: 'none' }, onchange: (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 25 * 1024 * 1024) { toast('File too large (max 25 MB)', 'err'); return; }
    const reader = new FileReader();
    reader.onload = () => { file = { data: reader.result, name: f.name }; label.textContent = 'Attached: ' + f.name; clear.style.display = 'inline-flex'; };
    reader.readAsDataURL(f);
  } });
  const node = el('div', { className: 'row', style: { alignItems: 'center' } },
    el('button', { className: 'btn ghost small', onclick: () => inp.click() }, 'Attach media'), label, clear, inp);
  return { node, get: () => file };
}

// In-app text prompt (Electron does not support window.prompt).

// ---- Chat notes ----
// What you remember about a customer between conversations. Stored per number, kept as
// dated entries rather than one overwritten string, so you can see how a deal developed.
//
// Old builds saved a single string per number; readNotes migrates those in place.
function readNotes() {
  const raw = store.get('ott_notes', {});
  let changed = false;
  for (const k of Object.keys(raw)) {
    if (typeof raw[k] === 'string') {
      raw[k] = { name: '', entries: raw[k].trim() ? [{ ts: Date.now(), text: raw[k] }] : [] };
      changed = true;
    }
  }
  if (changed) store.set('ott_notes', raw);
  return raw;
}
const noteCount = (n) => ((n && n.entries) || []).length;

function noteModal(number, name) {
  const all = readNotes();
  const rec = all[number] || { name: name || '', entries: [] };
  rec.name = rec.name || name || '';

  const history = el('div', { className: 'log', style: { maxHeight: '210px', marginBottom: '10px' } });
  const ta = el('textarea', { placeholder: 'What happened? Anything you want to remember next time.', style: { minHeight: '110px' } });

  const drawHistory = () => {
    history.innerHTML = '';
    if (!rec.entries.length) { line(history, 'No notes yet for this contact.'); return; }
    rec.entries.slice().reverse().forEach((e, idx) => {
      const i = rec.entries.length - 1 - idx;
      const row = el('div', { style: { display: 'flex', gap: '8px', alignItems: 'flex-start', padding: '6px 0', borderBottom: '1px solid var(--line)' } },
        el('div', { style: { flex: '1', whiteSpace: 'pre-wrap', wordBreak: 'break-word' } },
          el('div', { className: 'muted', style: { fontSize: '11px', marginBottom: '2px' } },
            new Date(e.ts).toLocaleString()),
          e.text),
        el('button', {
          className: 'btn small ghost',
          onclick: () => { rec.entries.splice(i, 1); saveRec(); drawHistory(); },
        }, 'Delete'));
      history.append(row);
    });
  };

  const saveRec = () => {
    const store2 = readNotes();
    if (rec.entries.length) store2[number] = rec; else delete store2[number];
    store.set('ott_notes', store2);
    // Mirror the latest note onto the lead so Lead Manager shows it too.
    const leads = store.get('ott_leads', []);
    const L = leads.find((x) => digits(String(x.number)) === number);
    if (L) { L.notes = rec.entries.length ? rec.entries[rec.entries.length - 1].text : ''; store.set('ott_leads', leads); }
    refreshPanel('leads'); refreshPanel('notes');
  };

  const scrim = el('div', { className: 'modal-scrim', onclick: (e) => { if (e.target === scrim) scrim.remove(); } },
    el('div', { className: 'modal-box', style: { width: '460px', textAlign: 'left' } },
      el('h3', {}, `Notes · ${rec.name || number}`),
      el('div', { className: 'muted', style: { fontSize: '12.5px', marginTop: '-6px' } },
        'Private to you. Never sent to the customer.'),
      history,
      ta,
      el('div', { className: 'row' },
        el('button', { className: 'btn ghost', onclick: () => scrim.remove() }, 'Close'),
        el('button', { className: 'btn primary', onclick: () => {
          const t = ta.value.trim();
          if (!t) return toast('Write something first', 'err');
          rec.entries.push({ ts: Date.now(), text: t });
          saveRec(); ta.value = ''; drawHistory(); toast('Note added');
        } }, 'Add note'))));

  document.body.append(scrim);
  drawHistory();
  setTimeout(() => ta.focus(), 0);
}

// A place to actually read them back — without this the notes were write-only.
RENDER.notes = (b) => {
  const search = el('input', { placeholder: 'Search notes, names or numbers' });
  const list = el('div', { className: 'rules' });

  const draw = () => {
    const all = readNotes();
    const q = search.value.trim().toLowerCase();
    const rows = Object.entries(all)
      .filter(([num, rec]) => noteCount(rec))
      .filter(([num, rec]) => !q
        || num.includes(q)
        || String(rec.name || '').toLowerCase().includes(q)
        || rec.entries.some((e) => e.text.toLowerCase().includes(q)))
      .sort((a, x) => (x[1].entries[x[1].entries.length - 1].ts) - (a[1].entries[a[1].entries.length - 1].ts));

    list.innerHTML = '';
    if (!rows.length) {
      list.append(el('div', { className: 'muted', style: { padding: '18px', textAlign: 'center' } },
        q ? 'Nothing matched.' : 'No notes yet. Open a chat and use the WA button → Chat note.'));
      return;
    }
    rows.forEach(([num, rec]) => {
      const last = rec.entries[rec.entries.length - 1];
      list.append(el('div', {
        style: { display: 'flex', gap: '10px', alignItems: 'flex-start',
                 padding: '11px 12px', borderRadius: '10px',
                 border: '1px solid var(--line)', background: 'var(--sunken)' },
      },
        el('div', { style: { flex: '1', minWidth: '0' } },
          el('b', {}, rec.name || '+' + num),
          el('div', { className: 'muted', style: { fontSize: '12px' } },
            `${rec.entries.length} note${rec.entries.length === 1 ? '' : 's'} · last ${new Date(last.ts).toLocaleDateString()}`),
          el('div', { className: 'muted', style: { fontSize: '12.5px', marginTop: '4px' } },
            last.text.slice(0, 120) + (last.text.length > 120 ? '…' : ''))),
        el('div', { className: 'row' },
          el('button', { className: 'btn small', onclick: () => noteModal(num, rec.name) }, 'Open'),
          el('button', { className: 'btn small ghost', onclick: async () => {
            const r = await openChatOn(activeId, num);
            if (!r || !r.ok) toast('Could not open that chat', 'err');
          } }, 'Go to chat'))));
    });
  };

  search.oninput = draw;
  b.append(
    el('div', { className: 'fp-note' },
      'Everything you have written about a customer, kept per number and dated. '
      + 'Add notes from any chat with the WA button → Chat note.'),
    lbl('Search', search), list);
  draw();
};

// Open a chat by number in the active account, so "Go to chat" actually goes there.
async function openChatOn(accId, number) {
  const jid = JSON.stringify(digits(number) + '@c.us');
  return waExecOn(accId, `(async()=>{try{await WPP.chat.openChatBottom(${jid});return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`)
    .catch((e) => ({ ok: false, err: String(e) }));
}


// ---- Sales, Purchases & Expenses ----
// One ledger, three kinds of entry, and two profit figures on purpose:
//
//   Cash profit = sales − purchases − expenses. What actually landed in your pocket.
//                 It dips on restock days; that is real, not an error.
//   Margin      = (revenue − cost) / revenue, over sales where a cost was recorded.
//                 Says whether the selling itself is healthy.
//
// Either number alone misleads — cash profit makes a good day look terrible after a big
// purchase, and margin hides that you spent the month's takings.
const EXPENSE_CATS = ['Rent', 'Staff', 'Ads & marketing', 'Internet & phone', 'Transport',
  'Packaging', 'Electricity', 'Software', 'Bank & fees', 'Other'];
const PAY_METHODS = ['Cash', 'UPI', 'Bank', 'Card', 'Credit (unpaid)'];
const BOOK_KINDS = [['sale', 'Sale'], ['purchase', 'Purchase'], ['expense', 'Expense']];

const bToday = () => new Date().toISOString().slice(0, 10);
const bMoney = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
function bRangeStart(days) {
  const d = new Date(); d.setHours(0, 0, 0, 0);
  if (days > 1) d.setDate(d.getDate() - (days - 1));
  return d.toISOString().slice(0, 10);
}

function bSummarise(entries, from, to) {
  const inRange = entries.filter(e => e.date >= from && e.date <= to);
  const sum = k => inRange.filter(e => e.kind === k).reduce((t, e) => t + (Number(e.amount) || 0), 0);
  const sales = sum('sale'), purchases = sum('purchase'), expenses = sum('expense');
  const costed = inRange.filter(e => e.kind === 'sale' && Number(e.cost) > 0);
  const costedRev = costed.reduce((t, e) => t + (Number(e.amount) || 0), 0);
  const cogs = costed.reduce((t, e) => t + (Number(e.cost) || 0), 0);
  const unpaid = inRange.filter(e => e.kind === 'sale' && e.method === 'Credit (unpaid)')
    .reduce((t, e) => t + (Number(e.amount) || 0), 0);
  return { inRange, sales, purchases, expenses, cash: sales - purchases - expenses,
    costedRev, cogs, margin: costedRev > 0 ? ((costedRev - cogs) / costedRev) * 100 : null,
    unpaid, count: inRange.length };
}

// Hand-drawn SVG — no chart library is bundled, and none may be fetched.
function bChart(days, w = 660, h = 160) {
  const max = Math.max(1, ...days.map(d => Math.max(d.in, d.out)));
  const gap = 7, bw = Math.max(5, (w - gap * (days.length - 1)) / days.length);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h + 24}`);
  svg.setAttribute('class', 'bk-chart');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Money in and out per day');
  days.forEach((d, i) => {
    const x = i * (bw + gap);
    const bar = (cls, bx, bwid, val) => {
      const bh = Math.max(val ? 2 : 0, Math.round((val / max) * h));
      const r = document.createElementNS(NS, 'rect');
      r.setAttribute('x', bx); r.setAttribute('y', h - bh);
      r.setAttribute('width', Math.max(2, bwid)); r.setAttribute('height', bh);
      r.setAttribute('rx', '2'); r.setAttribute('class', cls);
      const t = document.createElementNS(NS, 'title');
      t.textContent = `${d.label} · in ${bMoney(d.in)} · out ${bMoney(d.out)}`;
      r.append(t); return r;
    };
    svg.append(bar('bin', x, bw / 2 - 1, d.in), bar('bout', x + bw / 2 + 1, bw / 2 - 1, d.out));
    if (days.length <= 14 || i % Math.ceil(days.length / 10) === 0) {
      const tx = document.createElementNS(NS, 'text');
      tx.setAttribute('x', x + bw / 2); tx.setAttribute('y', h + 16);
      tx.setAttribute('text-anchor', 'middle'); tx.setAttribute('class', 'clab');
      tx.textContent = d.label; svg.append(tx);
    }
  });
  return svg;
}

RENDER.books = (b) => {
  const all = store.get('ott_books', []);
  let days = 7;
  const wrap = el('div', {});

  const draw = () => {
    const from = bRangeStart(days), to = bToday();
    const s = bSummarise(all, from, to);

    const buckets = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const day = all.filter(e => e.date === key);
      buckets.push({
        label: d.toLocaleDateString([], days > 14 ? { day: 'numeric' } : { weekday: 'short' }),
        in: day.filter(e => e.kind === 'sale').reduce((t, e) => t + (+e.amount || 0), 0),
        out: day.filter(e => e.kind !== 'sale').reduce((t, e) => t + (+e.amount || 0), 0),
      });
    }

    const tile = (lab, val, cls, hint) => el('div', { className: 'bk-kpi ' + (cls || '') },
      el('span', { className: 'k-lab' }, lab), el('b', {}, val),
      hint ? el('span', { className: 'k-hint' }, hint) : null);

    const byCat = {};
    s.inRange.filter(e => e.kind === 'expense').forEach(e => {
      byCat[e.category || 'Other'] = (byCat[e.category || 'Other'] || 0) + (+e.amount || 0);
    });
    const topCats = Object.entries(byCat).sort((a, x) => x[1] - a[1]).slice(0, 6);

    wrap.innerHTML = '';
    wrap.append(
      el('div', { className: 'row' },
        ...[[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days']].map(([n, lab]) =>
          el('button', { className: 'btn small' + (days === n ? ' primary' : ''), onclick: () => { days = n; draw(); } }, lab))),

      el('div', { className: 'bk-kpis' },
        tile('Sales', bMoney(s.sales), 'good'),
        tile('Purchases', bMoney(s.purchases)),
        tile('Expenses', bMoney(s.expenses)),
        tile('Cash profit', bMoney(s.cash), s.cash >= 0 ? 'good' : 'bad', 'sales − purchases − expenses'),
        tile('Margin', s.margin == null ? '—' : s.margin.toFixed(1) + '%', '',
          s.margin == null ? 'add a cost to a sale' : 'on ' + bMoney(s.costedRev) + ' of sales'),
        tile('Unpaid', bMoney(s.unpaid), s.unpaid ? 'warn' : '', 'sales on credit')),

      el('div', { className: 'bk-chartwrap' },
        el('div', { className: 'bk-legend' },
          el('span', {}, el('i', { className: 'sw in' }), 'Money in'),
          el('span', {}, el('i', { className: 'sw out' }), 'Money out')),
        bChart(buckets)),

      topCats.length ? el('div', {}, lbl('Where the money went',
        el('div', { className: 'bk-bars' }, ...topCats.map(([c, v]) => el('div', { className: 'bk-catrow' },
          el('span', { className: 'c-name' }, c),
          el('span', { className: 'c-bar' }, el('i', { style: { width: Math.round((v / topCats[0][1]) * 100) + '%' } })),
          el('span', { className: 'c-val' }, bMoney(v)))))) ) : null,

      el('div', { className: 'row' },
        el('button', { className: 'btn primary', onclick: () => bEntryModal(all, draw) }, '＋ Add entry'),
        el('button', { className: 'btn ghost', onclick: () => {
          if (!s.inRange.length) return toast('Nothing in this range', 'err');
          downloadCsv(`${BRAND.slug}-books-${from}-to-${to}.csv`, s.inRange.map(e => ({
            date: e.date, kind: e.kind, party: e.party || '', item: e.item || '',
            category: e.category || '', qty: e.qty || '', amount: e.amount || 0,
            cost: e.cost || '', method: e.method || '', note: e.note || '',
          })), ['date', 'kind', 'party', 'item', 'category', 'qty', 'amount', 'cost', 'method', 'note']);
        } }, 'Export CSV')),

      lbl(`Entries · ${s.count}`, bList(s.inRange, all, draw)));
  };

  b.append(el('div', { className: 'fp-note' },
    'Record what you sold, bought and spent. Cash profit is what reached your pocket; '
    + 'margin is how healthy the selling itself is.'), wrap);
  draw();
};

function bList(rows, all, redraw) {
  const list = el('div', { className: 'bk-list' });
  if (!rows.length) {
    list.append(el('div', { className: 'muted', style: { padding: '18px', textAlign: 'center' } },
      'Nothing recorded yet. Add a sale, a purchase or an expense to see your profit.'));
    return list;
  }
  rows.slice().sort((a, x) => (x.ts || 0) - (a.ts || 0)).slice(0, 300).forEach(e => {
    list.append(el('div', { className: 'bk-row' },
      el('span', { className: 'bk-kind ' + e.kind }, e.kind[0].toUpperCase()),
      el('div', { style: { flex: '1', minWidth: '0' } },
        el('b', {}, e.item || e.category || e.party || (BOOK_KINDS.find(k => k[0] === e.kind) || [])[1] || ''),
        el('div', { className: 'muted', style: { fontSize: '12px' } },
          [e.date, e.party, e.method, e.qty > 1 ? '×' + e.qty : ''].filter(Boolean).join(' · '))),
      el('span', { className: 'bk-amt ' + (e.kind === 'sale' ? 'in' : 'out') },
        (e.kind === 'sale' ? '+' : '−') + bMoney(e.amount)),
      el('button', { className: 'btn small ghost', onclick: () => {
        const i = all.indexOf(e); if (i > -1) all.splice(i, 1);
        store.set('ott_books', all); redraw();
      } }, 'Delete')));
  });
  return list;
}

function bEntryModal(all, redraw) {
  let kind = 'sale';
  const date = el('input', { type: 'date', value: bToday() });
  const party = el('input', { placeholder: 'Customer or supplier (optional)' });
  const item = el('input', { placeholder: 'What was it?' });
  const qty = el('input', { type: 'number', value: '1', min: '1' });
  const amount = el('input', { type: 'number', placeholder: 'Amount ₹' });
  const cost = el('input', { type: 'number', placeholder: 'What it cost you (optional)' });
  const cat = el('select'); EXPENSE_CATS.forEach(c => cat.append(el('option', { value: c }, c)));
  const method = el('select'); PAY_METHODS.forEach(m => method.append(el('option', { value: m }, m)));
  const note = el('textarea', { placeholder: 'Note (optional)' });

  const costRow = lbl('Cost price — powers your margin', cost);
  const catRow = lbl('Category', cat);
  const partyRow = lbl('Customer / supplier', party);
  const applyKind = () => {
    costRow.style.display = kind === 'sale' ? '' : 'none';
    catRow.style.display = kind === 'expense' ? '' : 'none';
    partyRow.style.display = kind === 'expense' ? 'none' : '';
    item.placeholder = kind === 'expense' ? 'What was it for?' : 'What was it?';
  };

  const tabs = el('div', { className: 'row' });
  BOOK_KINDS.forEach(([k, lab]) => tabs.append(el('button', {
    className: 'btn small' + (kind === k ? ' primary' : ''),
    onclick: () => {
      kind = k;
      [...tabs.children].forEach((btn, i) => { btn.className = 'btn small' + (BOOK_KINDS[i][0] === k ? ' primary' : ''); });
      applyKind();
    },
  }, lab)));

  const scrim = el('div', { className: 'modal-scrim', onclick: (e) => { if (e.target === scrim) scrim.remove(); } },
    el('div', { className: 'modal-box', style: { width: '440px', textAlign: 'left' } },
      el('h3', {}, 'Add to your books'),
      tabs, lbl('Date', date), partyRow, lbl('Item', item),
      el('div', { className: 'row' }, lbl('Qty', qty), lbl('Amount ₹', amount)),
      costRow, catRow, lbl('Paid by', method), lbl('Note', note),
      el('div', { className: 'row' },
        el('button', { className: 'btn ghost', onclick: () => scrim.remove() }, 'Cancel'),
        el('button', { className: 'btn primary', onclick: () => {
          const amt = Number(amount.value);
          if (!Number.isFinite(amt) || amt <= 0) return toast('Enter an amount', 'err');
          all.push({ id: Date.now(), ts: Date.now(), date: date.value || bToday(), kind,
            party: kind === 'expense' ? '' : party.value.trim(), item: item.value.trim(),
            category: kind === 'expense' ? cat.value : '',
            qty: Math.max(1, Number(qty.value) || 1), amount: amt,
            cost: kind === 'sale' ? (Number(cost.value) || 0) : 0,
            method: method.value, note: note.value.trim() });
          store.set('ott_books', all);
          scrim.remove(); redraw(); toast('Saved');
        } }, 'Save entry'))));

  document.body.append(scrim);
  applyKind();
  setTimeout(() => amount.focus(), 0);
}

// ================= Deals =================
// Records what a customer actually bought, straight from the chat widget, and then works
// the relationship on its own: a feedback nudge a week in, and a renewal reminder before
// the validity runs out. Both messages go out through the same send path as follow-ups,
// so they only fire while the app is running — the scheduler is not a server.

const DEAL_DEFAULTS = {
  feedbackUrl: '',
  fbDays: 7,
  fbTpl: 'Hi {name}, it has been {days} days since you started {item}. Is everything working well for you?\n\nIf anything is not right, tell us here and we will fix it: {link}',
  rnLead: 3,
  rnTpl: 'Hi {name}, your {item} expires on {expiry}. Reply RENEW and we will keep it running without a break.',
  autoFeedback: true,
  autoRenew: true,
};
const dealCfg = () => ({ ...DEAL_DEFAULTS, ...store.get('ott_deal_cfg', {}) });
const DAY = 86400000;
const dealDate = (ms) => new Date(ms).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' });

// Recompute the two due-dates from the purchase date and validity, so editing a deal
// re-arms anything that has not gone out yet.
function dealSchedule(d, cfg) {
  const lead = Math.max(0, cfg.rnLead) * DAY;
  // A renewal reminder must never land before the sale itself. On a plan shorter than the
  // lead time there is no "before" to aim at, so remind on the expiry day instead —
  // otherwise a 1-day trial tells the customer to renew seconds after they paid.
  d.rnAt = d.expires - lead > d.start ? d.expires - lead : d.expires;
  // Ask for feedback while the plan is still running, and never so late that it arrives
  // alongside the renewal nudge. 0 means "not scheduled" — on a short plan there is no
  // useful gap, and two messages at once reads as spam.
  const fb = d.start + Math.max(1, cfg.fbDays) * DAY;
  d.fbAt = fb < d.rnAt ? fb : 0;
  return d;
}

function dealFill(tpl, d) {
  const cfg = dealCfg();
  return String(tpl)
    .replace(/\{name\}/g, d.name || 'there')
    .replace(/\{item\}/g, d.item || 'your plan')
    .replace(/\{days\}/g, String(Math.max(1, Math.round((Date.now() - d.start) / DAY))))
    .replace(/\{expiry\}/g, dealDate(d.expires))
    .replace(/\{amount\}/g, d.amount ? '₹' + d.amount : '')
    .replace(/\{link\}/g, cfg.feedbackUrl || '')
    .trim();
}

function dealLog(id, text, ok) {
  const ds = store.get('ott_deals', []); const D = ds.find((x) => x.id === id);
  if (!D) return;
  D.logs = [{ ts: Date.now(), text, ok }, ...(D.logs || [])].slice(0, 20);
  store.set('ott_deals', ds);
}

async function sendDealMsg(d, kind) {
  const cfg = dealCfg();
  const tpl = kind === 'feedback' ? cfg.fbTpl : cfg.rnTpl;
  const body = dealFill(tpl, d);
  if (!body) return { ok: false };
  const accId = d.accId && document.querySelector(`webview[data-acc="${d.accId}"]`) ? d.accId : activeId;
  const r = await sendToJidOn(accId, digits(d.number) + '@c.us', body);
  if ((r && r.ok) || (!licLocked && !(r && r.locked))) dealLog(d.id, (kind === 'feedback' ? 'Feedback check-in' : 'Renewal reminder') + (r.ok ? ' sent' : ' failed'), r.ok);
  return r;
}

// Runs on the shared 15s scheduler tick. Marks the flag before sending so a slow send
// cannot be started twice by the next tick.
function dealTick() {
  if (licLocked) return;
  const cfg = dealCfg();
  const ds = store.get('ott_deals', []); const now = Date.now(); let ch = false;
  for (const d of ds) {
    if (d.status !== 'active') continue;
    if (cfg.autoFeedback && !d.fbSent && d.fbAt && d.fbAt <= now) { d.fbSent = true; ch = true; sendDealMsg(d, 'feedback'); }
    if (cfg.autoRenew && !d.rnSent && d.rnAt && d.rnAt <= now) { d.rnSent = true; ch = true; sendDealMsg(d, 'renew'); }
  }
  if (ch) { store.set('ott_deals', ds); if (openFeatureId === 'deals') refreshPanel('deals'); }
}

// ---- Add / edit a deal ----
// Opened from the chat widget with the number already captured, or from the dashboard.
function dealModal(number, name, existing) {
  const cfg = dealCfg();
  const d = existing || {};
  const item = el('input', { placeholder: 'What did they buy?', value: d.item || '' });
  const amount = el('input', { type: 'number', placeholder: 'Amount ₹ (optional)', value: d.amount || '' });
  const cost = el('input', { type: 'number', min: '0', placeholder: 'What it cost you', value: d.cost || '' });

  // Pick a saved product to fill the rates in, rather than retyping them on every sale.
  // Both stay editable afterwards — a deal is often closed at a negotiated price.
  const products = store.get('ott_quick', []).filter((q) => q.title || q.text);
  const pick = el('select');
  pick.append(el('option', { value: '' }, products.length ? 'Choose a saved product…' : 'No products saved yet'));
  products.forEach((q, i) => pick.append(el('option', { value: String(i) },
    (q.title || deriveTitle(q.text) || 'Untitled') + (Number(q.sell) > 0 ? ` — ₹${q.sell}` : ''))));
  pick.onchange = () => {
    // Number('') is 0, so without this the placeholder resolves to the first product —
    // backing out of the picker would overwrite the rates you just typed.
    if (pick.value === '') return;
    const q = products[Number(pick.value)];
    if (!q) return;
    item.value = q.title || deriveTitle(q.text) || '';
    if (Number(q.sell) > 0) amount.value = String(q.sell);
    if (Number(q.cost) > 0) cost.value = String(q.cost);
    margin();
  };

  const marginNote = el('div', { className: 'fp-note', style: { margin: '2px 0 0' } });
  const margin = () => {
    const a = Number(amount.value) || 0, c = Number(cost.value) || 0;
    if (!a) { marginNote.textContent = ''; return; }
    marginNote.textContent = c > 0
      ? `Profit on this sale: ₹${(a - c).toLocaleString('en-IN')}${a - c < 0 ? ' — you are selling below cost' : ''}`
      : 'Add what it cost you and the profit shows up in Sales & Expenses.';
  };
  amount.oninput = cost.oninput = margin;
  const days = el('input', { type: 'number', min: '1', value: String(d.days || 30) });
  const start = el('input', { type: 'date', value: new Date(d.start || Date.now()).toISOString().slice(0, 10) });
  const note = el('textarea', { placeholder: 'Note (optional)', value: d.note || '' });
  const toBooks = chk(!existing);

  const expiryNote = el('div', { className: 'fp-note', style: { margin: '2px 0 0' } });
  // Derive the note from dealSchedule itself, so what it promises is exactly what will be
  // sent — a hardcoded "3 days before expiry" lies on plans shorter than the lead time.
  const restate = () => {
    const dv = Math.max(1, Number(days.value) || 1);
    const st = new Date(start.value || Date.now()).getTime();
    const p = dealSchedule({ start: st, expires: st + dv * DAY }, cfg);
    expiryNote.textContent = `Expires ${dealDate(p.expires)}`
      + (p.fbAt ? ` · feedback check-in ${dealDate(p.fbAt)}` : ' · too short for a feedback check-in')
      + ` · renewal reminder ${dealDate(p.rnAt)}`;
  };
  days.oninput = start.onchange = restate; restate();

  const scrim = el('div', { className: 'modal-scrim', onclick: (e) => { if (e.target === scrim) scrim.remove(); } },
    el('div', { className: 'modal-box', style: { width: '440px', textAlign: 'left' } },
      el('h3', {}, existing ? 'Edit deal' : 'Deal done'),
      el('div', { className: 'fp-note' }, `${name || number} · ${number}`),
      existing ? null : lbl('Fill from a saved product', pick),
      lbl('Item / plan', item),
      el('div', { className: 'row' }, lbl('Selling rate ₹', amount), lbl('Purchase rate ₹', cost)),
      marginNote,
      lbl('Validity (days)', days),
      lbl('Purchased on', start),
      expiryNote,
      lbl('Note', note),
      existing ? null : chkRow(toBooks, 'Also record this as a sale in Sales & Expenses'),
      el('div', { className: 'row' },
        el('button', { className: 'btn ghost', onclick: () => scrim.remove() }, 'Cancel'),
        el('button', { className: 'btn primary', onclick: () => {
          if (!item.value.trim()) return toast('Enter what they bought', 'err');
          const dv = Math.max(1, Number(days.value) || 1);
          const st = new Date(start.value || Date.now()).getTime();
          const ds = store.get('ott_deals', []);
          if (existing) {
            const D = ds.find((x) => x.id === existing.id);
            if (D) {
              Object.assign(D, { item: item.value.trim(), amount: Number(amount.value) || 0, cost: Number(cost.value) || 0, days: dv, start: st, expires: st + dv * DAY, note: note.value.trim() });
              // Re-arm anything that has not fired yet against the new dates.
              dealSchedule(D, cfg);
              store.set('ott_deals', ds);
            }
          } else {
            const nd = dealSchedule({
              id: Date.now(), number: digits(String(number)), name: name || '', accId: activeId,
              item: item.value.trim(), amount: Number(amount.value) || 0, cost: Number(cost.value) || 0, days: dv,
              start: st, expires: st + dv * DAY, note: note.value.trim(),
              fbSent: false, rnSent: false, status: 'active', logs: [],
            }, cfg);
            ds.push(nd);
            store.set('ott_deals', ds);
            if (toBooks.checked && nd.amount > 0) {
              const bk = store.get('ott_books', []);
              // Carrying the cost across is what makes the books show profit rather than
              // just turnover — a sale with cost 0 reads as 100% margin.
              bk.push({ id: Date.now() + 1, ts: Date.now(), date: new Date(st).toISOString().slice(0, 10), kind: 'sale',
                party: name || number, item: nd.item, category: '', qty: 1, amount: nd.amount, cost: nd.cost,
                method: 'Cash', note: 'From deal' });
              store.set('ott_books', bk);
            }
          }
          scrim.remove();
          if (openFeatureId === 'deals') refreshPanel('deals');
          toast(existing ? 'Deal updated' : 'Deal saved');
        } }, existing ? 'Save changes' : 'Save deal'))));

  document.body.append(scrim);
  setTimeout(() => item.focus(), 0);
}

// ---- Dashboard ----
RENDER.deals = (b) => {
  const wrap = el('div', {});
  let filter = 'active';

  const draw = () => {
    wrap.innerHTML = '';
    const cfg = dealCfg();
    const ds = store.get('ott_deals', []);
    const now = Date.now();
    const active = ds.filter((d) => d.status === 'active' && d.expires > now);
    const expired = ds.filter((d) => d.status === 'active' && d.expires <= now);
    const soon = active.filter((d) => d.expires - now <= 7 * DAY);
    const revenue = ds.reduce((s, d) => s + (Number(d.amount) || 0), 0);
    const profit = ds.reduce((s, d) => s + ((Number(d.amount) || 0) - (Number(d.cost) || 0)), 0);

    wrap.append(el('div', { className: 'bk-kpis', style: { gridTemplateColumns: 'repeat(4, 1fr)' } },
      dKpi('Active deals', String(active.length), 'Running right now', 'good'),
      dKpi('Expiring in 7 days', String(soon.length), soon.length ? 'Reach out before they lapse' : 'Nothing due', soon.length ? 'warn' : ''),
      dKpi('Expired', String(expired.length), 'Awaiting renewal', expired.length ? 'bad' : ''),
      dKpi('Total value', '₹' + revenue.toLocaleString('en-IN'),
        profit !== revenue ? `₹${profit.toLocaleString('en-IN')} profit` : 'All deals recorded')));

    const tabs = el('div', { className: 'row', style: { marginTop: '10px' } });
    [['active', `Active (${active.length})`], ['soon', `Expiring (${soon.length})`], ['expired', `Expired (${expired.length})`], ['all', `All (${ds.length})`]]
      .forEach(([k, lab]) => tabs.append(el('button', {
        className: 'btn small' + (filter === k ? ' primary' : ''),
        onclick: () => { filter = k; draw(); },
      }, lab)));
    tabs.append(el('button', { className: 'btn small ghost', onclick: () => exportDealsCsv(ds) }, 'Export CSV'));
    wrap.append(tabs);

    const shown = filter === 'active' ? active : filter === 'soon' ? soon : filter === 'expired' ? expired : ds;
    const list = el('div', { className: 'rules', style: { marginTop: '10px' } });
    if (!shown.length) {
      list.append(el('div', { className: 'muted empty-state' }, ds.length
        ? 'No deals in this view.'
        : 'No deals yet — open a chat and use “Deal done” on the widget above the message box.'));
    }
    shown.slice().sort((x, y) => x.expires - y.expires).forEach((d) => list.append(dealCard(d, cfg, draw)));
    wrap.append(list);
    wrap.append(dealSettings(cfg, draw));
  };

  b.append(el('div', { className: 'fp-note' },
    'Log what each customer bought, and this checks in on them automatically: a feedback message once they have had time to use it, and a renewal reminder before their validity runs out. Both send only while ' + BRAND.name + ' is open.'), wrap);
  draw();
};

// A margin chip. Selling below cost is a real case — swapped rate fields, or a genuine
// loss-leader — and it must not read as a gain: "+₹-100" in green is worse than useless.
function marginChip(sell, cost, title) {
  const p = (Number(sell) || 0) - (Number(cost) || 0);
  return el('span', { className: 'rate-tag ' + (p < 0 ? 'loss' : 'margin'), title: p < 0 ? 'Selling below cost' : title },
    (p < 0 ? '−₹' : '+₹') + Math.abs(p).toLocaleString('en-IN'));
}

function dKpi(label, value, sub, tone) {
  return el('div', { className: 'bk-kpi' + (tone ? ' ' + tone : '') },
    el('span', { className: 'k-lab' }, label),
    el('b', {}, value),
    el('span', { className: 'k-hint' }, sub));
}

function dealCard(d, cfg, redraw) {
  const now = Date.now();
  const left = Math.ceil((d.expires - now) / DAY);
  const tone = left < 0 ? 'gone' : left <= 7 ? 'soon' : 'ok';
  const state = left < 0 ? `Expired ${Math.abs(left)}d ago` : left === 0 ? 'Expires today' : `${left} days left`;

  const act = (label, fn, ghost) => el('button', { className: 'btn small' + (ghost ? ' ghost' : ''), onclick: fn }, label);

  return el('div', { className: 'card', style: { padding: '10px 12px', marginBottom: '8px' } },
    el('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
      el('b', {}, d.item || '(no item)'),
      d.amount ? el('span', { className: 'muted', style: { fontSize: '12px' } }, '₹' + Number(d.amount).toLocaleString('en-IN')) : null,
      Number(d.cost) > 0 ? marginChip(d.amount, d.cost, 'Profit on this sale') : null,
      el('span', { className: 'deal-when ' + tone }, state)),
    el('div', { className: 'muted', style: { fontSize: '12px', marginTop: '3px' } },
      `${d.name || d.number} · ${d.number} · ${dealDate(d.start)} → ${dealDate(d.expires)}`),
    el('div', { className: 'muted', style: { fontSize: '11.5px', marginTop: '3px' } },
      `Feedback ${d.fbSent ? 'sent' : d.fbAt ? 'due ' + dealDate(d.fbAt) : 'not scheduled — plan too short'}`
      + ` · Renewal ${d.rnSent ? 'sent' : 'due ' + dealDate(d.rnAt)}`),
    d.note ? el('div', { className: 'muted', style: { fontSize: '12px', marginTop: '3px' } }, d.note) : null,
    el('div', { className: 'row', style: { marginTop: '8px' } },
      act('Send feedback now', async () => {
        if (!cfg.feedbackUrl) toast('Tip: add a feedback link below', 'err');
        const r = await sendDealMsg(d, 'feedback');
        if (r.ok) { const ds = store.get('ott_deals', []); const D = ds.find((x) => x.id === d.id); if (D) { D.fbSent = true; store.set('ott_deals', ds); } redraw(); toast('Feedback message sent'); }
        else toast('Could not send — is this account linked?', 'err');
      }),
      act('Send renewal now', async () => {
        const r = await sendDealMsg(d, 'renew');
        if (r.ok) { const ds = store.get('ott_deals', []); const D = ds.find((x) => x.id === d.id); if (D) { D.rnSent = true; store.set('ott_deals', ds); } redraw(); toast('Renewal reminder sent'); }
        else toast('Could not send — is this account linked?', 'err');
      }, true),
      act('Renewed', () => {
        // Roll the same plan forward from today and re-arm both messages.
        const ds = store.get('ott_deals', []); const D = ds.find((x) => x.id === d.id);
        if (D) { D.start = Date.now(); D.expires = D.start + D.days * DAY; D.fbSent = false; D.rnSent = false; dealSchedule(D, cfg); store.set('ott_deals', ds); }
        redraw(); toast('Rolled forward — validity restarts today');
      }, true),
      act('Edit', () => dealModal(d.number, d.name, d), true),
      act('Delete', () => {
        store.set('ott_deals', store.get('ott_deals', []).filter((x) => x.id !== d.id));
        redraw();
      }, true)));
}

function dealSettings(cfg, redraw) {
  const link = el('input', { placeholder: 'https://… your feedback form', value: cfg.feedbackUrl });
  const fbDays = el('input', { type: 'number', min: '1', value: String(cfg.fbDays) });
  const rnLead = el('input', { type: 'number', min: '0', value: String(cfg.rnLead) });
  const fbTpl = el('textarea', { value: cfg.fbTpl });
  const rnTpl = el('textarea', { value: cfg.rnTpl });
  const autoF = chk(cfg.autoFeedback), autoR = chk(cfg.autoRenew);

  const save = () => {
    store.set('ott_deal_cfg', {
      feedbackUrl: link.value.trim(), fbDays: Math.max(1, Number(fbDays.value) || 7),
      rnLead: Math.max(0, Number(rnLead.value) || 0),
      fbTpl: fbTpl.value, rnTpl: rnTpl.value,
      autoFeedback: autoF.checked, autoRenew: autoR.checked,
    });
    // Re-arm every deal that has not been messaged yet against the new timings.
    const c = dealCfg(); const ds = store.get('ott_deals', []);
    ds.forEach((d) => { if (!d.fbSent || !d.rnSent) dealSchedule(d, c); });
    store.set('ott_deals', ds);
    toast('Deal settings saved'); redraw();
  };

  return el('details', { className: 'deal-set' },
    el('summary', {}, 'Follow-up settings'),
    el('div', { className: 'deal-set-body' },
      el('div', { className: 'fp-note' }, 'Placeholders: {name} {item} {days} {expiry} {amount} {link}'),
      lbl('Feedback link — fills {link}', link),
      el('div', { className: 'row' }, lbl('Feedback after (days)', fbDays), lbl('Renewal reminder (days before expiry)', rnLead)),
      lbl('Feedback message', fbTpl),
      lbl('Renewal message', rnTpl),
      chkRow(autoF, 'Send the feedback check-in automatically'),
      chkRow(autoR, 'Send the renewal reminder automatically'),
      el('button', { className: 'btn primary', style: { marginTop: '8px' }, onclick: save }, 'Save settings')));
}

function exportDealsCsv(ds) {
  if (!ds.length) return toast('No deals to export', 'err');
  const rows = ds.map((d) => ({
    name: d.name || '', number: d.number, item: d.item || '', amount: d.amount || 0,
    cost: d.cost || 0, profit: (Number(d.amount) || 0) - (Number(d.cost) || 0),
    validity_days: d.days, purchased: new Date(d.start).toISOString().slice(0, 10),
    expires: new Date(d.expires).toISOString().slice(0, 10),
    days_left: Math.ceil((d.expires - Date.now()) / DAY),
    feedback_sent: d.fbSent ? 'yes' : 'no', renewal_sent: d.rnSent ? 'yes' : 'no',
    status: d.expires <= Date.now() ? 'expired' : d.status, note: d.note || '',
  }));
  downloadCsv(BRAND.slug + '-deals.csv', rows, ['name', 'number', 'item', 'amount', 'cost', 'profit',
    'validity_days', 'purchased', 'expires', 'days_left', 'feedback_sent', 'renewal_sent', 'status', 'note']);
}


function promptModal(title, sub, def = '', okLabel = 'Add') {
  return new Promise((resolve) => {
    const inp = el('input', { value: def, placeholder: sub || '' });
    let settled = false;
    const done = (v) => { if (settled) return; settled = true; scrim.remove(); resolve(v); };
    const box = el('div', { className: 'modal-box' },
      el('h3', {}, title),
      sub ? el('div', { className: 'muted', style: { fontSize: '12.5px', marginTop: '-6px' } }, sub) : null,
      inp,
      el('div', { className: 'row' },
        el('button', { className: 'btn ghost', onclick: () => done(null) }, 'Cancel'),
        el('button', { className: 'btn primary', onclick: () => done(inp.value.trim() || null) }, okLabel)));
    const scrim = el('div', { className: 'modal-scrim', onclick: (e) => { if (e.target === scrim) done(null); } }, box);
    document.body.append(scrim);
    inp.focus(); inp.select();
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(inp.value.trim() || null); if (e.key === 'Escape') done(null); });
  });
}

// ================= broadcast helpers =================
const jidNumber = (jid) => String(jid || '').split('@')[0];
function personalize(text, rec) { return text.replace(/\[NAME\]/gi, (rec && rec.name) ? rec.name : jidNumber(rec && rec.jid || '')); }
function wrapSel(ta, before, after) {
  const s = ta.selectionStart, e = ta.selectionEnd, v = ta.value; const sel = v.slice(s, e) || 'text';
  ta.value = v.slice(0, s) + before + sel + after + v.slice(e);
  ta.focus(); ta.selectionStart = s + before.length; ta.selectionEnd = s + before.length + sel.length;
}
async function sendToJid(jid, text) {
  if (licLocked) return { ok: false, locked: true };
  if (optoutJid(jid)) return OPTOUT_RES;
  const body = JSON.stringify(spin(withSignature(text)));
  return waExec(`(async()=>{try{if(window.__ott_lic_locked)return{ok:false,locked:true};const r=await WPP.chat.sendTextMessage(${JSON.stringify(jid)},${body},{createChat:true,linkPreview:false});${sendResultSnippet()}if(r&&Number(r.ack)<0)return{ok:false,err:'ACK_'+r.ack};return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`).catch(e => ({ ok: false, err: String(e) }));
}
async function sendMediaToJid(jid, dataUrl, caption, filename) {
  if (licLocked) return { ok: false, locked: true };
  if (optoutJid(jid)) return OPTOUT_RES;
  const c = JSON.stringify(dataUrl), cap = JSON.stringify(spin(withSignature(caption || ''))), fn = JSON.stringify(filename || 'file');
  return waExec(`(async()=>{try{if(window.__ott_lic_locked)return{ok:false,locked:true};const r=await WPP.chat.sendFileMessage(${JSON.stringify(jid)},${c},{type:'auto',caption:${cap},filename:${fn},createChat:true});${sendResultSnippet()}if(r&&Number(r.ack)<0)return{ok:false,err:'ACK_'+r.ack};return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`).catch(e => ({ ok: false, err: String(e) }));
}
function checkList(items, preselect) {
  const all = chk(false);
  const head = el('label', { style: { flexDirection: 'row', alignItems: 'center', gap: '8px', fontWeight: '600' } }, all, `Select all (${items.length})`);
  const list = el('div', { className: 'checklist-body' });
  const rows = items.map(it => { const c = chk(!!(preselect && preselect.has(it.jid))); list.append(el('label', { className: 'checkrow' }, c, `${it.name || jidNumber(it.jid)} `, el('span', { className: 'muted', style: { fontSize: '11px' } }, jidNumber(it.jid)))); return { c, it }; });
  all.onchange = () => rows.forEach(x => x.c.checked = all.checked);
  return { node: el('div', {}, head, list), selected: () => rows.filter(x => x.c.checked).map(x => x.it) };
}
// Set of user-ids that are in the phone's contacts ("saved").
async function savedSet(accId) {
  const arr = await (accId ? (e) => waExecOn(accId, e) : waExec)(`(async()=>{try{${PH_RESOLVER};const c=await WPP.contact.list();var o=[];for(var i=0;i<c.length;i++){var x=c[i];if(!(x.isMyContact||x.isAddressBookContact))continue;var ph='';try{if(x.phoneNumber&&x.phoneNumber.user)ph=String(x.phoneNumber.user);}catch(e){}if(!ph)ph=await _ph(x.id);if(ph)o.push(ph);}return o}catch(e){return[]}})()`).catch(() => []);
  return new Set(arr);
}
// Injected resolver: WID -> real phone number, '' for privacy LIDs that can't be resolved.
// Injected into the webview and shared by the chat widget and the quick-reply bar.
//
// Both float over the bottom of the conversation on a layer above WhatsApp's own UI, so
// when WhatsApp opens the attach menu, emoji picker or a context menu in that same space,
// our elements sit on top and eat the clicks — the menu items look dead. __ottMenuOpen()
// reports whether one of those surfaces is up so callers can stand down, and __ottOnMenu()
// fires a callback as soon as the DOM changes rather than on the next poll.
const MENU_GUARD = `window.__ottMenuOpen=window.__ottMenuOpen||function(box){
  try{
    var sel='[role="menu"],[role="dialog"],[role="listbox"],[data-animate-dropdown-in="true"],[data-animate-modal-body="true"]';
    var ns=document.querySelectorAll(sel);
    for(var i=0;i<ns.length;i++){
      var n=ns[i];
      /* Skip our own surfaces. */
      if(n.id&&n.id.indexOf('ott-')===0)continue;
      if(n.closest&&n.closest('#ott-w,#ott-qr-bar'))continue;
      var r=n.getBoundingClientRect();
      if(r.width<60||r.height<60)continue;
      /* An element spanning almost the whole viewport is the app shell, not a popup. */
      if(r.width>innerWidth*0.9&&r.height>innerHeight*0.9)continue;
      /* Only stand down for something that actually covers us — an unrelated dialog
         elsewhere on screen is no reason to disappear. */
      if(!box)return true;
      if(r.left<box.right&&r.right>box.left&&r.top<box.bottom&&r.bottom>box.top)return true;
    }
  }catch(e){}
  return false;
};
/* Our strip and widget are position:fixed over the bottom of the conversation, so they
   cover the newest messages — the one place the user is actually reading. Padding the
   message scroller reserves that space instead, so WhatsApp scrolls its own content clear
   of us. Each caller registers its own height and the total is applied once. */
/* Cached: this runs on every DOM mutation, and #main holds thousands of divs once a
   conversation is loaded. Re-scanning each time made WhatsApp itself sluggish. */
window.__ottScroller=window.__ottScroller||function(){
  try{
    var c=window.__ottSc;
    if(c&&c.isConnected&&c.clientHeight>200)return c;
    var main=document.querySelector('#main'); if(!main)return (window.__ottSc=null);
    var ns=main.querySelectorAll('div');
    for(var i=0;i<ns.length;i++){
      var n=ns[i];
      if(n.clientHeight<200)continue;
      var oy=getComputedStyle(n).overflowY;
      if(oy==='auto'||oy==='scroll')return (window.__ottSc=n);
    }
  }catch(e){/* reserving space is an enhancement, never a hard requirement */}
  return (window.__ottSc=null);
};
window.__ottReserve=window.__ottReserve||function(key,px){
  var pads=window.__ottPads=window.__ottPads||{};
  pads[key]=px>0?px:0;
  var total=0; for(var k in pads)total+=pads[k];
  var s=window.__ottScroller(); if(!s)return;
  try{
    /* Re-apply after a re-render: the fresh node has no marker even though total is same. */
    if(s.getAttribute('data-ott-pad')===String(total))return;
    s.style.paddingBottom=total+'px';
    s.setAttribute('data-ott-pad',String(total));
    /* Deliberately NOT scrolling the list to follow the padding. Writing scrollTop fires a
       scroll event on WhatsApp's message pane, and WhatsApp dismisses an open popup on
       scroll — so pressing the attach button opened the menu and closed it again a frame
       later. Losing a few pixels of scroll position is worth a working attach button. */
  }catch(e){}
};
window.__ottOnMenu=window.__ottOnMenu||function(fn){
  var cbs=window.__ottMenuCbs=window.__ottMenuCbs||[];
  cbs.push(fn);
  if(window.__ottMenuObs)return;
  var t=0;
  var fire=function(){clearTimeout(t);t=setTimeout(function(){cbs.forEach(function(f){try{f();}catch(e){}});},40);};
  window.__ottMenuObs=new MutationObserver(fire);
  window.__ottMenuObs.observe(document.body,{childList:true,subtree:true});
  document.addEventListener('click',fire,true);
  document.addEventListener('keydown',fire,true);
};`;

const PH_RESOLVER = "async function _ph(id){try{if(!id)return '';if(id.server==='c.us')return id.user||'';if(id.server==='lid'){var f=(self.WPP&&WPP.whatsapp&&WPP.whatsapp.functions)||{};var names=['getPhoneNumber','getPnForLid','getCusFromLid','getUserFromLid','getPnFromLid'];for(var j=0;j<names.length;j++){var fn=f[names[j]];if(typeof fn==='function'){try{var r=await fn(id);if(r){if(r.user&&/^[0-9]+$/.test(r.user))return r.user;if(typeof r==='string'&&r.indexOf('@')>0){var u=r.split('@')[0];if(/^[0-9]+$/.test(u))return u;}}}catch(e){}}}return '';}return (id.user&&/^[0-9]+$/.test(id.user))?id.user:'';}catch(e){return '';}}";

// ================= tiny utils =================
function chk(checked) { return el('input', { type: 'checkbox', checked }); }
function statusTag(s) {
  const colors = { new: '#3b82f6', contacted: '#f59e0b', followup: '#8b5cf6', proposal: '#0ea5e9', won: '#12b866', lost: '#e5484d' };
  const labels = { new: 'New', contacted: 'Contacted', followup: 'Follow-up', proposal: 'Proposal', won: 'Won', lost: 'Lost' };
  const c = colors[s] || '#64727b';
  return el('span', { style: { background: c + '22', color: c, padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '.3px', whiteSpace: 'nowrap' } }, labels[s] || s || '');
}
// Lead temperature (type) pill.
function typeTag(t) {
  const colors = { new: '#3b82f6', hot: '#e5484d', warm: '#f59e0b', cold: '#06b6d4' };
  const c = colors[t] || '#64727b';
  return el('span', { style: { background: c + '22', color: c, padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '.3px', whiteSpace: 'nowrap' } }, t || 'new');
}
function chkRow(input, label) { return el('label', { style: { flexDirection: 'row', alignItems: 'center', gap: '10px' } }, input, label); }

// ================= WhatsApp Status =================
// Media lives in the userData file store. A few photos blow past localStorage, and
// store.set gives up before it ever writes the file, so this key never goes through it.
const STATUS_KEY = 'ott_status';
const STATUS_MAX_ITEMS = 12;
const STATUS_MAX_BYTES = 16 * 1024 * 1024;
let statusDoc = { packs: {} };
let statusReady = false;
let statusBusy = false;
let statusPrompt = null;
const statusHold = new Set();
let statusSaveChain = Promise.resolve();
let statusSaveTimer = null;

function blankStatusPack() {
  return { auto: true, text: '', includeText: true, items: [], lastDay: '', lastResult: '' };
}
function statusPack(accId) {
  if (!statusDoc.packs) statusDoc.packs = {};
  if (!statusDoc.packs[accId]) statusDoc.packs[accId] = blankStatusPack();
  return statusDoc.packs[accId];
}
async function loadStatusDoc() {
  if (statusReady) return statusDoc;
  try {
    const v = await ott.persistLoad(STATUS_KEY);
    if (v && typeof v === 'object' && v.packs) statusDoc = v;
  } catch (_) {}
  if (!statusDoc.packs) statusDoc = { packs: {} };
  statusReady = true;
  return statusDoc;
}
function saveStatusDoc() {
  clearTimeout(statusSaveTimer);
  const snap = statusDoc;
  statusSaveChain = statusSaveChain.then(() => ott.persistSave(STATUS_KEY, snap)).catch(() => {});
  return statusSaveChain;
}
function saveStatusSoon() {
  clearTimeout(statusSaveTimer);
  statusSaveTimer = setTimeout(() => saveStatusDoc(), 400);
}

// What gets posted, in order: the offer text, then each checked file.
// An unselected file stays in the library and is not part of the daily pack.
function statusItemsToPost(pack) {
  const p = pack || {};
  const text = String(p.text || '').trim();
  const out = [];
  if (p.includeText !== false && text) out.push({ kind: 'text', text: text });
  const list = p.items || [];
  for (let i = 0; i < list.length; i++) {
    const it = list[i];
    if (!it || it.selected === false || !it.data) continue;
    const video = it.kind === 'video' || String(it.data).indexOf('data:video') === 0;
    out.push({ kind: video ? 'video' : 'image', data: it.data, caption: String(it.caption || text || '') });
  }
  return out;
}

// Once per account per local day, and only after WhatsApp is actually connected.
function statusDayDecision(p) {
  const auto = !!(p && p.auto);
  const items = (p && p.items) || [];
  const lastDay = (p && p.lastDay) || '';
  const today = (p && p.today) || '';
  if (!auto) return 'skip';
  if (!items.length) return 'skip';
  if (lastDay && lastDay === today) return 'skip';
  if (!(p && p.connected)) return 'wait';
  return 'prompt';
}

// Deny is the only cancel. Dismiss hides the card; the timer still posts.
// A failed send does not mark the day, so the next connection asks again.
function statusPromptOutcome(action) {
  if (action === 'deny') return { post: false, markDay: true, result: 'denied', hide: true };
  if (action === 'dismiss') return { post: false, markDay: false, result: 'pending', hide: true };
  if (action === 'timeout') return { post: true, markDay: false, result: 'post', hide: true };
  if (action === 'posted') return { post: false, markDay: true, result: 'posted', hide: true };
  if (action === 'fail') return { post: false, markDay: false, result: 'failed', hide: true };
  return { post: false, markDay: false, result: 'noop', hide: false };
}

function markStatusDay(accId, result) {
  const pack = statusDoc.packs && statusDoc.packs[accId];
  if (!pack) return;
  const outcome = statusPromptOutcome(result === 'denied' ? 'deny' : 'posted');
  if (!outcome.markDay) return;
  pack.lastDay = localDay();
  pack.lastResult = outcome.result;
  saveStatusDoc();
}

function readStatusFile(f) {
  return new Promise((resolve) => {
    if (!f) return resolve({ err: 'read' });
    if (f.size > STATUS_MAX_BYTES) return resolve({ err: 'too-big', name: f.name });
    const reader = new FileReader();
    reader.onload = () => resolve({
      id: 'st' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: f.name,
      data: reader.result,
      kind: String(f.type || '').indexOf('video') === 0 ? 'video' : 'image',
      selected: true,
      caption: '',
    });
    reader.onerror = () => resolve({ err: 'read', name: f.name });
    reader.readAsDataURL(f);
  });
}

async function postStatusItem(accId, item) {
  let expr;
  if (item.kind === 'text') {
    const body = JSON.stringify(String(item.text || ''));
    expr = `(async()=>{try{if(window.__ott_lic_locked)return{ok:false,locked:true};if(!WPP.status||!WPP.status.sendTextStatus)return{ok:false,err:'Status is not available on this WhatsApp yet'};await WPP.status.sendTextStatus(${body},{backgroundColor:'#0b3d2e',font:2});return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`;
  } else {
    const data = JSON.stringify(item.data);
    const cap = JSON.stringify(item.caption || '');
    const api = item.kind === 'video' ? 'sendVideoStatus' : 'sendImageStatus';
    expr = `(async()=>{try{if(window.__ott_lic_locked)return{ok:false,locked:true};if(!WPP.status||!WPP.status.${api})return{ok:false,err:'Status is not available on this WhatsApp yet'};await WPP.status.${api}(${data},{caption:${cap}});return{ok:true}}catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`;
  }
  try { return await waExecOn(accId, expr); } catch (e) { return { ok: false, err: String(e.message || e) }; }
}

async function postStatusPack(accId, pack) {
  const items = statusItemsToPost(pack);
  let sent = 0, fail = 0, err = '';
  for (let i = 0; i < items.length; i++) {
    if (licLocked) return { ok: false, locked: true, sent, fail, err: 'licence_locked' };
    const r = await postStatusItem(accId, items[i]);
    if (licLocked) return { ok: false, locked: true, sent, fail, err: 'licence_locked' };
    if (r && r.ok) sent++;
    else { fail++; err = (r && r.err) || 'failed'; }
    if (i < items.length - 1) { await sleep(2000); if (licLocked) return { ok: false, locked: true, sent, fail, err: 'licence_locked' }; }
  }
  return { ok: sent > 0 && fail === 0, sent, fail, err };
}

function cancelStatusPrompt(accId) {
  if (!statusPrompt) return;
  if (accId && statusPrompt.accId !== accId) return;
  statusPrompt.cancelled = true;
  clearInterval(statusPrompt.iv);
  try { statusPrompt.scrim.remove(); } catch (_) {}
  statusPrompt = null;
}

async function runDailyPost(accId) {
  if (licLocked) return;
  if (statusBusy) return;
  statusBusy = true;
  const pack = statusDoc.packs && statusDoc.packs[accId];
  if (!pack) { statusBusy = false; return; }
  const r = await postStatusPack(accId, pack);
  if (licLocked || (r && r.locked)) { statusBusy = false; return; }
  if (r.ok) {
    markStatusDay(accId, 'posted');
    toast('Daily status posted (' + r.sent + ')');
  } else {
    // Still connected, so without this the next poll would raise the popup again immediately.
    // The hold lifts once that account drops offline; the next time it connects, it asks again.
    statusHold.add(accId);
    toast('Status was not posted' + (r.err ? ': ' + r.err : ''), 'err');
  }
  statusBusy = false;
  if (openFeatureId === 'status') refreshPanel('status');
  maybeStatusPrompt();
}

function showStatusPrompt(acc) {
  if (statusPrompt || statusBusy) return;
  const pack = statusDoc.packs && statusDoc.packs[acc.id];
  const n = statusItemsToPost(pack).length;
  let left = 30;
  const count = el('div', { className: 'status-count' }, '30');
  const card = el('div', { className: 'alarm-card' },
    el('div', { className: 'alarm-ring' }, el('span', {}, '\u25CF')),
    el('h2', { className: 'alarm-title' }, 'Uploaded daily task status for today'),
    el('div', { className: 'alarm-date' }, (acc.name || 'WhatsApp') + ' \u00b7 ' + n + (n === 1 ? ' update' : ' updates')),
    count,
    el('div', { className: 'muted', style: { fontSize: '13px', marginTop: '6px' } }, 'Posts when the timer ends. Deny to skip today.'),
    el('div', { className: 'row', style: { justifyContent: 'center', marginTop: '14px' } },
      el('button', { className: 'btn status-deny', onclick: () => deny() }, 'Deny'),
      el('button', { className: 'btn ghost', onclick: () => dismiss() }, 'Dismiss')));
  const scrim = el('div', { className: 'alarm-scrim' }, card);
  const state = { accId: acc.id, cancelled: false, dismissed: false, scrim, iv: null };
  function deny() {
    if (state.cancelled) return;
    state.cancelled = true;
    clearInterval(state.iv);
    try { scrim.remove(); } catch (_) {}
    if (statusPrompt === state) statusPrompt = null;
    markStatusDay(acc.id, 'denied');
    toast('Today\u2019s status was not posted');
    maybeStatusPrompt();
  }
  function dismiss() {
    state.dismissed = true;
    try { scrim.remove(); } catch (_) {}
  }
  state.iv = setInterval(() => {
    if (state.cancelled) return;
    left -= 1;
    if (!state.dismissed) count.textContent = String(Math.max(0, left));
    if (left > 0) return;
    clearInterval(state.iv);
    if (state.cancelled) return;
    try { scrim.remove(); } catch (_) {}
    if (statusPrompt === state) statusPrompt = null;
    if (statusPromptOutcome('timeout').post) runDailyPost(acc.id);
  }, 1000);
  statusPrompt = state;
  document.body.append(scrim);
}

function maybeStatusPrompt() {
  if (licLocked || !statusReady || statusBusy || statusPrompt) return;
  const today = localDay();
  for (let i = 0; i < accounts.length; i++) {
    const acc = accounts[i];
    if (statusHold.has(acc.id)) {
      if (statusMap[acc.id] !== 'connected') statusHold.delete(acc.id);
      continue;
    }
    if (statusMap[acc.id] !== 'connected') continue;
    const pack = statusDoc.packs && statusDoc.packs[acc.id];
    if (!pack) continue;
    const decision = statusDayDecision({
      auto: pack.auto,
      items: statusItemsToPost(pack),
      lastDay: pack.lastDay || '',
      today: today,
      connected: true,
    });
    if (decision === 'prompt') { showStatusPrompt(acc); return; }
  }
}

function statusThumb(it) {
  if (it.kind === 'video') return el('span', { className: 'status-file' }, 'Video');
  const img = el('img', { className: 'status-thumb', alt: '' });
  img.src = it.data;
  return img;
}

RENDER.status = (b) => {
  b.append(el('div', { className: 'muted' }, 'Loading\u2026'));
  loadStatusDoc().then(() => drawStatusPanel(b));
};

function drawStatusPanel(b) {
  b.innerHTML = '';
  if (!activeId) {
    b.append(el('div', { className: 'fp-note' }, 'Add a WhatsApp account first. Status posts from the account that is open.'));
    return;
  }
  const acc = accounts.find((a) => a.id === activeId);
  const pack = statusPack(activeId);
  pack.items = pack.items || [];

  const auto = chk(pack.auto !== false);
  const text = el('textarea', { placeholder: 'Offer text \u2014 posted as its own status, and used as the caption on media', value: pack.text || '' });
  const includeText = chk(pack.includeText !== false);
  const list = el('div', { className: 'rules' });
  const last = el('div', { className: 'fp-note' });
  const countLbl = el('span', { className: 'muted', style: { fontSize: '12.5px', alignSelf: 'center' } }, '');
  const postBtn = el('button', { className: 'btn primary' }, 'Post all to Status');

  const paintLast = () => {
    if (!pack.lastDay) last.textContent = 'Not posted yet. With auto-post on, the next time this account connects you get 30 seconds to deny it.';
    else if (pack.lastResult === 'denied') last.textContent = 'Skipped on ' + pack.lastDay + '. It will ask again tomorrow.';
    else last.textContent = 'Posted on ' + pack.lastDay + '.';
  };
  const drawItems = () => {
    list.innerHTML = '';
    countLbl.textContent = pack.items.length + ' / ' + STATUS_MAX_ITEMS;
    if (!pack.items.length) {
      list.append(el('div', { className: 'muted empty-state' }, 'No media yet. Upload images or videos, then tick the ones to post.'));
      return;
    }
    pack.items.forEach((it, i) => {
      const on = chk(it.selected !== false);
      on.onchange = () => { it.selected = on.checked; saveStatusDoc(); };
      const cap = el('input', { placeholder: 'Caption (blank uses the offer text)', value: it.caption || '' });
      cap.oninput = () => { it.caption = cap.value; saveStatusSoon(); };
      list.append(el('div', { className: 'qr-item', style: { alignItems: 'flex-start' } },
        on,
        statusThumb(it),
        el('div', { className: 'txt' },
          el('b', {}, it.name || (it.kind === 'video' ? 'Video' : 'Image')),
          cap),
        el('button', { className: 'btn small ghost', onclick: () => { pack.items.splice(i, 1); drawItems(); saveStatusDoc(); } }, '\u2715')));
    });
  };

  auto.onchange = () => { pack.auto = auto.checked; saveStatusDoc(); };
  text.oninput = () => { pack.text = text.value; saveStatusSoon(); };
  includeText.onchange = () => { pack.includeText = includeText.checked; saveStatusDoc(); };

  const inp = el('input', { type: 'file', accept: 'image/*,video/*', multiple: true, style: { display: 'none' } });
  inp.onchange = async (e) => {
    const files = [...(e.target.files || [])];
    e.target.value = '';
    for (const f of files) {
      if (pack.items.length >= STATUS_MAX_ITEMS) { toast('Up to ' + STATUS_MAX_ITEMS + ' files', 'err'); break; }
      const row = await readStatusFile(f);
      if (row.err === 'too-big') { toast((row.name || 'File') + ' is over 16 MB', 'err'); continue; }
      if (row.err) { toast('Could not read ' + (row.name || 'that file'), 'err'); continue; }
      pack.items.push(row);
    }
    drawItems();
    saveStatusDoc();
  };

  postBtn.onclick = async () => {
    const items = statusItemsToPost(pack);
    if (!items.length) return toast('Add an offer or select media', 'err');
    if (!(await isConnectedOn(activeId))) return toast('WhatsApp not linked', 'err');
    cancelStatusPrompt(activeId);
    statusBusy = true;
    postBtn.disabled = true;
    postBtn.textContent = 'Posting\u2026';
    const r = await postStatusPack(activeId, pack);
    statusBusy = false;
    postBtn.disabled = false;
    postBtn.textContent = 'Post all to Status';
    if (r.ok) {
      markStatusDay(activeId, 'posted');
      paintLast();
      toast('Posted ' + r.sent + ' status update' + (r.sent === 1 ? '' : 's'));
    } else {
      statusHold.add(activeId);
      toast('Status was not posted' + (r.err ? ': ' + r.err : ''), 'err');
    }
  };

  paintLast();
  drawItems();
  b.append(
    el('div', { className: 'fp-note' }, 'Posts to the WhatsApp status of ' + ((acc && acc.name) || 'this account') + '. Tick the media to include. Post all sends the offer text and every ticked file, one after another.'),
    chkRow(auto, 'Auto-post daily when this account connects'),
    lbl('Offer text', text),
    chkRow(includeText, 'Also post the offer as a text status'),
    el('div', { className: 'row' },
      el('button', { className: 'btn', onclick: () => inp.click() }, 'Upload media'),
      countLbl),
    inp,
    list,
    postBtn,
    last);
}

// ================= Backup & Restore =================
// One file format shared with the WA-CRM Chrome extension, so a backup taken on either
// side restores into the other. Desktop keys are ott_*, the extension's are wa_*; the
// map below is what makes them interchangeable.
const BACKUP_MAP = [
  ['ott_leads', 'wa_leads', 'Leads'],
  ['ott_quick', 'wa_quick', 'Quick replies'],
  ['ott_invoice_cfg', 'wa_business', 'Business details'],
  ['ott_invoices', null, 'Invoices'],
  ['ott_invoice_items', null, 'Saved invoice items'],
  ['ott_reminders', 'wa_reminders', 'Reminders'],
  ['ott_schedule', 'wa_scheduled', 'Scheduled messages'],
  ['ott_memberadd', null, 'Add-member jobs'],
  ['ott_lead_seqs', 'wa_funnels', 'Follow-up sequences'],
  ['ott_offers', null, 'Auto offer posts'],
  ['ott_sig', null, 'Message signature'],
  ['ott_optout', null, 'STOP opt-out list'],
  ['ott_notes', 'wa_notes', 'Chat notes'],
  ['ott_books', 'wa_books', 'Sales, purchases & expenses'],
  ['ott_deals', 'wa_deals', 'Deals & renewals'],
  ['ott_deal_cfg', 'wa_deal_cfg', 'Deal follow-up settings'],
  ['ott_status', null, 'WhatsApp status'],
  ['ott_audiences', null, 'Saved broadcast audiences'],
  ['ott_sent_log', null, 'Broadcast send history (7-day skip)'],
];
const bkCount = (v) => (Array.isArray(v) ? v.length : (v && typeof v === 'object' ? Object.keys(v).length : (v ? 1 : 0)));

function backupValue(dk) {
  if (dk === 'ott_status') return statusReady ? statusDoc : null;
  return store.get(dk, null);
}
function mergeStatusDoc(cur, incoming) {
  const out = { packs: Object.assign({}, (cur && cur.packs) || {}) };
  const packs = (incoming && incoming.packs) || {};
  Object.keys(packs).forEach((id) => {
    const a = out.packs[id];
    const b = packs[id];
    if (!a) { out.packs[id] = b; return; }
    const seen = new Set((a.items || []).map((x) => x.id || x.name));
    out.packs[id] = Object.assign({}, a, b, {
      items: (a.items || []).concat((b.items || []).filter((x) => !seen.has(x.id || x.name))),
    });
  });
  return out;
}
function collectBackup() {
  const data = {}; const compat = {};
  for (const [dk, wk] of BACKUP_MAP) {
    const v = backupValue(dk);
    if (v == null) continue;
    data[dk] = v;
    if (wk) compat[wk] = v;
  }
  return {
    app: 'WA-CRM', kind: 'backup', version: 1, platform: 'desktop',
    exportedAt: new Date().toISOString(), data, compat,
  };
}

// Accept a file written by either product.
function readBackup(payload) {
  if (!payload || payload.app !== 'WA-CRM' || (!payload.data && !payload.compat)) return null;
  const src = payload.data || {};
  const ext = payload.compat || payload.data || {};
  const out = {};
  for (const [dk, wk] of BACKUP_MAP) {
    if (dk in src) out[dk] = src[dk];
    else if (wk && wk in ext) out[dk] = ext[wk];
  }
  return Object.keys(out).length ? out : null;
}

function bkMerge(key, incoming) {
  const cur = store.get(key, Array.isArray(incoming) ? [] : null);
  if (Array.isArray(cur) && Array.isArray(incoming)) {
    const idOf = (x) => String((x && (x.number || x.id || x.title || x.name)) || JSON.stringify(x));
    const seen = new Set(cur.map(idOf));
    return cur.concat(incoming.filter((x) => !seen.has(idOf(x))));
  }
  if (cur && typeof cur === 'object' && incoming && typeof incoming === 'object') return Object.assign({}, cur, incoming);
  return incoming;
}

RENDER.backup = (b) => {
  const stats = el('div', { className: 'log', style: { maxHeight: '220px' } });
  BACKUP_MAP.forEach(([dk, , label]) => {
    line(stats, `${label}: ${bkCount(backupValue(dk))}`);
  });

  const msg = el('div', { className: 'muted', style: { fontSize: '12.5px', minHeight: '20px', marginTop: '10px' } });

  const doExport = async () => {
    const json = JSON.stringify(collectBackup(), null, 2);
    const r = await ott.backupSave(json);
    if (!r || r.canceled) return;
    if (r.ok) {
      msg.textContent = `Saved to ${r.path} (${Math.max(1, Math.round(r.bytes / 1024))} KB).`;
      toast('Backup saved');
    } else {
      msg.textContent = 'Could not save: ' + (r.err || 'unknown error');
    }
  };

  const doImport = async (mode) => {
    const f = await ott.backupOpen();
    if (!f || f.canceled) return;
    if (!f.ok) { msg.textContent = 'Could not read that file: ' + (f.err || ''); return; }
    let payload;
    try { payload = JSON.parse(f.json); } catch (e) { msg.textContent = 'That file is not a ' + BRAND.name + ' backup.'; return; }
    const incoming = readBackup(payload);
    if (!incoming) { msg.textContent = 'That file is not a ' + BRAND.name + ' backup.'; return; }

    const summary = BACKUP_MAP.filter(([dk]) => dk in incoming)
      .map(([dk, , label]) => `${label}: ${bkCount(incoming[dk])}`).join('\n');
    const where = payload.platform === 'desktop' ? 'the desktop app' : 'the Chrome extension';
    const verb = mode === 'replace' ? 'REPLACE everything currently stored' : 'ADD to what is already stored';
    if (!(await confirmModal(
      mode === 'replace' ? 'Replace with this backup?' : 'Merge this backup?',
      `From ${where}, taken ${String(payload.exportedAt || '').slice(0, 10)}.\n\n${summary}\n\nThis will ${verb}.`,
      mode === 'replace' ? 'Replace' : 'Merge'
    ))) return;

    for (const [dk] of BACKUP_MAP) {
      if (!(dk in incoming)) continue;
      if (dk === 'ott_status') {
        statusDoc = mode === 'replace' ? incoming.ott_status : mergeStatusDoc(statusDoc, incoming.ott_status);
        if (!statusDoc.packs) statusDoc = { packs: {} };
        statusReady = true;
        await saveStatusDoc();
        continue;
      }
      store.set(dk, mode === 'replace' ? incoming[dk] : bkMerge(dk, incoming[dk]));
    }
    // The restored leads may be older than the last sync, so fetch everything once more.
    cfPatch(CommentFlow.freshSync); rebuildCfAudience(); if (cfConnected) cfSchedule(5000);
    msg.textContent = 'Restored.';
    toast('Backup restored');
    refreshPanel('backup');
  };

  b.append(
    el('div', { className: 'muted', style: { fontSize: '12.5px', marginBottom: '14px', lineHeight: '1.6' } },
      'Your leads, invoices and saved replies live on this computer. Export a backup before '
      + 'changing machine, then import it on the new one. The same file works in the '
      + 'companion Chrome extension, and a backup taken there restores here.'),
    lbl('What is stored right now', stats),
    el('div', { className: 'row' },
      el('button', { className: 'btn primary', onclick: doExport }, 'Save a backup file'),
      el('button', { className: 'btn ghost', onclick: () => doImport('merge') }, 'Merge from a file'),
      el('button', { className: 'btn ghost', onclick: () => doImport('replace') }, 'Replace from a file')),
    msg,
    el('div', { className: 'muted', style: { fontSize: '12px', marginTop: '16px', lineHeight: '1.6' } },
      'Your licence key is not included. A licence belongs to the machine it was activated on '
      + '— enter your key on the new computer and this data will be waiting.'));
};

function lbl(t, c) { return el('label', {}, t, c); }
// Tabs for a small <select> that switches a panel's view. The select stays in the DOM
// (hidden) so every existing mode.value / mode.onchange keeps working unchanged.
function segOf(sel) {
  const wrap = el('div', { className: 'fp-seg', role: 'tablist' });
  const draw = () => {
    wrap.querySelectorAll('button').forEach((b) => b.classList.toggle('active', b.dataset.v === sel.value));
  };
  [...sel.options].forEach((o) => wrap.append(el('button', { type: 'button', role: 'tab', textContent: o.textContent, onclick: () => {
    if (sel.value === o.value) return;
    sel.value = o.value; draw();
    if (sel.onchange) sel.onchange(); else sel.dispatchEvent(new Event('change'));
  } })));
  wrap.querySelectorAll('button').forEach((b, i) => { b.dataset.v = sel.options[i].value; });
  sel.style.display = 'none'; wrap.append(sel); draw();
  return wrap;
}
function line(box, text, cls) { const s = el('span', cls ? { className: cls } : {}); s.textContent = text + '\n'; box.append(s); box.scrollTop = box.scrollHeight; }
function quickInsert(target) {
  const qs = store.get('ott_quick', []);
  if (!qs.length) return el('div', {});
  const sel = el('select', { onchange: (e) => { if (e.target.value !== '') { target.value = qs[+e.target.value].text; e.target.value = ''; } } });
  sel.append(el('option', { value: '' }, 'Insert quick reply…'));
  qs.forEach((q, i) => sel.append(el('option', { value: String(i) }, q.title || q.text.slice(0, 30))));
  return sel;
}
async function safe(fn) { try { return await fn(); } catch { return null; } }
function hash(s) { let h = 0; for (let i = 0; i < s.length; i++) { h = (h << 5) - h + s.charCodeAt(i); h |= 0; } return h; }

// ================= Add Members (group / community, daily quota) =================
function localDay(d) {
  const x = d || new Date();
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}
function hmNow() {
  const d = new Date();
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
function parseMemberNumbers(text) {
  const seen = new Set();
  const out = [];
  for (const raw of String(text || '').split(/[\r\n,;]+/)) {
    const n = digits(raw);
    if (n.length < 10 || n.length > 15) continue;
    if (seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}
function memberJobs() { return store.get('ott_memberadd', []); }
function saveMemberJobs(arr) { store.set('ott_memberadd', arr); }

async function loadGroupsAndCommunities() {
  if (!(await isConnected())) { toast('WhatsApp not linked', 'err'); return []; }
  return waExec(`(async()=>{try{
    const g=await window.__ottListGroups();
    return g.map(x=>{
      const md=x.groupMetadata||{};
      const community=!!(x.isParentGroup||md.isParentGroup||x.parentGroup);
      return {id:x.id&&x.id._serialized,name:md.subject||x.name||x.formattedTitle||'',community:community};
    }).filter(x=>x.id);
  }catch(e){return[]}})()`).catch(() => []);
}

async function addOneMember(accId, gid, number) {
  if (licLocked) return { ok: false, locked: true };
  const id = digits(number) + '@c.us';
  return waExecOn(accId, `(async()=>{try{
    if(window.__ott_lic_locked)return {ok:false,locked:true};
    var pid=${JSON.stringify(id)};
    try{
      var ex=await WPP.contact.queryExists(pid);
      if(ex===false||(ex&&ex.exists===false)) return {ok:false,err:'not on WhatsApp'};
    }catch(e){}
    if(window.__ott_lic_locked)return {ok:false,locked:true};
    var r=await WPP.group.addParticipants(${JSON.stringify(gid)},[pid]);
    var info=r&&(r[pid]||r[Object.keys(r)[0]]||r);
    var code=info&&(info.code||info.status);
    if(code&&code!==200&&code!==409) return {ok:false,err:String((info&&(info.message||info.text))||('code '+code))};
    return {ok:true};
  }catch(e){return{ok:false,err:String(e&&e.message||e)}}})()`).catch((e) => licLocked ? ({ ok: false, locked: true }) : ({ ok: false, err: String(e) }));
}

let _memberAddBusy = false;
async function memberAddTick() {
  if (licLocked) return;
  if (_memberAddBusy) return;
  const jobs = memberJobs();
  const job = jobs.find((j) => j.status === 'running' && (j.remaining || []).length);
  if (!job) return;
  const today = localDay();
  if (job.lastRunDay !== today) {
    job.todayAdded = 0;
    job.lastRunDay = today;
    saveMemberJobs(jobs);
  }
  const limit = Math.max(1, Number(job.dailyLimit) || 20);
  if ((job.todayAdded || 0) >= limit) return;
  if (hmNow() < (job.time || '00:00')) return;
  const gapMs = Math.max(3, Number(job.gapSec) || 15) * 1000;
  if (job.lastAddAt && Date.now() - job.lastAddAt < gapMs) return;
  const connected = await isConnectedOn(job.accId);
  if (licLocked || !connected) return;

  _memberAddBusy = true;
  try {
    const number = job.remaining[0];
    const r = await addOneMember(job.accId, job.groupJid, number);
    if (r && r.locked) return;
    if (licLocked && !(r && r.ok)) return;
    job.remaining = job.remaining.slice(1);
    job.done = job.done || [];
    job.done.push({ n: number, ok: !!r.ok, err: r.ok ? '' : (r.err || 'failed'), at: Date.now() });
    if (job.done.length > 500) job.done = job.done.slice(-500);
    job.todayAdded = (job.todayAdded || 0) + 1;
    job.lastAddAt = Date.now();
    job.ok = (job.ok || 0) + (r.ok ? 1 : 0);
    job.fail = (job.fail || 0) + (r.ok ? 0 : 1);
    if (!job.remaining.length) job.status = 'done';
    saveMemberJobs(jobs);
    if (openFeatureId === 'memberadd') refreshPanel('memberadd');
  } finally {
    _memberAddBusy = false;
  }
}

RENDER.memberadd = (b) => {
  const acc = accounts.find((a) => a.id === activeId);
  const gsel = el('select');
  gsel.append(el('option', { value: '' }, 'Load groups first'));
  const nums = el('textarea', {
    placeholder: 'One number per line, with country code\n9198XXXXXXXX\n9715XXXXXXX',
    style: { minHeight: '140px', fontFamily: 'JetBrains Mono, monospace' },
  });
  const time = el('input', { type: 'time', value: '10:00' });
  const daily = el('input', { type: 'number', value: '20', min: '1', max: '200', style: { maxWidth: '90px' } });
  const gap = el('input', { type: 'number', value: '15', min: '3', max: '300', style: { maxWidth: '90px' } });
  const count = el('div', { className: 'muted', style: { fontSize: '12.5px' } }, '0 numbers');
  const list = el('div', { className: 'rules' });
  const logBox = el('div', { className: 'log' });

  const recount = () => {
    const n = parseMemberNumbers(nums.value).length;
    count.textContent = n ? n + ' unique numbers (country code required)' : '0 numbers';
  };
  nums.addEventListener('input', recount);

  const draw = () => {
    list.innerHTML = '';
    logBox.innerHTML = '';
    const jobs = memberJobs().filter((j) => j.accId === activeId).reverse();
    if (!jobs.length) list.append(el('div', { className: 'muted empty-state' }, 'No add-member jobs yet.'));
    jobs.forEach((j) => {
      const left = (j.remaining || []).length;
      const total = left + (j.done || []).length;
      const today = j.lastRunDay === localDay() ? (j.todayAdded || 0) : 0;
      list.append(el('div', { className: 'qr-item' },
        el('div', { className: 'txt' },
          el('b', {}, j.groupName || j.groupJid),
          el('div', { className: 'muted', style: { fontSize: '12px' } },
            `${j.kind === 'community' ? 'Community' : 'Group'} · daily ${j.time} · ${j.dailyLimit}/day · gap ${j.gapSec}s · ${j.status}`),
          el('div', { className: 'muted', style: { fontSize: '12px' } },
            `${(j.ok || 0)} added · ${(j.fail || 0)} failed · ${left} waiting · today ${today}/${j.dailyLimit}`)),
        el('div', { className: 'row' },
          j.status === 'running'
            ? el('button', { className: 'btn small ghost', onclick: () => { j.status = 'paused'; saveMemberJobs(memberJobs()); draw(); } }, 'Pause')
            : (left && j.status !== 'done'
              ? el('button', { className: 'btn small', onclick: () => { j.status = 'running'; saveMemberJobs(memberJobs()); draw(); toast('Job resumed'); } }, 'Resume')
              : null),
          el('button', { className: 'btn small ghost', onclick: () => {
            saveMemberJobs(memberJobs().filter((x) => x.id !== j.id)); draw();
          } }, 'Remove'))));
      (j.done || []).slice(-8).reverse().forEach((d) => {
        line(logBox, `${d.ok ? '✓' : '✗'} ${d.n}${d.ok ? '' : ' — ' + (d.err || 'failed')}`, d.ok ? 'ok' : 'bad');
      });
    });
  };

  b.append(
    el('div', { className: 'fp-note' },
      'Adds numbers to a group or community you admin. Runs every day at the time you set, '
      + 'up to the daily limit, with a gap between each add. Keep the gap high to stay safe. '
      + 'Numbers must include the country code. The app must stay open.'),
    el('div', { className: 'row' },
      el('button', { className: 'btn', onclick: async () => {
        gsel.innerHTML = '';
        gsel.append(el('option', { value: '' }, 'Loading…'));
        const gs = await loadGroupsAndCommunities();
        gsel.innerHTML = '';
        if (!gs.length) { gsel.append(el('option', { value: '' }, 'No groups found')); return; }
        gs.forEach((g) => {
          const o = el('option', { value: g.id }, (g.community ? 'Community · ' : 'Group · ') + (g.name || g.id));
          o.setAttribute('data-kind', g.community ? 'community' : 'group');
          gsel.append(o);
        });
        toast(gs.length + ' groups / communities loaded');
      } }, 'Load groups & communities')),
    lbl('Group or community', gsel),
    lbl('Numbers (with country code)', nums),
    el('div', { className: 'row' }, importBtn(nums), count),
    el('div', { className: 'row' },
      lbl('Start each day at', time),
      lbl('Daily limit', daily),
      lbl('Gap (seconds)', gap)),
    el('button', { className: 'btn primary', onclick: () => {
      const gid = gsel.value;
      if (!gid) return toast('Load and pick a group or community', 'err');
      const numbers = parseMemberNumbers(nums.value);
      if (!numbers.length) return toast('Add numbers with country code (txt, csv, or paste)', 'err');
      const opt = gsel.options[gsel.selectedIndex];
      const kind = (opt && opt.getAttribute('data-kind')) || 'group';
      const jobs = memberJobs();
      jobs.push({
        id: 'm' + Date.now(),
        accId: activeId,
        accName: acc ? acc.name : '',
        groupJid: gid,
        groupName: opt ? opt.textContent : gid,
        kind,
        remaining: numbers,
        done: [],
        time: time.value || '10:00',
        dailyLimit: Math.max(1, +daily.value || 20),
        gapSec: Math.max(3, +gap.value || 15),
        status: 'running',
        todayAdded: 0,
        lastRunDay: '',
        lastAddAt: 0,
        ok: 0,
        fail: 0,
      });
      saveMemberJobs(jobs);
      nums.value = '';
      recount();
      draw();
      toast(`Job saved · ${numbers.length} numbers · ${time.value || '10:00'} daily`);
    } }, 'Start daily add'),
    el('div', { style: { borderTop: '1px solid var(--line)', margin: '8px 0' } }),
    lbl('Jobs', list),
    lbl('Recent results', logBox));
  draw();
};

// ================= Group Member Extractor =================
// Pulls members from groups/communities you have joined. Admin is not required —
// a public group you are added to is enough. WhatsApp may hide some numbers as LIDs.
RENDER.groupextract = (b) => {
  let picker = null;
  let rows = [];
  const holder = el('div', {});
  const skipMe = chk(true);
  const stats = el('div', { className: 'muted', style: { fontSize: '12.5px' } }, '');
  const out = el('div', { className: 'log' });

  const load = async () => {
    holder.innerHTML = '<div class="muted">Loading groups you are in…</div>';
    const groups = await loadGroupsAndCommunities();
    holder.innerHTML = '';
    if (!groups.length) {
      holder.append(el('div', { className: 'muted empty-state' }, 'No groups found. Join a public group on this WhatsApp account first.'));
      return;
    }
    picker = checkList(groups.map((g) => ({
      jid: g.id,
      name: (g.community ? 'Community · ' : 'Group · ') + (g.name || g.id),
    })));
    holder.append(picker.node);
    toast(groups.length + ' groups loaded');
  };

  async function myNumber(waExec) {
    return waExec("(async()=>{try{var u=WPP.conn.getMyUserId();return (u&&u.user)||''}catch(e){return ''}})()").catch(() => '');
  }
  async function savedNumbers(accId) { return savedSet(accId); }

  async function run() {
    const sel = picker ? picker.selected() : [];
    if (!sel.length) return toast('Select at least one group', 'err');
    if (!(await isConnected())) return toast('WhatsApp not linked', 'err');
    const t = bgBegin('groupextract', b, `Extracting ${sel.length} groups`); if (!t) return;
    try { await extractRun(t, sel); } finally { bgEnd(t); }
  }
  async function extractRun(t, sel) {
    const waExec = t.exec;
    out.innerHTML = '';
    line(out, 'Extracting members…');
    rows = [];
    let skipped = 0;
    const seen = new Set();
    const me = skipMe.checked ? await myNumber(waExec) : '';
    const saved = await savedNumbers(t.acc);
    for (const g of sel) {
      if (t.stopped) { line(out, 'Stopped.', 'bad'); break; }
      const ms = await waExec(`(async()=>{try{${PH_RESOLVER};
        const p=await WPP.group.getParticipants(${JSON.stringify(g.jid)});
        var o=[];
        for(var i=0;i<p.length;i++){
          var x=p[i]||{};
          var id=x.id||x;
          var ph=await _ph(id);
          var ct=x.contact||{};
          o.push({
            number:ph||'',
            name:ct.name||ct.pushname||x.name||x.pushname||'',
            admin:!!(x.isAdmin||x.isSuperAdmin),
            owner:!!x.isSuperAdmin
          });
        }
        return o;
      }catch(e){return[]}})()`).catch(() => []);
      if (licLocked) { line(out, 'Stopped — licence expired', 'bad'); break; }
      let got = 0;
      for (const m of (ms || [])) {
        if (me && m.number === me) continue;
        if (!m.number) { skipped++; continue; }
        if (seen.has(m.number)) continue;
        seen.add(m.number);
        rows.push({
          number: m.number,
          name: m.name || '',
          role: m.owner ? 'owner' : (m.admin ? 'admin' : 'member'),
          group: g.name || '',
          saved: saved.has(m.number),
        });
        got++;
      }
      line(out, `${g.name || g.jid}: ${got} numbers` + ((ms && ms.length > got) ? ` (${ms.length} listed)` : ''));
    }
      if (licLocked) return;
    stats.textContent = `${rows.length} unique numbers`
      + (skipped ? ` · ${skipped} hidden by WhatsApp privacy` : '');
    out.innerHTML = '';
    rows.slice(0, 400).forEach((r) => {
      line(out, `${r.number}${r.name ? ' · ' + r.name : ''} · ${r.role}${r.saved ? ' · saved' : ''}`, 'ok');
    });
    if (rows.length > 400) line(out, `…and ${rows.length - 400} more`);
    if (skipped) line(out, `(${skipped} skipped — number hidden by WhatsApp privacy/LID)`, 'bad');
    if (!rows.length) toast('No usable numbers (privacy LIDs or empty group)', 'err');
    else toast(`Extracted ${rows.length} members`);
  }

  function exportCsv() {
    if (!rows.length) return toast('Extract first', 'err');
    downloadCsv(BRAND.slug + '-group-members.csv', rows, ['number', 'name', 'role', 'group', 'saved']);
    toast(`Exported ${rows.length} to CSV`);
  }
  function exportGoogle() {
    if (!rows.length) return toast('Extract first', 'err');
    const cols = ['First Name', 'Middle Name', 'Last Name', 'Phonetic First Name', 'Phonetic Middle Name', 'Phonetic Last Name', 'Name Prefix', 'Name Suffix', 'Nickname', 'File As', 'Organization Name', 'Organization Title', 'Organization Department', 'Birthday', 'Notes', 'Photo', 'Labels', 'Phone 1 - Label', 'Phone 1 - Value'];
    const g = rows.map((r) => {
      const o = {}; cols.forEach((c) => (o[c] = ''));
      o['First Name'] = r.name || r.number;
      o['Notes'] = r.group || '';
      o['Labels'] = '* myContacts';
      o['Phone 1 - Label'] = 'Mobile';
      o['Phone 1 - Value'] = '+' + String(r.number).replace(/\D/g, '');
      return o;
    });
    downloadCsv('google-contacts.csv', g, cols);
    toast(`Exported ${g.length} for Google Contacts`);
  }
  function copyNums() {
    if (!rows.length) return toast('Extract first', 'err');
    navigator.clipboard.writeText(rows.map((r) => r.number).join('\n'));
    toast(`Copied ${rows.length} numbers`);
  }

  b.append(
    el('div', { className: 'fp-note' },
      'Extracts members from a public group or community you have joined. You do not need to be admin. '
      + 'Some people hide their number (WhatsApp LID privacy) — those cannot be exported as a phone number.'),
    el('div', { className: 'row' },
      el('button', { className: 'btn', onclick: load }, 'Load groups I am in')),
    lbl('Groups / communities', holder),
    chkRow(skipMe, 'Skip my own number'),
    el('div', { className: 'row' },
      el('button', { className: 'btn primary', onclick: run }, 'Extract members'),
      el('button', { className: 'btn ghost', onclick: exportCsv }, 'Export CSV'),
      el('button', { className: 'btn ghost', onclick: copyNums }, 'Copy numbers'),
      el('button', { className: 'btn ghost', onclick: exportGoogle }, 'Google Contacts')),
    stats, out);
};


