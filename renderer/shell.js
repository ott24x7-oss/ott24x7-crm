// ================= premium shell: Home dashboard + command palette =================
// UI only. Reads the same stores every feature already writes; the only things it writes
// are the bot on/off flag (exactly what the Autoreply toggle writes) and nothing else.

(function () {
  const DAY = 86400000;
  const IS_MAC = /Mac/i.test(navigator.platform || navigator.userAgent || '');
  const KEY_LABEL = IS_MAC ? '\u2318K' : 'Ctrl+K';
  const endOfToday = () => { const d = new Date(); d.setHours(23, 59, 59, 999); return d.getTime(); };
  const fmtWhen = (ts) => {
    const d = new Date(ts); const now = new Date();
    const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === now.toDateString()) return 'Today ' + time;
    if (ts < now.getTime()) return 'Overdue · ' + d.toLocaleDateString([], { day: 'numeric', month: 'short' });
    return d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ' ' + time;
  };
  const featureById = (id) => FEATURES.find((f) => f.id === id);
  const open = (id) => { const f = featureById(id); if (f) openFeature(f); };

  function licenceState() {
    if (trialInfo && trialInfo.isTrial) {
      const days = trialInfo.expiresAt ? Math.max(0, Math.ceil((new Date(trialInfo.expiresAt) - Date.now()) / DAY)) : 0;
      return { trial: true, days, text: days === 1 ? '1 day left' : days + ' days left', sub: 'Free trial' };
    }
    const exp = store.get('ott_lic_exp', '');
    if (exp) {
      const days = Math.ceil((new Date(exp) - Date.now()) / DAY);
      if (!isNaN(days)) return { trial: false, days, text: days > 3650 ? 'Lifetime' : days + ' days left', sub: 'Licensed until ' + new Date(exp).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) };
    }
    return { trial: false, days: null, text: 'Active', sub: 'Licensed on this device' };
  }

  function followUps() {
    const end = endOfToday();
    const out = [];
    for (const L of store.get('ott_leads', [])) {
      if (L.seqActive && L.seqNextTs && L.seqNextTs <= end) out.push({ ts: L.seqNextTs, title: L.name || ('+' + L.number), sub: 'Lead follow-up · ' + (L.status || 'new'), kind: 'lead' });
    }
    for (const r of store.get('ott_reminders', [])) {
      const t = new Date(r.when).getTime();
      if (r.status === 'pending' && t <= end) out.push({ ts: t, title: r.title || 'Reminder', sub: 'Reminder' + (r.number ? ' · +' + r.number : ''), kind: 'reminder' });
    }
    return out.sort((a, b) => a.ts - b.ts);
  }

  function kpi(label, value, sub, opts = {}) {
    return el('div', { className: 'hm-kpi' + (opts.tone ? ' ' + opts.tone : '') },
      el('span', { className: 'k-lab' }, label),
      el('b', {}, value),
      sub ? el('span', { className: 'k-sub' }, sub) : null,
      opts.action || null);
  }

  RENDER.home = (b) => {
    const acc = accounts.find((a) => a.id === activeId);
    const st = activeId ? statusMap[activeId] : null;
    const stText = { connected: 'Connected', qr: 'Scan QR to link', sync: 'Syncing…', load: 'Loading…' }[st] || (acc ? 'Starting…' : 'No account');
    const hr = new Date().getHours();
    const hello = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';

    b.append(el('div', { className: 'hm-hero' },
      el('div', {}, el('h2', {}, hello), el('p', {}, acc ? accLabel(activeId) : 'Add a WhatsApp account to get started')),
      el('span', { className: 'hm-conn ' + (st === 'connected' ? 'on' : '') }, el('i', { 'aria-hidden': 'true' }), stText)));

    if (!acc) {
      b.append(emptyState('Link your first WhatsApp number', 'Scan the QR once — your chats, bot and broadcasts all run from here.',
        [el('button', { type: 'button', className: 'btn primary', onclick: () => addAccount() }, '＋ Add WhatsApp account')]));
    }

    const grid = el('div', { className: 'hm-grid' });

    // Bot ON/OFF — same flag and same apply call as the Autoreply panel.
    if (acc) {
      const key = `ott_ar_${activeId}`;
      const cfg = store.get(key, { on: false, rules: [], fallback: '' });
      const t = chk(!!cfg.on); t.setAttribute('aria-label', 'Autoreply bot on or off');
      const val = el('b', {}, cfg.on ? 'ON' : 'OFF');
      const card = kpi('Autoreply bot', '', (cfg.rules || []).length + ' rules', { tone: cfg.on ? 'good' : '' });
      card.querySelector('b').replaceWith(el('div', { className: 'hm-toggle' }, val, t));
      t.onchange = () => {
        const c = store.get(key, { on: false, rules: [], fallback: '' });
        c.on = t.checked; store.set(key, c); applyAutoreply(activeId);
        val.textContent = c.on ? 'ON' : 'OFF'; card.classList.toggle('good', c.on);
        try { refreshRailBadges(); } catch (_) {}
        toast(c.on ? 'Bot started' : 'Bot stopped');
      };
      grid.append(card);
    }

    const fu = followUps();
    grid.append(kpi("Today's follow-ups", String(fu.length), fu.length ? 'Due today or overdue' : 'All caught up', { tone: fu.length ? 'warn' : '' }));

    const pend = store.get('ott_schedule', []).filter((j) => j.status === 'pending');
    const next = pend.map((j) => new Date(j.when).getTime()).filter((x) => !isNaN(x)).sort((a, c) => a - c)[0];
    grid.append(kpi('Scheduled', String(pend.length), next ? 'Next: ' + fmtWhen(next) : 'Nothing queued',
      { action: el('button', { type: 'button', className: 'linkish', onclick: () => open('schedule') }, 'Open schedule →') }));

    const lb = store.get('ott_ui_last_bcast', null);
    grid.append(kpi('Last broadcast', lb ? lb.ok + ' sent' : '—',
      lb ? (lb.fail ? lb.fail + ' failed · ' : '') + fmtWhen(lb.ts) + (lb.stopped ? ' · stopped' : '') : 'No broadcast yet',
      { tone: lb && lb.fail ? 'bad' : '', action: el('button', { type: 'button', className: 'linkish', onclick: () => open('broadcast') }, 'New broadcast →') }));

    const lic = licenceState();
    grid.append(kpi(lic.trial ? 'Free trial' : 'Licence', lic.text, lic.sub, {
      tone: lic.trial && lic.days <= 2 ? 'bad' : lic.trial ? 'warn' : 'good',
      action: lic.trial || (lic.days != null && lic.days <= 30)
        ? el('button', { type: 'button', className: 'btn small primary', onclick: () => { try { ott.openExternal(BUY_URL); } catch (_) {} } }, 'Upgrade')
        : null,
    }));
    b.append(grid);

    // Follow-up list
    b.append(el('div', { className: 'fp-sec' }, "Today's follow-ups", el('span', {}, 'Lead sequences and reminders due today')));
    if (!fu.length) {
      b.append(emptyState('No follow-ups due', 'Add a lead from any chat, or set a reminder — it shows up here on the day.',
        [el('button', { type: 'button', className: 'btn small', onclick: () => open('reminder') }, '＋ Reminder'),
          el('button', { type: 'button', className: 'btn small', onclick: () => open('leads') }, 'Lead Manager')]));
    } else {
      const list = el('div', { className: 'hm-list' });
      fu.slice(0, 8).forEach((x) => list.append(el('button', { type: 'button', className: 'hm-row' + (x.ts < Date.now() ? ' late' : ''), onclick: () => open(x.kind === 'lead' ? 'leads' : 'reminder') },
        el('span', { className: 'hm-when' }, fmtWhen(x.ts)), el('span', { className: 'hm-t' }, el('b', {}, x.title), el('small', {}, x.sub)))));
      if (fu.length > 8) list.append(el('div', { className: 'muted small' }, '+' + (fu.length - 8) + ' more'));
      b.append(list);
    }

    // Quick actions
    b.append(el('div', { className: 'fp-sec' }, 'Quick actions', el('span', {}, 'Press ' + KEY_LABEL + ' to jump to any feature')));
    const qa = el('div', { className: 'hm-actions' });
    [['broadcast', 'New broadcast'], ['autoreply', 'Bot rules'], ['quick', 'Quick replies'], ['invoice', 'Create invoice'], ['leads', 'Leads'], ['schedule', 'Schedule']]
      .forEach(([id, n]) => { const f = featureById(id); if (f) qa.append(el('button', { type: 'button', className: 'hm-act', onclick: () => open(id) }, svg(f.icon), n)); });
    b.append(qa);
  };

  // ---------------- Ctrl+K command palette ----------------
  let pal = null;
  function closePalette() { if (!pal) return; const prev = pal.prev; pal.scrim.remove(); pal = null; try { prev && prev.focus(); } catch (_) {} }
  function openPalette() {
    if (licLocked) return;
    if (pal) return closePalette();
    const items = [
      ...FEATURES.filter((f) => f.id).map((f) => ({ name: f.name, icon: f.icon, hint: f.id === 'home' ? 'Dashboard' : ({ sell: 'Sell', reply: 'Reply', manage: 'Manage' })[railGroupOf(f.id)] || 'Tools', run: () => openFeature(f) })),
      { name: 'Add WhatsApp account', hint: 'Account', run: () => addAccount() },
      ...accounts.map((a) => ({ name: 'Switch to ' + accLabel(a.id), hint: 'Account', run: () => switchAccount(a.id) })),
      { name: 'Change colour theme', hint: 'Settings', run: () => openThemePicker() },
      ...(window.voiceGuide ? [{ name: voiceGuide.isOn() ? 'Turn voice guide off' : 'Turn voice guide on', hint: 'Settings', run: () => voiceGuide.toggle() }] : []),
      { name: 'Check for updates', hint: 'Settings', run: () => { const v = document.getElementById('verBadge'); if (v) v.click(); } },
      { name: 'Toggle sidebar', hint: 'View', run: () => setRailCollapsed(!document.body.classList.contains('rail-collapsed')) },
    ];
    const input = el('input', { type: 'text', placeholder: 'Type a feature or action…', 'aria-label': 'Command', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'cmdkList', autocomplete: 'off', spellcheck: false });
    const list = el('div', { className: 'cmdk-list', id: 'cmdkList', role: 'listbox' });
    let sel = 0, shown = [];
    const draw = () => {
      const q = input.value.trim().toLowerCase();
      shown = items.filter((i) => !q || i.name.toLowerCase().includes(q) || (i.hint || '').toLowerCase().includes(q));
      sel = Math.min(sel, Math.max(0, shown.length - 1));
      list.innerHTML = '';
      if (!shown.length) list.append(el('div', { className: 'cmdk-none' }, 'No match'));
      shown.forEach((i, k) => {
        const row = el('div', { className: 'cmdk-row' + (k === sel ? ' on' : ''), role: 'option', id: 'cmdk-' + k, 'aria-selected': k === sel ? 'true' : 'false',
          onmousemove: () => { if (sel !== k) { sel = k; paintSel(); } }, onclick: () => pick(k) },
          i.icon ? svg(i.icon) : el('span', { className: 'cmdk-ico' }, '›'), el('span', { className: 'cmdk-name' }, i.name), el('span', { className: 'cmdk-hint' }, i.hint || ''));
        list.append(row);
      });
      input.setAttribute('aria-activedescendant', shown.length ? 'cmdk-' + sel : '');
    };
    const paintSel = () => {
      list.querySelectorAll('.cmdk-row').forEach((r, k) => { r.classList.toggle('on', k === sel); r.setAttribute('aria-selected', k === sel ? 'true' : 'false'); });
      const r = list.querySelector('.cmdk-row.on'); if (r) r.scrollIntoView({ block: 'nearest' });
      input.setAttribute('aria-activedescendant', 'cmdk-' + sel);
    };
    const pick = (k) => { const it = shown[k]; closePalette(); if (it) it.run(); };
    input.oninput = () => { sel = 0; draw(); };
    input.onkeydown = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(shown.length - 1, sel + 1); paintSel(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); paintSel(); }
      else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePalette(); }
    };
    const box = el('div', { className: 'cmdk', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Command palette' },
      el('div', { className: 'cmdk-in' }, svg('<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>'), input, el('kbd', {}, 'Esc')),
      list);
    const scrim = el('div', { className: 'cmdk-scrim', onclick: (e) => { if (e.target === scrim) closePalette(); } }, box);
    pal = { scrim, prev: document.activeElement };
    document.body.append(scrim);
    draw();
    input.focus();
  }
  window.openPalette = openPalette; window.closePalette = closePalette;

  document.addEventListener('keydown', (e) => {
    if (licLocked) return;
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (e.key === 'k' || e.key === 'K')) {
      if (document.getElementById('app')?.classList.contains('hidden')) return;
      e.preventDefault(); e.stopPropagation(); openPalette();
    }
  }, true);

  window.addEventListener('DOMContentLoaded', () => {
    const b = document.getElementById('cmdkBtn');
    if (b) b.addEventListener('click', openPalette);
    if (IS_MAC) {
      document.documentElement.classList.add('is-mac');
      if (b) b.title = 'Search features (\u2318K)';
      const k = b && b.querySelector('kbd'); if (k) k.textContent = '\u2318K';
    }
    const lic = document.querySelector('.lic-pill');
    if (lic) lic.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); lic.click(); } });
    const v = document.getElementById('verBadge');
    if (v) v.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); v.click(); } });
  });

  // Collapsed icon rail: a real tooltip (the rail scrolls, so a CSS ::after would be clipped).
  let tip = null;
  const hideTip = () => { if (tip) { tip.remove(); tip = null; } };
  const showTip = (it) => {
    hideTip();
    if (!document.body.classList.contains('rail-collapsed') || !it.dataset.tip) return;
    const r = it.getBoundingClientRect();
    tip = el('div', { className: 'rail-tip', role: 'tooltip' }, it.dataset.tip);
    tip.style.left = (r.right + 10) + 'px'; tip.style.top = (r.top + r.height / 2 - 15) + 'px';
    document.body.append(tip);
  };
  document.addEventListener('mouseover', (e) => { const it = e.target.closest && e.target.closest('.rail-item'); if (it) showTip(it); else hideTip(); });
  document.addEventListener('focusin', (e) => { const it = e.target.closest && e.target.closest('.rail-item'); if (it) showTip(it); else hideTip(); });
  document.addEventListener('click', hideTip, true);

  // Keep rail badges honest without touching the poll loop (scheduler and bot run elsewhere).
  // Home re-paints in place (never steals focus from WhatsApp) when what it shows changes.
  let homeSig = '';
  const homeSignature = () => JSON.stringify([activeId, activeId && statusMap[activeId], activeId && meMap[activeId], accounts.length,
    store.get('ott_ui_last_bcast', null), store.get('ott_schedule', []).filter((j) => j.status === 'pending').length, followUps().length]);
  setInterval(() => {
    try {
      if (document.getElementById('app').classList.contains('hidden')) return;
      refreshRailBadges();
      if (openFeatureId !== 'home') { homeSig = ''; return; }
      const sig = homeSignature(); if (!homeSig) { homeSig = sig; return; }
      if (sig === homeSig) return; homeSig = sig;
      const body = document.getElementById('fpBody'); if (body.contains(document.activeElement) && document.activeElement !== body) return;
      const top = body.scrollTop; body.innerHTML = ''; RENDER.home(body); body.scrollTop = top;
      const acc = document.getElementById('fpAcc'); if (acc && activeId) acc.textContent = accLabel(activeId);
    } catch (_) {}
  }, 3000);
})();
