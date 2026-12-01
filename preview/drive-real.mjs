// Drives the REAL WA-CRM app (launched with --remote-debugging-port=9471) through scripted
// feature demos while preview/record-real.js records the window.
//   node preview/drive-real.mjs <flow|all> [--norec]
// Nothing here sends, schedules or saves on the account unless the flow says so explicitly.
const PORT = 9471, REC = 'http://127.0.0.1:5199';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const targets = async () => (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
const connect = async (match) => {
  const t = (await targets()).find((x) => x.type === match || x.url.includes(match));
  if (!t) throw new Error('no target ' + match);
  const ws = new WebSocket(t.webSocketDebuggerUrl); let id = 0; const wait = new Map();
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } };
  const call = (method, params) => new Promise((r) => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  return async (js) => {
    const r = await call('Runtime.evaluate', { expression: `(async () => { ${PRELUDE}\n${js}\n})()`, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval failed');
    return r.result?.result?.value;
  };
};

// Shared page helpers: a visible demo cursor that glides to an element before clicking it.
const PRELUDE = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (sel, root = document) => typeof sel === 'string' ? root.querySelector(sel) : sel;
  const byText = (text, root = document, tag = 'button') => [...root.querySelectorAll(tag)].find((b) => b.offsetParent && b.textContent.trim() === text);
  const cur = (() => {
    let c = document.getElementById('demoCursor');
    if (!c) {
      c = document.createElement('div'); c.id = 'demoCursor';
      c.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l16 9.5-7 1.6-3.6 6.9z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg><i></i>';
      Object.assign(c.style, { position: 'fixed', left: '0', top: '0', zIndex: 2147483647, pointerEvents: 'none', transform: 'translate(' + (innerWidth * .55) + 'px,' + (innerHeight * .6) + 'px)', transition: 'transform .55s cubic-bezier(.3,.7,.2,1)', filter: 'drop-shadow(0 2px 3px rgba(0,0,0,.35))' });
      const st = document.createElement('style');
      st.textContent = '#demoCursor i{position:absolute;left:-9px;top:-9px;width:22px;height:22px;border-radius:50%;background:rgba(37,211,102,.45);transform:scale(0);opacity:0}#demoCursor.tap i{animation:dctap .45s ease-out}@keyframes dctap{0%{transform:scale(.2);opacity:1}100%{transform:scale(1.8);opacity:0}}';
      document.head.appendChild(st); document.body.appendChild(c);
    }
    return c;
  })();
  const moveTo = async (sel, ms = 600) => {
    const el = $(sel); if (!el) throw new Error('missing ' + sel);
    el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); await sleep(150);
    const r = el.getBoundingClientRect();
    cur.style.transform = 'translate(' + (r.left + Math.min(r.width / 2, 60)) + 'px,' + (r.top + r.height / 2) + 'px)';
    await sleep(ms); return el;
  };
  const click = async (sel, after = 500) => {
    const el = await moveTo(sel);
    cur.classList.remove('tap'); void cur.offsetWidth; cur.classList.add('tap');
    ['pointerdown', 'mousedown', 'pointerup', 'mouseup'].forEach((t) => el.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
    el.click(); await sleep(after); return el;
  };
  const setValue = (node, value) => { node.value = value; node.dispatchEvent(new Event('input', { bubbles: true })); node.dispatchEvent(new Event('change', { bubbles: true })); };
  const type = async (sel, value, ms = 45) => {
    const node = await click(sel, 150); node.focus(); node.value = '';
    for (const ch of value) { node.value += ch; node.dispatchEvent(new Event('input', { bubbles: true })); await sleep(ch === '\\n' ? 220 : ms); }
    node.dispatchEvent(new Event('change', { bubbles: true })); await sleep(300); return node;
  };
  const choose = async (sel, value) => { const n = await click(sel, 250); setValue(n, value); await sleep(400); return n; };
  const feature = async (id) => {
    const btn = document.querySelector('#rail button[data-fid="' + id + '"]');
    if (btn) await click(btn, 700); else { closeFeature(); openFeature(FEATURES.find((f) => f.id === id)); await sleep(700); }
  };
  const field = (ph, tag = 'input,textarea') => [...document.querySelectorAll('#fpBody ' + tag.split(',').join(',#fpBody '))].find((n) => n.offsetParent && (n.placeholder || '').startsWith(ph));
  const maskForm = () => { if (document.getElementById('demoMaskForm')) return; const st = document.createElement('style'); st.id = 'demoMaskForm'; st.textContent = '#fpBody textarea[placeholder^="919876543210"], #fpBody input[placeholder="919876543210"], #fpBody .log { filter: blur(5px); }'; document.head.appendChild(st); };
  const done = async (ms = 1800) => { await sleep(ms); closeFeature(); await sleep(400); };
`;

const FLOWS = {
  // Multi-account inbox + live chat filters on the real WhatsApp list
  async inbox({ page, wa }) {
    await page(`await sleep(800); await click('#rail button[data-fid="chatfilters"]', 900);`);
    for (const f of ['Unread', 'Groups', 'Chats', 'All']) {
      await page(`const b = [...document.querySelectorAll('#rail-sub-chatfilters button')].find((x) => x.textContent.trim() === '${f}'); if (b) await click(b, 1500);`);
    }
    await page(`await sleep(1500);`);
  },

  async broadcast({ page }) {
    await page(`
      await feature('broadcast');
      await type(field('919876543210', 'textarea'), '919876543210\\n919812345678\\n919900112233');
      await type(field('Type your message', 'textarea'), "Hi [NAME], our Diwali collection is live. Reply PRICE for the catalogue.", 38);
      const nums = [...document.querySelectorAll('#fpBody input[type=number]')].filter((n) => n.offsetParent);
      if (nums[0]) { await click(nums[0], 200); setValue(nums[0], '6'); }
      if (nums[1]) { await click(nums[1], 200); setValue(nums[1], '12'); }
      await sleep(600);
      await moveTo(byText('Send now'), 900);
      await moveTo(byText('Schedule'), 900);
      await done(1500);`);
  },

  async autoreply({ page }) {
    await page(`
      await feature('autoreply');
      await type(field('User sends'), 'price');
      await choose([...document.querySelectorAll('#fpBody select')].find((s) => s.offsetParent), 'contains');
      await type(field('Then reply', 'textarea'), 'Hi! Our kurtis start at Rs 499. Want the full catalogue?', 38);
      await moveTo(byText('＋ Add rule'), 900);
      await type(field('Fallback reply', 'textarea'), 'Thanks for messaging. We will reply within 10 minutes.', 32);
      await moveTo(byText('Save & apply'), 1000);
      await done(1500);`);
  },

  async invoice({ page }) {
    await page(`
      window.__invBackup = localStorage.getItem('ott_invoice_cfg');
      localStorage.setItem('ott_invoice_cfg', JSON.stringify({ name: 'Aarav Textiles', address: '12 Market Road, Surat', gstin: '24AABCA1234F1Z5', state: '24', gstEnabled: true, logo: '', phone: '+91 98765 43210', email: 'hello@aaravtextiles.in', bank: 'UPI: aaravtextiles@okhdfc', prefix: 'INV-', counter: 42, template: 'classic' }));
      await feature('invoice');
      await click(byText('Create Invoice'), 600);
      await type(field('Customer name'), 'Meera Boutique');
      await type(field('Customer phone'), '919876500123');
      await type(field('Item'), 'Cotton kurti');
      const nums = [...document.querySelectorAll('#fpBody input[type=number]')].filter((n) => n.offsetParent);
      if (nums[0]) { await click(nums[0], 150); setValue(nums[0], '4'); }
      if (nums[1]) { await click(nums[1], 150); setValue(nums[1], '899'); }
      await sleep(500);
      await click(byText('＋ Add item'), 500);
      const items = [...document.querySelectorAll('#fpBody input[placeholder="Item"]')].filter((n) => n.offsetParent);
      if (items[1]) { await type(items[1], 'Silk dupatta'); const n2 = [...document.querySelectorAll('#fpBody input[type=number]')].filter((n) => n.offsetParent); if (n2[3]) { await click(n2[3], 150); setValue(n2[3], '2'); } if (n2[4]) { await click(n2[4], 150); setValue(n2[4], '650'); } }
      await sleep(700);
      await click(byText('Preview'), 3500);
      const close = byText('Close') || byText('✕'); if (close) await click(close, 500);
      await done(800);
      if (window.__invBackup === null) localStorage.removeItem('ott_invoice_cfg'); else localStorage.setItem('ott_invoice_cfg', window.__invBackup);`);
  },

  async translate({ page }) {
    await page(`
      await feature('translate');
      await type(field('Text to translate', 'textarea'), 'Your order has been shipped and will reach you tomorrow.', 35);
      await choose([...document.querySelectorAll('#fpBody select')].find((s) => s.offsetParent), 'hi');
      await click(byText('Translate'), 3000);
      await done(1500);`);
  },

  async link({ page }) {
    await page(`
      await feature('link');
      await type(field('919876543210'), '919876543210');
      await type(field('Prefilled message', 'textarea'), 'Hi, I want to know more about your products', 38);
      await sleep(800);
      await moveTo(byText('Copy link'), 1200);
      await done(1500);`);
  },

  async reminder({ page }) {
    await page(`
      await feature('reminder');
      await type(field('e.g. Call Ravi'), 'Call Ravi about the renewal');
      await type(field('Notes shown', 'textarea'), 'He asked for the yearly plan with 2 devices', 35);
      const when = [...document.querySelectorAll('#fpBody input[type=datetime-local]')].find((n) => n.offsetParent);
      if (when) { await click(when, 200); const d = new Date(Date.now() + 26 * 3600e3); d.setMinutes(0); setValue(when, new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16)); }
      await sleep(600);
      await moveTo(byText('Set reminder'), 1200);
      await done(1500);`);
  },

  async schedule({ page }) {
    await page(`
      await feature('schedule');
      await type(field('One number per line', 'textarea'), '919876543210\\n919812345678');
      await type(field('Message', 'textarea'), 'Good morning [NAME]! {Fresh stock|New arrivals} just landed in store today.', 35);
      const when = [...document.querySelectorAll('#fpBody input[type=datetime-local]')].find((n) => n.offsetParent);
      if (when) { await click(when, 200); const d = new Date(Date.now() + 15 * 3600e3); d.setMinutes(30); setValue(when, new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16)); }
      await sleep(600);
      await moveTo(byText('Schedule broadcast'), 1200);
      await done(1500);`);
  },

  async extractor({ page }) {
    await page(`
      await feature('extractor');
      await choose([...document.querySelectorAll('#fpBody select')].find((s) => s.offsetParent), [...[...document.querySelectorAll('#fpBody select')].find((s) => s.offsetParent).options].find((o) => /chat list/i.test(o.text)).value);
      if (!document.getElementById('demoMaskOut')) { const st = document.createElement('style'); st.id = 'demoMaskOut'; st.textContent = '#fpBody .log { filter: blur(4px); }'; document.head.appendChild(st); }
      await click(byText('Extract'), 3500);
      await moveTo(byText('Export CSV'), 1200);
      await done(1500);
      document.getElementById('demoMaskOut')?.remove();`);
  },

  async blur({ page }) {
    await page(`
      await feature('blur');
      const boxes = [...document.querySelectorAll('#fpBody input[type=checkbox]')].filter((n) => n.offsetParent);
      window.__blurBackup = boxes.map((b) => b.checked);
      for (const b of boxes.slice(0, 2)) { if (!b.checked) await click(b.closest('label') || b, 900); }
      await sleep(2500);
      for (const [i, b] of boxes.entries()) { if (b.checked !== window.__blurBackup[i]) await click(b.closest('label') || b, 600); }
      await done(1000);`);
  },
  // REAL sends — only to the owner's test numbers (approved in chat). Numbers + log are blurred.
  async sendbroadcast({ page }) {
    await page(`
      maskForm();
      await feature('broadcast');
      await type(field('919876543210', 'textarea'), '919911645410\\n918128127711\\n919650748976');
      await type(field('Type your message', 'textarea'), 'Hi! Our Diwali collection is live. Reply PRICE for the catalogue.', 38);
      const nums = [...document.querySelectorAll('#fpBody input[type=number]')].filter((n) => n.offsetParent);
      if (nums[0]) { await click(nums[0], 200); setValue(nums[0], '3'); }
      if (nums[1]) { await click(nums[1], 200); setValue(nums[1], '5'); }
      await sleep(500);
      await click(byText('Send now'), 400);
      for (let i = 0; i < 60 && byText('Send now').disabled; i++) await sleep(500);
      await sleep(2500);
      await done(500);`);
  },

  async senddm({ page, wa }) {
    await page(`
      maskForm();
      await feature('direct');
      await type(field('919876543210'), '919911645410');
      await type(field('Your message', 'textarea'), 'Hello from WA-CRM. Your order #1042 is packed and ships today.', 38);
      await sleep(400);
      await click(byText('Send message'), 3000);
      await done(400);`);
    await wa(`await WPP.chat.openChatBottom('919911645410@c.us'); await sleep(5000);`);
  }

};

const norec = process.argv.includes('--norec');
const which = process.argv[2] || 'all';
const names = which === 'all' ? Object.keys(FLOWS) : which.split(',');
const page = await connect('page');
const waTarget = (await targets()).find((t) => t.url.includes('web.whatsapp.com') && t.type === 'webview');
const wa = waTarget ? await connect('web.whatsapp.com') : async () => null;
const MASK = `
  clearInterval(window.__demoMask); {
    window.__demoMask = setInterval(() => {
      document.querySelectorAll('#pane-side [role="listitem"], #pane-side [role="row"], #main header').forEach((row) => {
        const t = row.querySelector('span[title]');
        const phone = t && /^[+\\d][\\d\\s()-]{6,}$/.test(t.getAttribute('title').trim());
        row.style.filter = phone ? 'blur(6px)' : '';
      });
      const h = document.querySelector('#main header'); if (h) h.style.filter = 'blur(6px)';
      const msgs = [...document.querySelectorAll('#main [role="row"]')];
      msgs.forEach((m, i) => { m.style.filter = i < msgs.length - 1 ? 'blur(6px)' : ''; });
    }, 150);
  }
  document.getElementById('demoCursor')?.remove();`;
await wa(MASK).catch((e) => console.log('mask failed', e.message));
for (const name of names) {
  await page(`closeFeature(); await sleep(300);`);
  await sleep(600);
  if (!norec) console.log('start', name, await (await fetch(`${REC}/start?name=${name}`)).text());
  const t0 = Date.now();
  try { await FLOWS[name]({ page, wa }); } catch (e) { console.log('FLOW ERROR', name, e.message); }
  await sleep(500);
  if (!norec) console.log('stop', name, ((Date.now() - t0) / 1000).toFixed(1) + 's', await (await fetch(`${REC}/stop`)).text());
}
process.exit(0);
