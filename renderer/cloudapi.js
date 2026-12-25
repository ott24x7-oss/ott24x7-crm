/* Cloud API screens. Server values are always inserted as text nodes. */
(function () {
  const core = window.CloudApiCore;
  const txt = value => String(value ?? '');
  const callLog = window.__cloudCalls = window.__cloudCalls || [];
  const view = {
    tab: '',
    setup: { editing: false },
    templates: { search: '', create: false, draft: {} },
    contacts: { search: '', page: 100, form: { source: 'paste', pasted: '', sourceText: '', agreed: false } },
    broadcast: { name: '', template: '', source: 'all', pasted: '', sourceText: '', agreed: false, fallback: 'there', params: {}, mediaId: '', mediaName: '', audienceId: '', type: '', status: '', clientId: '', runs: {} },
    inbox: { search: '', selected: '', unread: false, drafts: {}, sending: {} }
  };
  let navHost, shellContent, bannerHost, active = null, mounted = 0;
  let state = {}, statusError = '', navKey = '', templates = [], people = [];
  const timers = {};

  // ----- small builders -----
  const card = (...children) => el('section', { className: 'card ca-card' }, ...children);
  const button = (label, action, cls = 'btn small ghost') => el('button', { type: 'button', className: cls, onclick: action }, label);
  const primary = (label, action) => button(label, action, 'btn small primary');
  const muted = (...text) => el('p', { className: 'muted ca-note' }, ...text);
  const heading = text => el('h3', { className: 'ca-h' }, text);
  function field(label, value = '', type = 'text', hint = '', tag = 'input') {
    const input = el(tag, { autocomplete: 'off', spellcheck: false });
    if (tag === 'input') input.type = type;
    input.value = value;
    return { input, node: el('label', {}, label, input, hint ? el('small', { className: 'muted' }, hint) : null) };
  }
  function selectField(label, options, value) {
    const input = el('select', {});
    options.forEach(option => input.append(el('option', { value: option[0] }, option[1])));
    if (value != null && options.some(option => option[0] === value)) input.value = value;
    return { input, node: el('label', {}, label, input) };
  }
  function check(label, checked, onchange) {
    const input = el('input', { type: 'checkbox', checked: !!checked });
    if (onchange) input.onchange = () => onchange(input.checked);
    return { input, node: el('label', { className: 'ca-check' }, input, el('span', {}, label)) };
  }
  function setBad(input, message) {
    if (!input) return;
    input.setAttribute('aria-invalid', 'true');
    const label = input.closest('label');
    label?.querySelector('.ca-error')?.remove();
    if (message) label?.append(el('small', { className: 'ca-error' }, message));
  }
  function clearBad(root) {
    root.querySelectorAll('[aria-invalid]').forEach(input => input.removeAttribute('aria-invalid'));
    root.querySelectorAll('.ca-error').forEach(node => node.remove());
  }
  /** Runs an action once at a time: the button is off until it finishes. */
  async function busy(node, action) {
    if (node.disabled) return;
    node.disabled = true;
    try { await action(); } finally { node.disabled = false; }
  }
  const act = (label, action, cls) => { const node = button(label, () => busy(node, action), cls); return node; };
  function money(units, currency) {
    if (units == null) return 'not known';
    const amount = Number(units) / 10000;
    return amount.toFixed(amount > 0 && amount < 0.01 ? 4 : 2) + ' ' + txt(currency);
  }
  const plural = (count, one, many) => count + ' ' + (count === 1 ? one : many);
  const clock = ts => {
    const date = new Date(ts), time = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return date.toDateString() === new Date().toDateString() ? time : date.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ', ' + time;
  };
  async function copy(value, name) {
    try { await navigator.clipboard.writeText(txt(value)); toast(name + ' copied'); } catch { toast('Could not copy. Select the text and copy it.', 'err'); }
  }
  const errorCard = (title, code, retry) => emptyState(title, core.codeText(code), [button('Try again', retry)]);

  // ----- engine calls -----
  async function invoke(method, args = {}) {
    callLog.push(method);
    if (callLog.length > 500) callLog.splice(0, 250);
    if (!window.ott?.cloudapi) return { ok: false, code: 'offline' };
    try { return await ott.cloudapi(method, args) || { ok: false, code: 'failed' }; }
    catch { return { ok: false, code: 'failed' }; }
  }
  function notify(result, done) {
    if (!result?.ok) { if (result?.code !== 'cancelled') toast([core.codeText(result?.code), core.metaText(result?.metaCode)].filter(Boolean).join(' '), 'err'); }
    else if (done) toast(done);
    return result;
  }

  // ----- shell: tabs, banner, events -----
  const visible = () => openFeatureId === 'cloudapi' && !!shellContent?.isConnected;
  async function loadStatus() {
    const result = await invoke('status');
    // A failed read must not look like a disconnect, so the last known state stays.
    if (result.ok === false && result.connected == null) statusError = result.code || 'failed';
    else { state = result; statusError = ''; }
  }
  const tabNames = () => state.connected ? ['Inbox', 'Broadcast', 'Templates', 'Contacts', 'Setup'] : ['Setup'];
  function paintNav() {
    const names = tabNames();
    if (!names.includes(view.tab)) view.tab = names[0];
    const key = names.join() + '|' + view.tab + '|' + (state.connected ? state.unread || 0 : 0);
    if (key === navKey && navHost.childElementCount) return;
    navKey = key;
    const control = el('select', { 'aria-label': 'Cloud API section', onchange: () => showTab(control.value) });
    names.forEach(name => control.append(el('option', { value: name }, name === 'Inbox' && state.unread ? 'Inbox (' + state.unread + ')' : name)));
    control.value = view.tab;
    navHost.replaceChildren(segOf(control));
  }
  function showTab(name) {
    view.tab = name;
    paintNav();
    mountTab();
  }
  function mountTab() {
    const id = ++mounted;
    const frame = { id, watches: [], update() {}, status() {}, start() {} };
    shellContent.replaceChildren(bannerHost);
    paintBanner();
    ({ Setup: setupTab, Templates: templateTab, Contacts: contactsTab, Broadcast: broadcastTab, Inbox: inboxTab })[view.tab](frame, id);
    active = frame;
    frame.start();
  }
  function paintBanner() {
    const parts = [];
    if (statusError) parts.push(card(el('p', {}, 'Connection status could not be read. ' + core.codeText(statusError)),
      act('Try again', async () => { await loadStatus(); if (visible()) applyStatus(true); })));
    if (state.connected && (state.lastError === 'other_window' || state.lockOwner === false)) parts.push(card(el('p', {}, core.codeText('other_window'))));
    if (state.connected && state.lastError === 'moved') parts.push(card(el('p', {}, 'This number was connected on another computer.'),
      primary('Connect here again', () => { view.setup.editing = true; showTab('Setup'); })));
    const key = JSON.stringify([statusError, state.lastError, state.lockOwner, state.connected]);
    if (bannerHost.dataset.key === key) return;
    bannerHost.dataset.key = key;
    bannerHost.replaceChildren(...parts);
  }
  function applyStatus(force) {
    const before = view.tab;
    paintNav(); paintBanner();
    if (force || before !== view.tab) mountTab();
    else active?.status();
  }
  function updateEvent(what) {
    clearTimeout(timers[what]);
    timers[what] = setTimeout(async () => {
      if (!visible() || !active) return;
      if (what === 'status') {
        const was = !!state.connected;
        await loadStatus();
        if (visible()) applyStatus(was !== !!state.connected);
      } else if (active.watches.includes(what)) active.update(what);
    }, 400);
  }

  // ----- Setup -----
  function setupTab(frame, id) {
    if (state.connected && !view.setup.editing) connectedView(frame, id); else connectForm();
  }
  function connectForm() {
    const back = () => { view.setup.editing = false; showTab('Setup'); };
    const phone = field('Phone number ID', state.phoneNumberId || '', 'text', 'WhatsApp Manager > Phone numbers.');
    const waba = field('WhatsApp Business Account ID', state.wabaId || '', 'text', 'WhatsApp Manager > Account details.');
    const saved = state.tokenSaved && state.connected ? ' Leave empty to keep the saved one.' : '';
    const token = field('Access token', '', 'password', 'A system user token with WhatsApp permissions.' + saved);
    const secret = field('App secret', '', 'password', 'App dashboard > App settings > Basic.' + saved);
    const problem = el('p', { className: 'ca-error', role: 'alert' });
    const connect = act('Connect number', async () => {
      const form = connect.closest('.ca-card'); clearBad(form); problem.textContent = '';
      const values = { phoneNumberId: phone.input.value.trim(), wabaId: waba.input.value.trim(), token: token.input.value.trim(), appSecret: secret.input.value.trim() };
      const missing = [[phone, values.phoneNumberId], [waba, values.wabaId], ...(saved ? [] : [[token, values.token], [secret, values.appSecret]])].filter(row => !row[1]);
      if (missing.length) { missing.forEach(row => setBad(row[0].input, 'This is required.')); missing[0][0].input.focus(); return; }
      token.input.value = ''; secret.input.value = '';
      const result = await invoke('connect', values);
      if (!result.ok) { problem.textContent = [core.codeText(result.code), core.metaText(result.metaCode), 'Paste the token and app secret again.'].filter(Boolean).join(' '); return; }
      view.setup.editing = false; toast('Number connected');
      await loadStatus();
      if (visible()) showTab('Setup');
    }, 'btn small primary');
    shellContent.append(
      state.accountUnreadable ? card(el('p', {}, 'The saved login cannot be opened on this computer. Connect again. Your chats and lists are kept.')) : '',
      card(heading('Before you start'),
        muted('Send approved templates and answer customers from your own official WhatsApp Business number.'),
        el('ul', { className: 'ca-list' },
          el('li', {}, 'Use a separate number. A number that is active in the WhatsApp or WhatsApp Business app cannot be used here at the same time.'),
          el('li', {}, 'Meta charges you directly for delivered messages. Add a payment method in WhatsApp Manager; Indian accounts must be billed in INR.'),
          el('li', {}, 'Broadcasts run from this computer. If you close WA-CRM they stop, and you can resume them later.'),
          el('li', {}, 'Replies and delivery reports reach you through the WA-CRM server. It holds them encrypted until this computer collects them, for at most 7 days.'))),
      card(heading('Your number'), el('div', { className: 'ca-grid' }, phone.node, waba.node, token.node, secret.node),
        muted('The access token stays on this computer, encrypted. It is never shown again after saving.'), problem,
        el('div', { className: 'ca-toolbar' }, connect,
          button('Open Meta app dashboard', () => ott?.openExternal?.('https://developers.facebook.com/apps/')),
          view.setup.editing && state.connected ? button('Back', back) : null)));
  }
  function connectedView(frame, id) {
    let subscribed = null, stepsKey = '';
    const stepsHost = card(), healthHost = card(), rateHost = card();
    const step = (done, title, ...body) => el('div', { className: 'ca-step' },
      el('div', { className: 'ca-toolbar' }, el('span', { className: 'ca-status ' + (done ? 'ca-status-approved' : 'ca-status-pending') }, done ? 'Done' : 'To do'), el('b', {}, title)), ...body);
    const copyRow = (label, value, name) => el('div', { className: 'ca-copy' }, el('span', {}, label), el('code', {}, txt(value)), button('Copy', () => copy(value, name)));
    const drawSteps = () => {
      const key = JSON.stringify([state.webhookUrl, state.verifyToken, state.verifiedAt, state.lastEventAt, subscribed]);
      if (key === stepsKey) return;
      stepsKey = key;
      stepsHost.replaceChildren(heading('Setup steps'),
        step(true, '1. Number connected'),
        step(!!state.verifiedAt, '2. Add the webhook in Meta',
          el('p', {}, 'App dashboard > WhatsApp > Configuration > Edit. Then subscribe to messages and message_template_status_update.'),
          state.webhookUrl ? copyRow('Callback URL', state.webhookUrl, 'Callback URL') : muted('The callback URL appears after the server answers.'),
          state.verifyToken ? copyRow('Verify token', state.verifyToken, 'Verify token') : state.verifiedAt ? muted('Meta verified this webhook on ' + new Date(state.verifiedAt).toLocaleString() + '.') : null),
        step(!!subscribed, '3. Subscribe the account', el('p', {}, 'This tells Meta to send this account’s replies and delivery reports.'),
          subscribed ? null : act('Subscribe account', async () => { const result = notify(await invoke('subscribe'), 'Account subscribed'); if (result.ok && id === mounted) { subscribed = true; drawSteps(); runHealth(); } })),
        step(!!state.lastEventAt, '4. Receive a test message', el('p', {}, state.lastEventAt ? 'Last event received ' + new Date(state.lastEventAt).toLocaleString() + '.' : 'Send any message to your number from another phone.')));
    };
    const runHealth = async () => {
      const result = await invoke('health'); if (id !== mounted) return;
      const again = act('Run health check', runHealth);
      if (!result.ok && !result.rows) { healthHost.replaceChildren(heading('Connection health'), el('p', {}, 'Health could not be checked. ' + core.codeText(result.code)), again); return; }
      const row = result.rows.find(item => item.id === 'subscribed');
      if (row) subscribed = row.state === 'ok';
      healthHost.replaceChildren(heading('Connection health'), ...result.rows.map(item => {
        const line = core.healthLine(item);
        return el('div', { className: 'ca-health' }, el('span', {}, line.name), el('b', { className: line.good ? 'ca-good' : line.bad ? 'ca-bad' : '' }, line.word), line.advice ? el('small', { className: 'muted' }, line.advice) : null);
      }), again);
      drawSteps();
    };
    const wipeCheck = () => check('Also delete chats, broadcasts, contacts and permissions on this computer. STOP records stay.', false);
    const disconnect = act('Disconnect', async () => {
      const wipe = wipeCheck();
      const detail = el('span', { className: 'fp-body ca-modal' }, 'Chat history stays unless you choose to delete it.', wipe.node);
      if (!await confirmModal('Disconnect WhatsApp Cloud API?', detail, 'Disconnect')) return;
      const result = notify(await invoke('disconnect', { wipe: wipe.input.checked }), 'Disconnected');
      if (result.ok) { await loadStatus(); if (visible()) showTab('Setup'); }
    });
    shellContent.append(card(el('div', { className: 'ca-toolbar' }, el('div', { className: 'ca-who' }, el('b', {}, state.verifiedName || 'WhatsApp Business'), el('span', { className: 'muted' }, txt(state.displayNumber || state.phoneNumberId))),
      button('Edit credentials', () => { view.setup.editing = true; mountTab(); }), disconnect)),
    stepsHost, el('div', { className: 'ca-setup-layout' }, healthHost, rateHost));
    // The health list must not contradict the steps above it once Meta verifies or the first event lands.
    const milestone = () => JSON.stringify([!!state.verifiedAt, !!state.lastEventAt]);
    let reached = milestone();
    frame.status = () => { drawSteps(); if (milestone() !== reached) { reached = milestone(); runHealth(); } };
    frame.start = () => {
      drawSteps(); healthHost.append(heading('Connection health'), muted('Checking…')); rateHost.append(heading('Message rates'), muted('Loading…'));
      runHealth(); loadRates(rateHost, id);
    };
  }
  async function loadRates(host, id) {
    const result = await invoke('rates'); if (id !== mounted) return;
    if (!result.ok) return host.replaceChildren(heading('Message rates'), el('p', {}, 'Message rates could not be loaded. ' + core.codeText(result.code)), button('Try again', () => loadRates(host, id)));
    renderRates(host, id, result.rates || {});
  }
  function renderRates(host, id, value) {
    const rows = [];
    const table = el('div', { className: 'ca-rate-table' });
    const price = (label, amount) => { const item = field(label, amount == null ? '' : amount, 'number'); Object.assign(item.input, { min: '0', max: '1000', step: 'any', placeholder: 'Not set' }); return item; };
    const addRow = (prefix, prices, isNew) => {
      const row = { prices, marketing: price('Marketing', prices.marketing), utility: price('Utility', prices.utility) };
      const head = isNew ? field('Country code', '', 'text') : null;
      if (head) head.input.placeholder = '971';
      row.prefix = () => head ? head.input.value.replace(/\D/g, '') : prefix;
      row.head = head;
      row.node = el('div', { className: 'ca-rate-row' }, head ? head.node : el('b', {}, '+' + prefix), row.marketing.node, row.utility.node,
        button('Remove', () => { rows.splice(rows.indexOf(row), 1); row.node.remove(); }));
      rows.push(row); table.append(row.node);
      if (head) head.input.focus();
    };
    Object.entries(value.byPrefix || {}).forEach(([prefix, prices]) => addRow(prefix, prices));
    const currency = field('Currency', value.currency || 'INR'); currency.input.maxLength = 3;
    const gst = field('GST percent', value.gst ?? 0, 'number'); Object.assign(gst.input, { min: '0', max: '100', step: 'any' });
    const asOf = field('Prices checked on', value.asOf || '', 'date');
    const save = act('Save rates', async () => {
      clearBad(host);
      const byPrefix = {}; let bad = null;
      const wrong = (input, message) => { setBad(input, message); bad ||= input; };
      for (const row of rows) {
        const prefix = row.prefix();
        if (!/^\d{1,6}$/.test(prefix) || byPrefix[prefix]) { wrong(row.head?.input, byPrefix[prefix] ? 'Already in the list.' : 'Use 1 to 6 digits.'); continue; }
        const prices = {};
        for (const [kind, amount] of Object.entries(row.prices)) if (amount != null && amount !== '') prices[kind] = Number(amount);
        for (const kind of ['marketing', 'utility']) {
          const input = row[kind].input; delete prices[kind];
          if (input.value === '' && !input.validity.badInput) continue;
          const amount = Number(input.value);
          if (input.validity.badInput || !(amount >= 0 && amount <= 1000)) wrong(input, 'Use 0 to 1000.'); else prices[kind] = amount;
        }
        byPrefix[prefix] = prices;
      }
      const code = currency.input.value.trim().toUpperCase(), tax = Number(gst.input.value || 0);
      if (!/^[A-Z]{3}$/.test(code)) wrong(currency.input, 'Use a 3-letter code.');
      if (!(tax >= 0 && tax <= 100)) wrong(gst.input, 'Use 0 to 100.');
      if (bad) { bad.focus(); return; }
      const result = notify(await invoke('ratesSet', { rates: { ...value, byPrefix, currency: code, gst: tax, asOf: asOf.input.value } }), 'Rates saved');
      if (result.ok && id === mounted) loadRates(host, id);
    }, 'btn small primary');
    host.replaceChildren(heading('Message rates'), muted('These are estimates you can edit. Meta’s bill is final.'), table,
      button('Add a country', () => addRow('', {}, true)), el('div', { className: 'ca-grid' }, currency.node, gst.node, asOf.node),
      muted('Since October 2026 Meta gives 1,000 free replies per number each month, then charges for them. Utility templates are charged even inside the 24-hour window.'),
      el('div', { className: 'ca-toolbar' }, save, button('Check Meta’s current prices', () => ott?.openExternal?.('https://business.whatsapp.com/products/platform-pricing#rates'))));
  }

  // ----- Templates -----
  const bodyOf = template => template?.components?.find(part => part.type === 'BODY')?.text || '';
  const templateKey = template => template.name + '|' + template.language;
  function statusPill(value) {
    const key = txt(value).toLowerCase();
    const tone = ['approved', 'complete', 'running'].includes(key) ? 'approved' : ['rejected', 'disabled', 'cancelled'].includes(key) ? 'rejected' : 'pending';
    return el('span', { className: 'ca-status ca-status-' + tone }, core.statusWord(value));
  }
  function templateWhy(code) {
    const reasons = {
      not_approved: 'Only approved templates can be sent.', category: 'Only marketing and utility templates can be sent from here.',
      parameter_format: 'This template uses a variable format that is not supported.', header: 'This template has an unsupported header.',
      buttons: 'This template has unsupported buttons.', component: 'This template has an unsupported part.', body: 'This template has no message body.'
    };
    return reasons[code] || core.codeText(code || 'template_not_sendable');
  }
  function templateTab(frame, id) {
    frame.watches = ['templates'];
    const search = field('Search templates', view.templates.search);
    const list = el('div', { className: 'ca-data' }), formHost = el('div', { className: 'ca-data' });
    const refresh = act('Refresh from Meta', async () => { if (notify(await invoke('templatesRefresh'), 'Templates refreshed').ok) await load(); });
    const toggle = button('New template', () => { view.templates.create = !view.templates.create; drawForm(); }, 'btn small primary');
    const drawList = () => {
      const query = view.templates.search.trim().toLowerCase();
      const shown = templates.filter(template => [template.name, template.language, template.category].join(' ').toLowerCase().includes(query));
      if (!shown.length) return list.replaceChildren(templates.length ? emptyState('No match', 'Change the search to see your templates.') : emptyState('No templates yet', 'Refresh from Meta, or create your first template.'));
      list.replaceChildren(...shown.map(template => card(
        el('div', { className: 'ca-toolbar' }, el('b', {}, txt(template.name)), statusPill(template.status), el('span', { className: 'muted' }, txt(template.language) + ' · ' + core.readable(template.category))),
        el('div', { className: 'ca-bubble' }, bodyOf(template)),
        template.rejected_reason && template.rejected_reason !== 'NONE' ? el('p', { className: 'ca-bad' }, 'Meta’s reason: ' + core.readable(template.rejected_reason)) : null,
        el('div', {}, template.sendable ? button('Use in broadcast', () => { useTemplate(templateKey(template)); showTab('Broadcast'); }) : el('small', { className: 'muted' }, templateWhy(template.why))))));
    };
    const drawForm = () => {
      toggle.textContent = view.templates.create ? 'Close form' : 'New template';
      formHost.replaceChildren(...(view.templates.create ? [templateForm(async () => { view.templates.create = false; view.templates.draft = {}; drawForm(); await invoke('templatesRefresh'); await load(); })] : []));
    };
    async function load() {
      const result = await invoke('templates'); if (id !== mounted) return;
      if (!result.ok) return list.replaceChildren(errorCard('Templates could not be loaded', result.code, load));
      templates = result.templates || []; drawList();
    }
    search.input.oninput = () => { view.templates.search = search.input.value; drawList(); };
    shellContent.append(card(search.node, el('div', { className: 'ca-toolbar' }, toggle, refresh)), formHost, list);
    frame.update = load;
    frame.start = () => { drawForm(); list.append(muted('Loading templates…')); load(); };
  }
  function templateForm(created) {
    const draft = view.templates.draft, inputs = {};
    const add = (key, label, hint, options = {}) => {
      const item = field(label, draft[key] ?? options.value ?? '', 'text', hint, options.tag);
      if (options.max) item.input.maxLength = options.max;
      inputs[key] = item.input; draft[key] = item.input.value;
      item.input.addEventListener('input', () => { draft[key] = item.input.value; if (options.changed) options.changed(); });
      return item.node;
    };
    const category = selectField('Category', [['UTILITY', 'Utility: order, booking or account updates'], ['MARKETING', 'Marketing: offers and news']], draft.category);
    category.input.onchange = () => { draft.category = category.input.value; }; draft.category = category.input.value;
    const examples = el('div', { className: 'ca-grid' }), bubble = el('div', { className: 'ca-bubble' });
    const drawBody = () => {
      const body = draft.body || '';
      const count = new Set([...body.matchAll(/{{(\d+)}}/g)].map(match => match[1])).size;
      if (examples.childElementCount !== count) examples.replaceChildren(...Array.from({ length: count }, (_, index) => add('examples.' + index, 'Example for {{' + (index + 1) + '}}', index ? '' : 'Meta’s reviewers see this example.')));
      bubble.textContent = body || 'Your message appears here.';
    };
    const rules = { name: 'Use small letters, numbers and _ only.', language: 'Use a code such as en, en_US or hi.', header: 'Up to 60 letters, without variables.', footer: 'Up to 60 letters, without variables.',
      body: 'Use {{1}}, {{2}} in order, not as the very first or last thing. Up to 1,024 letters.', quickReplies: 'Up to 3 different buttons, 25 letters each.', urlButton: 'Add a button text up to 25 letters and a full https:// link.' };
    const send = act('Send for review', async () => {
      clearBad(form);
      const replies = [0, 1, 2].map(index => (draft['reply.' + index] || '').trim()).filter(Boolean);
      const label = (draft.urlLabel || '').trim(), url = (draft.url || '').trim();
      const result = await invoke('templateCreate', { name: draft.name.trim(), language: draft.language.trim(), category: draft.category, header: draft.header.trim(), body: draft.body.trim(), footer: draft.footer.trim(),
        examples: [...examples.querySelectorAll('input')].map(input => input.value.trim()), quickReplies: replies, ...(label || url ? { urlButton: { label, url } } : {}) });
      if (result.ok) { toast('Sent to Meta for review'); return created(); }
      const at = { quickReplies: 'reply.0', urlButton: 'url', category: 'category' };
      const marked = (result.errors || []).map(error => { const input = error.field === 'category' ? category.input : inputs[at[error.field] || error.field]; setBad(input, rules[error.field] || 'This is required.'); return input; }).filter(Boolean);
      if (marked.length) marked[0].focus(); else notify(result);
    }, 'btn small primary');
    const form = card(heading('New template'),
      el('div', { className: 'ca-grid' }, add('name', 'Template name', 'Example: order_ready'), add('language', 'Language', 'en_US, en, hi', { value: 'en_US' })), category.node,
      add('header', 'Header (optional)', '', { max: 60 }), add('body', 'Message body', 'Use {{1}}, {{2}} for things that change.', { tag: 'textarea', max: 1024, changed: () => drawBody() }), examples,
      add('footer', 'Footer (optional)', '', { max: 60 }),
      el('div', { className: 'ca-grid' }, ...[0, 1, 2].map(index => add('reply.' + index, 'Quick reply button ' + (index + 1) + ' (optional)', '', { max: 25 }))),
      el('div', { className: 'ca-grid' }, add('urlLabel', 'Link button text (optional)', '', { max: 25 }), add('url', 'Link', 'https://…')),
      el('b', {}, 'Preview'), bubble, muted('Meta reviews every template before it can be used.'), el('div', {}, send));
    drawBody();
    return form;
  }

  // ----- shared audience picker (Contacts and Broadcast) -----
  const sourceOptions = [['paste', 'Paste numbers'], ['saved', 'Saved audience'], ['leads', 'Leads'], ['commentflow', 'CommentFlow leads with consent']];
  const savedAudiences = () => typeof audList === 'function' ? audList() : [];
  function audienceOf(form) {
    const leads = store.get('ott_leads', []);
    return core.audienceFrom(form.source, { people, pasted: form.pasted, audiences: savedAudiences(), audienceId: form.audienceId, leads, type: form.type, status: form.status,
      commentflow: form.source === 'commentflow' && window.CommentFlow?.audienceItems ? CommentFlow.audienceItems(leads, optoutCfg().list) : [] });
  }
  function audiencePicker(form, options, changed) {
    const source = selectField('People', options, form.source), extra = el('div', { className: 'ca-data' });
    form.source = source.input.value;
    const bind = (item, key, event = 'onchange') => { item.input[event] = () => { form[key] = item.input.value; changed(); }; return item.node; };
    const draw = () => {
      extra.replaceChildren();
      if (form.source === 'paste') extra.append(bind(field('Numbers', form.pasted, 'text', 'One per line, with the country code. A name can follow after a comma. A 10-digit number is read as Indian.', 'textarea'), 'pasted', 'oninput'));
      if (form.source === 'saved') {
        const audiences = savedAudiences();
        if (!audiences.length) { extra.append(muted('You have no saved audiences yet.')); return; }
        if (!audiences.some(item => String(item.id) === form.audienceId)) form.audienceId = String(audiences[0].id);
        extra.append(bind(selectField('Saved audience', audiences.map(item => [String(item.id), (item.name || 'Audience') + ' (' + (item.items || []).length + ')']), form.audienceId), 'audienceId'), muted('Groups and hidden numbers are left out.'));
      }
      if (form.source === 'leads') extra.append(el('div', { className: 'ca-grid' },
        bind(selectField('Lead type', [['', 'All types'], ...LEAD_TYPES], form.type || ''), 'type'), bind(selectField('Lead status', [['', 'All statuses'], ...LEAD_STATUSES], form.status || ''), 'status')));
      if (form.source === 'commentflow') extra.append(muted('Only leads whose consent is recorded in CommentFlow are included.'));
    };
    source.input.onchange = () => { form.source = source.input.value; draw(); changed(); };
    draw();
    return el('div', { className: 'ca-data' }, source.node, extra);
  }
  function consentFields(form, changed = () => {}) {
    const details = field('Where and when did they agree?', form.sourceText, 'text', 'Example: Shop signup form, December 2026');
    details.input.maxLength = 120;
    details.input.oninput = () => { form.sourceText = details.input.value; changed(); };
    const agreed = check('These people agreed to get WhatsApp messages from my business.', form.agreed, value => { form.agreed = value; changed(); });
    return { nodes: [details.node, agreed.node], input: details.input };
  }
  /** Saves permission for people who do not have it yet. Older records keep their own source and date. */
  async function recordPermission(audience, source) {
    const fresh = core.withoutPermission(audience, people);
    if (!fresh.length) return { ok: true, added: 0, invalid: [] };
    const result = await invoke('optinAdd', { people: fresh, source });
    if (result.ok) await loadPeople();
    return result;
  }
  async function loadPeople() {
    const result = await invoke('optins');
    if (result.ok) people = result.people || [];
    return result;
  }

  // ----- Contacts -----
  function contactsTab(frame, id) {
    const form = view.contacts.form, search = field('Search people', view.contacts.search);
    const summary = el('p', { className: 'ca-note' }), list = el('div', { className: 'ca-people' }), more = el('div', {}), consentHost = el('div', { className: 'ca-data' });
    let consent = null;
    const drawConsent = () => { consent = form.source === 'commentflow' ? null : consentFields(form); consentHost.replaceChildren(...(consent ? consent.nodes : [])); };
    let lastSource = form.source;
    const picker = audiencePicker(form, sourceOptions, () => { if (form.source !== lastSource) { lastSource = form.source; drawConsent(); } });
    const addPeople = act('Add people', async () => {
      if (consent && !form.sourceText.trim()) { clearBad(consentHost); setBad(consent.input, 'This is required.'); consent.input.focus(); return; }
      if (consent && !form.agreed) return toast('Confirm that these people agreed', 'err');
      const audience = audienceOf(form);
      if (!audience.length) return toast('No numbers were found', 'err');
      const result = notify(await recordPermission(audience, consent ? form.sourceText.trim() : 'CommentFlow'));
      if (!result.ok || id !== mounted) return;
      const invalid = (result.invalid || []).length;
      toast(plural(result.added, 'person', 'people') + ' added' + (invalid ? ', ' + invalid + ' not valid' : '') + (result.added + invalid < audience.length ? ', others were already here' : ''));
      if (form.source === 'paste') { form.pasted = ''; form.agreed = false; mountTab(); } else draw();
    }, 'btn small primary');
    const draw = () => {
      const query = view.contacts.search.trim().toLowerCase(), stopped = optoutCfg().list.length;
      const matches = people.filter(person => [person.name, person.number, person.source].join(' ').toLowerCase().includes(query));
      summary.textContent = plural(people.length, 'person has', 'people have') + ' given permission. ' + plural(stopped, 'number is', 'numbers are') + ' on the STOP list, which never gets a message.';
      if (!matches.length) { list.replaceChildren(people.length ? emptyState('No match', 'Change the search to see your people.') : emptyState('Nobody here yet', 'Add people who agreed to get WhatsApp messages from you.')); more.replaceChildren(); return; }
      list.replaceChildren(...matches.slice(0, view.contacts.page).map(person => el('div', { className: 'ca-person' },
        el('div', {}, el('b', {}, person.name || core.plus(person.number)), el('small', { className: 'muted' }, (person.name ? core.plus(person.number) + ' · ' : '') + txt(person.source) + ' · ' + new Date(person.ts).toLocaleDateString())),
        optoutHas(person.number) ? el('span', { className: 'ca-status ca-status-rejected' }, 'STOP list') : null,
        act('Remove', async () => { if (notify(await invoke('optinRemove', { numbers: ['+' + txt(person.number).replace(/\D/g, '')] })).ok) await refresh(); }))));
      more.replaceChildren(...(matches.length > view.contacts.page ? [button('Show more (' + (matches.length - view.contacts.page) + ' left)', () => { view.contacts.page += 100; draw(); })] : []));
    };
    async function refresh() {
      const result = await loadPeople(); if (id !== mounted) return;
      if (!result.ok) { summary.textContent = ''; return list.replaceChildren(errorCard('People could not be loaded', result.code, refresh)); }
      draw();
    }
    search.input.oninput = () => { view.contacts.search = search.input.value; view.contacts.page = 100; draw(); };
    drawConsent();
    shellContent.append(card(heading('Add people'), picker, consentHost, el('div', {}, addPeople)), card(heading('People with permission'), summary, search.node, list, more));
    frame.start = () => { list.append(muted('Loading people…')); refresh(); };
  }

  // ----- Broadcast -----
  function useTemplate(key) {
    if (view.broadcast.template === key) return;
    Object.assign(view.broadcast, { template: key, params: {}, mediaId: '', mediaName: '' });
  }
  const mediaHeader = template => template?.components?.find(part => part.type === 'HEADER' && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(part.format));
  function broadcastTab(frame, id) {
    const form = view.broadcast;
    frame.watches = ['broadcast', 'templates'];
    const noticeHost = el('div', { className: 'ca-data' }), formHost = el('div', { className: 'ca-data' }), previewHost = card(), historyHost = el('div', { className: 'ca-data' });
    const variableHost = el('div', { className: 'ca-data' }), mediaHost = el('div', { className: 'ca-data' }), consentHost = el('div', { className: 'ca-data' }), actionHost = el('div', { className: 'ca-toolbar' });
    let approved = null, variables = {}, templateSelect = null, consent = null, templatesKey = '';
    const current = () => templates.find(item => item.sendable && templateKey(item) === form.template);
    const request = () => {
      const template = current();
      return { templateName: template?.name, language: template?.language, params: { ...form.params }, audience: audienceOf(form), nameFallback: form.fallback.trim() || 'there', ...(form.mediaId ? { mediaId: form.mediaId } : {}) };
    };
    const resetPreview = (message = 'Preview the audience to see who gets this message and the estimated cost.') => {
      approved = null;
      previewHost.replaceChildren(heading('Preview'), muted(message));
      actionHost.replaceChildren(act('Preview audience', makePreview, 'btn small primary'));
    };
    const changed = () => { if (approved) resetPreview('You made changes. Preview the audience again before sending.'); };
    const drawVariables = () => {
      const template = current(); variables = {};
      const keys = [...new Set([...bodyOf(template).matchAll(/{{\s*([^{}]+?)\s*}}/g)].map(match => match[1]))];
      variableHost.replaceChildren(...keys.map((key, index) => {
        const item = field('Value for {{' + key + '}}', form.params[key] || '', 'text', index ? '' : 'Type {name} to put each person’s name here.');
        item.input.oninput = () => { form.params[key] = item.input.value; changed(); };
        variables[key] = item.input;
        return item.node;
      }));
    };
    const drawMedia = () => {
      const header = mediaHeader(current());
      if (!header) return mediaHost.replaceChildren();
      const kind = header.format.toLowerCase();
      mediaHost.replaceChildren(el('div', { className: 'ca-toolbar' }, el('b', {}, 'Header ' + ({ image: 'photo', video: 'video', document: 'PDF' })[kind]), el('span', { className: 'muted' }, form.mediaId ? form.mediaName : 'No file chosen'),
        act(form.mediaId ? 'Change file' : 'Choose file', async () => {
          const result = notify(await invoke('mediaPick', { kind }));
          if (result.ok && id === mounted) { form.mediaId = result.id; form.mediaName = result.name; drawMedia(); changed(); }
        })));
    };
    const drawConsent = () => { consent = form.source === 'paste' ? consentFields(form, changed) : null; consentHost.replaceChildren(...(consent ? consent.nodes : [])); };
    async function makePreview() {
      const template = current();
      clearBad(formHost);
      if (!template) return toast('Choose an approved template first', 'err');
      if (mediaHeader(template) && !form.mediaId) return toast(core.codeText('media_required'), 'err');
      if (consent && !form.sourceText.trim()) { setBad(consent.input, 'This is required.'); consent.input.focus(); return; }
      if (consent && !form.agreed) return toast('Confirm that these people agreed', 'err');
      if (!notify(await loadPeople()).ok || id !== mounted) return;
      if (consent || form.source === 'commentflow') {
        if (!notify(await recordPermission(audienceOf(form), consent ? form.sourceText.trim() : 'CommentFlow')).ok || id !== mounted) return;
      }
      const asked = request();
      const result = await invoke('preview', asked); if (id !== mounted) return;
      if (!result.ok) {
        const marked = (result.fields || []).map(key => { setBad(variables[key], result.code === 'params_missing' ? 'This is required.' : 'Use one line, without extra spaces.'); return variables[key]; }).filter(Boolean);
        if (marked.length) marked[0].focus(); else notify(result);
        return;
      }
      if (!core.sameRequest(asked, request())) return resetPreview('You made changes. Preview the audience again before sending.');
      showPreview(result, asked);
    }
    function showPreview(result, asked, note) {
      const cost = result.estimate || {}, out = result.excluded || {};
      const allUnpriced = !!cost.count && cost.unpriced >= cost.count;
      const total = allUnpriced ? 'Not known' : money(cost.totalUnits, cost.currency) + (cost.unpriced ? ' or more' : '');
      const line = (label, value) => el('div', { className: 'ca-health' }, el('span', {}, label), el('b', {}, txt(value)));
      approved = { asked, result, total };
      previewHost.replaceChildren(heading('Preview'), ...(note ? [el('p', { className: 'ca-error', role: 'alert' }, note)] : []),
        ...(result.sample || []).map(item => el('div', {}, el('small', { className: 'muted' }, item.name || core.plus(item.number)), el('div', { className: 'ca-bubble' }, txt(item.text)))),
        line('Will be sent to', plural(result.eligible, 'person', 'people')),
        ...[['Not a valid number', out.invalid], ['Listed twice', out.duplicate], ['No permission recorded', out.no_optin], ['On the STOP list', out.opted_out]].filter(row => row[1]).map(row => line(row[0], row[1])),
        line('Estimated cost', total), ...(cost.gstUnits && !allUnpriced ? [line('of which GST', money(cost.gstUnits, cost.currency))] : []),
        cost.unpriced ? muted(plural(cost.unpriced, 'person has', 'people have') + ' no price set for their country. ', button('Set rates', () => showTab('Setup'))) : '',
        out.no_optin ? muted('Record permission first for people who agreed. ', button('Open Contacts', () => showTab('Contacts'))) : '',
        muted('This is an estimate. Meta’s bill is final.'));
      actionHost.replaceChildren(...(result.eligible ? [act('Send to ' + plural(result.eligible, 'person', 'people'), confirmSend, 'btn small primary')] : [el('b', {}, 'Nobody can get this message yet.')]), act('Preview again', makePreview));
    }
    async function confirmSend() {
      const shown = approved;
      if (!shown || !core.sameRequest(shown.asked, request())) return resetPreview('The audience or message changed. Preview it again before sending.');
      const yes = await confirmModal('Send this broadcast?', 'Send “' + shown.asked.templateName + '” to ' + plural(shown.result.eligible, 'person', 'people') + ' from ' + txt(state.displayNumber || 'your number') + '. Estimated cost: ' + shown.total + '. Messages already sent cannot be taken back.', 'Send');
      if (!yes || id !== mounted || approved !== shown) return;
      form.clientId ||= crypto.randomUUID();
      const result = await invoke('broadcastCreate', { clientId: form.clientId, name: form.name.trim() || shown.asked.templateName, ...shown.asked, confirm: { eligible: shown.result.eligible, total: shown.result.estimate } });
      if (result.ok) {
        Object.assign(form, { clientId: '', name: '', pasted: '', sourceText: '', agreed: false });
        toast('Broadcast started');
        if (id === mounted) mountTab();
        return;
      }
      if (id !== mounted) return;
      if (result.code === 'changed' && result.preview) showPreview(result.preview, shown.asked, 'The audience or price changed. Check the new numbers before sending.');
      else { notify(result); if (result.code === 'nobody') resetPreview(); }
    }
    function buildForm() {
      const sendable = templates.filter(item => item.sendable);
      templatesKey = JSON.stringify(sendable.map(item => [templateKey(item), item.components]));
      if (!sendable.length) {
        formHost.replaceChildren(emptyState('No approved template yet', 'A broadcast can only use a template that Meta has approved.', [button('Open Templates', () => showTab('Templates'))]));
        previewHost.replaceChildren(heading('Preview'), muted('Choose a template first.'));
        return;
      }
      if (!current()) useTemplate(templateKey(sendable[0]));
      const name = field('Broadcast name (optional)', form.name); name.input.oninput = () => { form.name = name.input.value; };
      templateSelect = selectField('Approved template', sendable.map(item => [templateKey(item), item.name + ' · ' + item.language]), form.template);
      templateSelect.input.onchange = () => { useTemplate(templateSelect.input.value); drawVariables(); drawMedia(); drawBubble(); changed(); };
      const bubble = el('div', { className: 'ca-bubble' }), drawBubble = () => { bubble.textContent = bodyOf(current()); };
      const fallback = field('If a name is missing, use', form.fallback); fallback.input.maxLength = 40;
      fallback.input.oninput = () => { form.fallback = fallback.input.value; changed(); };
      let lastSource = form.source;
      const picker = audiencePicker(form, [['all', 'Everyone with permission'], ...sourceOptions], () => { if (form.source !== lastSource) { lastSource = form.source; drawConsent(); } changed(); });
      drawVariables(); drawMedia(); drawBubble(); drawConsent(); resetPreview();
      formHost.replaceChildren(card(heading('New broadcast'), name.node, templateSelect.node, bubble, mediaHost, variableHost, fallback.node, picker, consentHost, actionHost));
    }
    async function loadTemplates() {
      const result = await invoke('templates'); if (id !== mounted) return;
      if (!result.ok) return formHost.replaceChildren(errorCard('Templates could not be loaded', result.code, loadTemplates));
      templates = result.templates || [];
      if (JSON.stringify(templates.filter(item => item.sendable).map(item => [templateKey(item), item.components])) !== templatesKey) buildForm();
    }
    const history = broadcastHistory(historyHost, noticeHost, id);
    shellContent.append(noticeHost, el('div', { className: 'ca-broadcast-layout' }, formHost, previewHost), historyHost);
    frame.update = what => what === 'templates' ? loadTemplates() : history.load();
    frame.start = async () => {
      formHost.append(muted('Loading templates…')); previewHost.append(heading('Preview')); historyHost.append(muted('Loading history…'));
      history.load();
      await loadPeople(); await loadTemplates();
    };
  }
  /** Keeps one card per broadcast and updates it in place, so filters and focus survive progress updates. */
  function broadcastHistory(host, noticeHost, id) {
    const cards = new Map();
    async function load() {
      const result = await invoke('broadcasts'); if (id !== mounted) return;
      if (!result.ok) { cards.clear(); return host.replaceChildren(errorCard('Broadcast history could not be loaded', result.code, load)); }
      const runs = [...(result.broadcasts || [])].sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0));
      const stopped = runs.filter(run => run.state === 'paused' && run.reason === 'app_closed');
      noticeHost.replaceChildren(...stopped.map(run => card(el('p', {}, '“' + (run.name || 'Broadcast') + '” stopped when WA-CRM was closed. Press Resume to send to the remaining ' + plural(run.counts?.queued || 0, 'person', 'people') + '. Nobody gets it twice.'),
        el('div', {}, act('Resume', async () => { notify(await invoke('broadcastResume', { id: run.id })); await load(); }, 'btn small primary')))));
      if (!runs.length) { cards.clear(); return host.replaceChildren(heading('History'), muted('Your broadcasts will appear here.')); }
      const known = new Set(runs.map(run => run.id));
      const sameOrder = cards.size === runs.length && [...cards.keys()].every((key, index) => key === runs[index].id);
      if (!sameOrder) {
        const old = new Map(cards); cards.clear();
        runs.forEach(run => cards.set(run.id, old.get(run.id) || runCard(run.id, id, load)));
        host.replaceChildren(heading('History'), ...runs.filter(run => known.has(run.id)).map(run => cards.get(run.id).node));
      }
      runs.forEach(run => cards.get(run.id).update(run));
    }
    return { load };
  }
  const RUN_STATUSES = ['queued', 'submitting', 'accepted', 'sent', 'delivered', 'read', 'failed', 'unconfirmed', 'skipped'];
  function runCard(runId, id, reload) {
    const page = view.broadcast.runs[runId] ||= { offset: 0, open: false, filter: 'all' };
    const head = el('div', { className: 'ca-toolbar' }), bar = el('div', { className: 'bar', style: { width: '0%' } });
    const progress = el('div', { className: 'progress', role: 'progressbar', 'aria-label': 'Broadcast progress', 'aria-valuemin': '0', 'aria-valuemax': '100' }, bar);
    const counts = el('div', { className: 'ca-counts' }), notes = el('div', {}), actions = el('div', { className: 'ca-toolbar' }), details = el('div', { className: 'ca-data' }), rows = el('div', {});
    const filter = selectField('Show', [['all', 'Everyone'], ...[...RUN_STATUSES, 'replied'].map(status => [status, core.statusWord(status)])], page.filter);
    filter.input.onchange = () => { page.filter = filter.input.value; page.offset = 0; loadRows(); };
    let key = '', run = {};
    const command = (label, method, cls) => act(label, async () => { notify(await invoke(method, { id: runId })); await reload(); }, cls);
    async function loadRows() {
      const result = await invoke('broadcast', { id: runId, offset: page.offset, limit: 50, ...(page.filter !== 'all' ? { filter: page.filter } : {}) });
      if (id !== mounted || !page.open) return;
      if (!result.ok) return rows.replaceChildren(el('p', {}, core.codeText(result.code)));
      if (!result.rows.length && page.offset) { page.offset = 0; return loadRows(); }
      const last = page.offset + result.rows.length;
      rows.replaceChildren(...result.rows.map(item => el('div', { className: 'ca-row' }, el('span', {}, item.recipient?.name || core.plus(item.recipient?.number) || 'Unknown person'),
        el('b', {}, core.statusWord(item.status) + (item.replied ? ' · Replied' : '')), el('small', { className: 'muted' }, [item.reason ? core.codeText(item.reason) : '', core.metaText(item.code)].filter(Boolean).join(' ')))),
      result.total ? el('div', { className: 'ca-toolbar' }, el('small', { className: 'muted' }, (page.offset + 1) + '–' + last + ' of ' + result.total),
        page.offset ? button('Previous', () => { page.offset = Math.max(0, page.offset - 50); loadRows(); }) : null, last < result.total ? button('Next', () => { page.offset += 50; loadRows(); }) : null) : muted('Nobody in this list.'));
    }
    const drawDetails = () => { details.replaceChildren(...(page.open ? [filter.node, rows] : [])); if (page.open) loadRows(); };
    function update(next) {
      const nextKey = JSON.stringify(next); if (nextKey === key) return;
      key = nextKey; run = next;
      const count = status => Number(run.counts?.[status] || 0);
      const total = RUN_STATUSES.reduce((sum, status) => sum + count(status), 0), waiting = count('queued') + count('submitting');
      const percent = total ? Math.round((total - waiting) * 100 / total) : 0;
      const finished = ['complete', 'cancelled'].includes(run.state);
      head.replaceChildren(el('b', {}, run.name || 'Broadcast'), statusPill(run.state), el('small', { className: 'muted' }, run.createdAt ? clock(run.createdAt) : ''));
      progress.setAttribute('aria-valuenow', String(percent)); bar.style.width = percent + '%';
      counts.replaceChildren(...[...RUN_STATUSES, 'replied'].filter(status => count(status) || ['sent', 'delivered', 'read', 'failed', 'replied'].includes(status))
        .map(status => el('span', {}, el('b', {}, String(core.shownCount(run.counts, status))), ' ' + core.statusWord(status))));
      const why = run.state === 'paused' && run.reason ? [core.codeText(run.reason), core.metaText(run.code)].filter(Boolean).join(' ') : run.state === 'queued_run' ? core.codeText('queued_run') : '';
      notes.replaceChildren(...[why, count('unconfirmed') ? 'Not confirmed: Meta did not answer in time. The message may have been delivered, so it is not sent again.' : ''].filter(Boolean).map(text => muted(text)));
      const toggle = button(page.open ? 'Hide people' : 'View people', () => { page.open = !page.open; toggle.textContent = page.open ? 'Hide people' : 'View people'; drawDetails(); });
      const focused = actions.contains(document.activeElement) ? document.activeElement.textContent : '';
      actions.replaceChildren(...[run.state === 'paused' ? command('Resume', 'broadcastResume', 'btn small primary') : null, ['running', 'queued_run'].includes(run.state) ? command('Pause', 'broadcastPause') : null, toggle,
        act('Export CSV', () => exportRun(run)), finished ? null : act('Cancel', async () => {
          if (!await confirmModal('Cancel this broadcast?', 'The remaining people will not get it. Messages already sent cannot be taken back.', 'Cancel broadcast')) return;
          notify(await invoke('broadcastCancel', { id: runId })); await reload();
        })].filter(Boolean));
      if (focused) [...actions.children].find(node => node.textContent === focused)?.focus();
      if (page.open) loadRows();
    }
    drawDetails();
    return { node: card(head, progress, counts, notes, actions, details), update };
  }
  async function exportRun(run) {
    const rows = []; let total = Infinity;
    while (rows.length < total) {
      const page = await invoke('broadcast', { id: run.id, offset: rows.length, limit: 200 });
      if (!page.ok) return notify(page);
      total = page.total;
      if (!page.rows.length) break;
      rows.push(...page.rows.map(item => ({ number: core.csvCell(item.recipient?.number || ''), name: core.csvCell(item.recipient?.name || ''), status: core.statusWord(item.status), replied: item.replied ? 'Yes' : 'No',
        note: [item.reason ? core.codeText(item.reason) : '', core.metaText(item.code)].filter(Boolean).join(' ') })));
    }
    downloadCsv('cloudapi-' + txt(run.name || run.id).replace(/[^\w-]+/g, '-') + '.csv', rows, ['number', 'name', 'status', 'replied', 'note']);
  }

  // ----- Inbox -----
  const chatName = chat => chat.name || (chat.username ? '@' + chat.username : '') || core.plus(chat.number) || 'Unknown person';
  function inboxTab(frame, id) {
    const inbox = view.inbox;
    frame.watches = ['chats'];
    let chats = [], thread = null, searchTimer = null;
    const search = field('Search chats', inbox.search), listHost = el('div', { className: 'ca-chatlist' }), threadHost = el('div', { className: 'ca-thread' });
    const unread = check('Unread only', inbox.unread, value => { inbox.unread = value; drawList(); });
    const layout = el('div', { className: 'ca-inbox-layout' }, el('div', { className: 'ca-data' }, search.node, unread.node, listHost), threadHost);
    shellContent.append(layout);

    async function loadChats() {
      const result = await invoke('chats', { q: inbox.search.trim(), limit: 200 }); if (id !== mounted) return;
      if (!result.ok) return listHost.replaceChildren(errorCard('Chats could not be loaded', result.code, loadChats));
      chats = result.chats || [];
      drawList();
      const open = chats.find(chat => chat.id === inbox.selected);
      if (open?.unread && document.visibilityState === 'visible') invoke('markRead', { id: open.id });
      await loadThread();
    }
    function drawList() {
      const shown = chats.filter(chat => !inbox.unread || chat.unread > 0 || chat.id === inbox.selected);
      const focused = listHost.contains(document.activeElement) ? document.activeElement.dataset.id : '';
      layout.classList.toggle('has-selection', !!inbox.selected);
      if (!shown.length) return listHost.replaceChildren(inbox.search ? emptyState('No match', 'Try another name or number.') : inbox.unread ? emptyState('All read', 'There are no unread chats.') : emptyState('No chats yet', 'People who write to your Cloud API number appear here.'));
      listHost.replaceChildren(...shown.map(chat => { const node = el('button', { type: 'button', className: 'ca-chat' + (inbox.selected === chat.id ? ' active' : ''), onclick: () => openChat(chat.id) },
        el('span', { className: 'ca-chat-top' }, el('b', {}, chatName(chat)), chat.unread ? el('span', { className: 'ca-badge', 'aria-label': chat.unread + ' unread' }, String(chat.unread)) : null),
        el('small', {}, txt(chat.lastText || '')), el('small', {}, chat.lastAt ? clock(chat.lastAt) : '')); node.dataset.id = chat.id; return node; }));
      if (focused) [...listHost.children].find(node => node.dataset.id === focused)?.focus();
    }
    function openChat(chatId) {
      if (inbox.selected === chatId && thread) return;
      inbox.selected = chatId; thread = null;
      threadHost.replaceChildren(muted('Loading conversation…'));
      drawList();
      invoke('markRead', { id: chatId }); loadThread();
    }
    async function loadThread() {
      const chatId = inbox.selected;
      if (!chatId) { thread = null; return threadHost.replaceChildren(muted('Choose a chat.')); }
      const result = await invoke('chat', { id: chatId, limit: 100 }); if (id !== mounted || inbox.selected !== chatId) return;
      if (!result.ok) { thread = null; return threadHost.replaceChildren(backButton(), errorCard('This chat could not be loaded', result.code, loadThread)); }
      if (!thread || thread.id !== chatId) buildThread(result);
      thread.detail = result;
      drawMessages(); drawComposer();
    }
    const backButton = () => button('Back to chats', () => { inbox.selected = ''; thread = null; drawList(); loadThread(); }, 'btn small ghost ca-back');
    function buildThread(detail) {
      thread = { id: detail.id, detail, older: [], complete: (detail.messages || []).length < 100, messages: el('div', { className: 'ca-messages', tabIndex: 0, 'aria-label': 'Messages' }), compose: el('div', { className: 'ca-data' }), mode: '', time: null };
      threadHost.replaceChildren(el('div', { className: 'ca-toolbar' }, backButton(), el('div', { className: 'ca-who' }, el('b', {}, chatName(detail)), el('small', { className: 'muted' }, detail.number ? core.plus(detail.number) : 'Number hidden by WhatsApp'))), thread.messages, thread.compose);
    }
    function drawMessages(keepFrom) {
      const box = thread.messages, first = !box.childElementCount;
      const latest = thread.detail.messages || [], start = latest[0]?.ts ?? Infinity;
      const all = [...thread.older.filter(message => message.ts < start), ...latest];
      const atEnd = first || box.scrollHeight - box.scrollTop - box.clientHeight < 40, top = box.scrollTop;
      const pending = inbox.sending[thread.id];
      box.replaceChildren(...(thread.complete ? [] : [act('Load earlier messages', loadOlder)]), ...all.map(renderMessage),
        ...(pending && !all.some(message => message.id === pending.clientId) ? [renderMessage({ type: 'out', text: pending.text, status: 'sending', ts: Date.now() })] : []));
      if (keepFrom != null) box.scrollTop = box.scrollHeight - keepFrom;
      else box.scrollTop = atEnd ? box.scrollHeight : top;
    }
    async function loadOlder() {
      const current = thread, oldest = current.older[0] || current.detail.messages?.[0];
      const result = await invoke('chat', { id: current.id, before: oldest?.ts, limit: 100 });
      if (id !== mounted || thread !== current || !notify(result).ok) return;
      const from = current.messages.scrollHeight - current.messages.scrollTop;
      current.older = [...(result.messages || []), ...current.older]; current.complete = (result.messages || []).length < 100;
      drawMessages(from);
    }
    // The box is rebuilt only when what is allowed changes, so typing is never interrupted.
    function drawComposer() {
      const left = core.timeLeft(thread.detail.windowUntil);
      const mode = thread.detail.optedOut ? 'stopped' : left.open ? 'open' : 'closed';
      if (mode !== thread.mode) {
        thread.mode = mode; thread.time = null;
        if (mode === 'stopped') thread.compose.replaceChildren(el('p', {}, 'This person is on the STOP list, so no message can be sent.'));
        else if (mode === 'closed') thread.compose.replaceChildren(el('p', {}, 'The 24-hour window is closed. You can only send an approved template, from Broadcast.'), el('div', {}, button('Open Broadcast', () => showTab('Broadcast'))));
        else buildComposer();
      }
      if (thread.time) thread.time.textContent = 'You can reply for ' + core.duration(left.ms) + ' more.';
    }
    function buildComposer() {
      const chatId = thread.id, message = field('Message', inbox.drafts[chatId] || '', 'text', '', 'textarea');
      message.input.maxLength = 4096;
      message.input.oninput = () => { inbox.drafts[chatId] = message.input.value; };
      const send = act('Send', async () => {
        const text = message.input.value.trim();
        if (!text || inbox.sending[chatId]) return;
        // Every press is a new message id: a failed one is final, and an unconfirmed one is never sent again by us.
        const clientId = crypto.randomUUID();
        inbox.sending[chatId] = { clientId, text }; message.input.value = ''; inbox.drafts[chatId] = '';
        if (thread?.id === chatId) { drawMessages(); thread.messages.scrollTop = thread.messages.scrollHeight; }
        const result = await invoke('reply', { id: chatId, text, clientId });
        delete inbox.sending[chatId];
        if (!result.ok) {
          notify(result);
          // Not sent for sure: give the text back. Unconfirmed may have arrived, so it is not put back.
          if (result.code !== 'unconfirmed' && !inbox.drafts[chatId]) { inbox.drafts[chatId] = text; if (message.input.isConnected) message.input.value = text; }
        }
        if (id === mounted) await loadChats();
      }, 'btn small primary');
      message.input.onkeydown = event => { if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); send.click(); } };
      thread.time = el('small', { className: 'muted' });
      thread.compose.replaceChildren(message.node, el('div', { className: 'ca-toolbar' }, send, thread.time), el('small', { className: 'muted' }, 'Meta gives 1,000 free replies per number each month; after that it charges for them.'));
    }
    search.input.oninput = () => { inbox.search = search.input.value; clearTimeout(searchTimer); searchTimer = setTimeout(() => { if (id === mounted) loadChats(); }, 250); };
    frame.update = loadChats;
    frame.start = () => {
      listHost.append(muted('Loading chats…')); threadHost.append(muted('Choose a chat.')); loadChats();
      const tick = setInterval(() => { if (id !== mounted || !shellContent.isConnected) clearInterval(tick); else if (thread) drawComposer(); }, 20000);
    };
  }
  function renderMessage(message) {
    const kind = txt(message.media?.type || message.mediaType).toLowerCase();
    const media = ({ image: 'Photo', audio: 'Voice message', voice: 'Voice message', video: 'Video', document: 'File', sticker: 'Sticker', location: 'Location', contact: 'Contact card', contacts: 'Contact card' })[kind] || (message.media ? 'Attachment' : 'Message');
    const out = message.type === 'out', bad = out && ['failed', 'unconfirmed'].includes(message.status);
    return el('div', { className: 'ca-bubble' + (out ? ' out' : '') }, message.text || media,
      el('small', { className: bad ? 'ca-bad' : '' }, clock(message.ts) + (out ? ' · ' + core.statusWord(message.status) : '')));
  }

  // ----- entry -----
  RENDER.cloudapi = async body => {
    body = document.getElementById('fpBody') || body;
    if (!body) return;
    navHost = el('nav', { className: 'ca-tabs', 'aria-label': 'Cloud API sections' });
    shellContent = el('div', { className: 'ca-content' }); bannerHost = el('div', { className: 'ca-data' });
    const mine = shellContent;
    navKey = ''; active = null; mounted++;
    shellContent.append(muted('Loading connection…'));
    body.replaceChildren(navHost, shellContent);
    await loadStatus();
    if (!visible() || shellContent !== mine) return;
    paintNav();
    mountTab();
  };
  try {
    window.ott?.onCloudapi?.(event => {
      if (event?.type === 'changed') return updateEvent(event.what);
      if (!event?.number) return;
      if (event.type === 'stop' && optoutAdd(event.number, event.word || 'STOP', 'cloudapi', event.name || '')) toast((event.name || core.plus(event.number)) + ' replied STOP and was added to the opt-out list');
      if (event.type === 'start') {
        const item = optoutCfg().list.find(row => core.samePerson(row.number, event.number));
        if (item && Number(event.ts || 0) > Number(item.ts || 0)) optoutRemove(event.number);
      }
    });
  } catch (_) {}
  // The engine collects no replies until it has the STOP list once.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => optoutSync(), { once: true });
  else optoutSync();
})();
