/* CommentFlow lead sync: merge rules, audience/opt-out rules and the sync engine.
   No browser or Electron dependencies, and nothing in here can send a WhatsApp message. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.CommentFlow = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const digits = (v) => String(v == null ? '' : v).replace(/\D/g, '');
  const tail = (v) => digits(v).slice(-10);
  const valid = (n) => (/^\d{10,15}$/.test(n) ? n : '');
  // CommentFlow already sends full international numbers, so they are stored exactly as they come.
  const remotePhone = (v) => valid(digits(v));
  // Only for recognising a number somebody saved by hand (09876…, 0091…, 9876…). Never used to
  // change where a message goes: a bare 65xxxxxxxx is a Singapore number, not an Indian one.
  function phone(value) {
    let n = digits(value);
    if (n.startsWith('00')) n = n.slice(2);
    if (n.length === 11 && n[0] === '0') n = n.slice(1);
    if (n.length === 10 && /^[6-9]/.test(n)) n = '91' + n;
    return valid(n);
  }
  const cfIds = (l) => (l.cf ? [...new Set([l.cf.id, ...(l.cf.ids || [])].filter(Boolean).map(String))] : []);
  function hasWork(l) {
    return !!(String(l.notes || '').trim() || (l.logs || []).length || l.seqId || l.seqActive
      || (l.status && l.status !== 'contacted') || (l.type && l.type !== 'new')
      || (l.source && l.source !== 'commentflow')
      || (l.cf && l.name && l.name !== l.cf.name));
  }
  // Two local leads turned out to be the same person: nothing the user wrote may get lost.
  function absorb(keep, drop) {
    const a = String(keep.notes || '').trim(), b = String(drop.notes || '').trim();
    if (b && !a.includes(b)) keep.notes = a ? a + '\n' + b : b;
    keep.logs = [...(keep.logs || []), ...(drop.logs || [])].sort((x, y) => (y.ts || 0) - (x.ts || 0)).slice(0, 30);
    if (!keep.seqActive && drop.seqActive) for (const k of ['seqId', 'seqStep', 'seqActive', 'seqNextTs', 'accId']) keep[k] = drop[k];
    if ((!keep.status || keep.status === 'contacted') && drop.status) keep.status = drop.status;
    if ((!keep.type || keep.type === 'new') && drop.type) keep.type = drop.type;
  }
  function mergePage(existing, rows, state, now = Date.now) {
    const leads = existing.map((x) => ({ ...x })), dropped = new Set();
    const deleted = new Set((state && state.deleted) || []), seenIds = new Set();
    const byId = new Map(), byPhone = new Map();
    leads.forEach((l) => cfIds(l).forEach((id) => byId.set(id, l)));
    leads.forEach((l) => { const p = digits(l.number); if (p && !byPhone.has(p)) byPhone.set(p, l); });
    leads.forEach((l) => { const p = phone(l.number); if (p && !byPhone.has(p)) byPhone.set(p, l); });
    const added = [];
    for (const r of rows || []) {
      const id = String(r.id || ''); if (!id || deleted.has(id)) continue;
      seenIds.add(id);
      const p = remotePhone(r.phone), handle = String(r.igUsername || '').replace(/^@/, '');
      const display = String(r.name || '') || (handle ? '@' + handle : '');
      let l = byId.get(id) || (p && byPhone.get(p));
      if (!l) {
        l = { id: 'CF' + id, number: p, name: display, type: 'new', status: 'contacted', notes: '', source: 'commentflow', createdTs: now(), accId: '', seqId: null, seqStep: 0, seqActive: false, seqNextTs: 0, logs: [] };
        added.push(l); if (p) byPhone.set(p, l);
      } else if (p && digits(l.number) !== p) {
        // Fill a missing number, or follow a correction made in CommentFlow. A number that came
        // from anywhere else, or that a follow-up is already using, is left alone.
        const corrected = l.number && l.source === 'commentflow' && !l.seqActive && l.cf && l.cf.phone === digits(l.number) && cfIds(l).length === 1;
        if (!l.number || corrected) {
          const other = byPhone.get(p);
          if (other && other !== l) {
            const keep = hasWork(other) ? other : l, drop = keep === other ? l : other;
            const ids = [...new Set([...cfIds(l), ...cfIds(other)])], cf = { ...(l.cf || {}), ids };
            if (keep === l) l.number = p;
            absorb(keep, drop); keep.cf = cf; dropped.add(drop);
            byPhone.set(p, keep); ids.forEach((x) => byId.set(x, keep));
            l = keep;
          } else {
            if (byPhone.get(digits(l.number)) === l) byPhone.delete(digits(l.number));
            l.number = p; byPhone.set(p, l);
          }
        }
      }
      const prior = (l.cf && l.cf.name) || '';
      if (display && (!l.name || (prior && l.name === prior) || l.name === l.number)) l.name = display;
      l.cf = {
        id, ids: [...new Set([...cfIds(l), id])], ig: handle, stage: String(r.stage || ''), status: String(r.status || ''),
        consentAt: String(r.consentAt || ''), updatedAt: String(r.updatedAt || ''), optedOut: !!r.optedOut, name: display, phone: p, gone: false,
      };
      byId.set(id, l);
    }
    return { leads: [...added.reverse(), ...leads].filter((l) => !dropped.has(l)), seenIds: [...seenIds] };
  }
  function reconcileFull(leads, seenIds) {
    const seen = new Set(seenIds || []);
    return leads.map((l) => { const ids = cfIds(l); return ids.length && !ids.some((id) => seen.has(id)) ? { ...l, cf: { ...l.cf, gone: true } } : l; });
  }
  const lost = (s) => String(s || '').trim().toLowerCase() === 'lost';
  // Who may be in the "CommentFlow leads" audience: consent given, reachable, still wanted.
  function audienceItems(leads, optList) {
    const out = new Set((optList || []).map((x) => tail(x.number))), seen = new Set(), items = [];
    for (const l of leads || []) {
      const n = valid(digits(l.number));
      if (!l.cf || !l.cf.consentAt || l.cf.gone || l.cf.optedOut || lost(l.cf.status) || lost(l.status)) continue;
      if (!n || seen.has(n) || out.has(tail(n))) continue;
      seen.add(n); items.push({ jid: n + '@c.us', name: l.name || '' });
    }
    return items;
  }
  // Local STOPs CommentFlow has not been told about. Worked out from the leads each time, so only
  // numbers that came from CommentFlow can ever appear here.
  function optoutsToSend(leads, optList, state) {
    const sent = new Set((state && state.sentOptouts) || []);
    const local = new Set((optList || []).filter((x) => x.word !== 'CommentFlow').map((x) => tail(x.number)));
    const res = new Set();
    for (const l of leads || []) {
      const n = valid(digits(l.number));
      if (n && cfIds(l).length && !l.cf.optedOut && local.has(tail(n)) && !sent.has(n)) res.add(n);
    }
    return [...res];
  }
  const freshSync = { cursor: '', fullCursor: '', fullStartedAt: 0, fullSeen: [], lastFullAt: 0 };
  function createSyncEngine(io) {
    let busy = false, epoch = 0;
    const now = io.now || Date.now, wait = io.wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
    const patch = (p) => { const s = { ...io.getState(), ...p }; io.setState(s); return s; };
    async function run(force = false) {
      if (busy) return { ok: false, code: 'busy' };
      busy = true; const runId = ++epoch, stale = () => runId !== epoch;
      const cancelled = { ok: false, code: 'cancelled' };
      const fail = (code, retryAfterMs) => { patch({ lastError: code }); return { ok: false, code, retryAfterMs: retryAfterMs || 0 }; };
      try {
        const status = await io.status(); if (stale()) return cancelled;
        if (!status || !status.connected) return { ok: false, code: (status && status.code) || 'not_connected' };
        let s = io.getState();
        // A different key may be a different account, which knows nothing we told the last one.
        if (s.connectionId !== status.connectionId) s = patch({ ...freshSync, connectionId: status.connectionId, sentOptouts: [] });
        const full = !!(force || !s.lastFullAt || now() - s.lastFullAt >= 86400000);
        if (full && !s.fullStartedAt) s = patch({ fullStartedAt: now(), fullCursor: '', fullSeen: [] });
        let cursor = (full ? s.fullCursor : s.cursor) || '', complete = false, pages = 0;
        while (pages++ < (io.maxPages || 500)) {
          const r = await io.page({ cursor, limit: 100 });
          if (stale()) return cancelled;
          if (!r || !r.ok) return fail((r && r.code) || 'bad_response', r && r.retryAfterMs);
          // Read everything again: the user may have edited or deleted a lead during the request.
          const rows = r.data || [], merged = mergePage(io.getLeads(), rows, io.getState(), now);
          io.setLeads(merged.leads);
          if (io.afterPage) io.afterPage(rows);
          // The page is stored, so the cursor may move. An empty last cursor keeps the old one.
          const next = String(r.nextCursor || '') || cursor;
          s = io.getState();
          const seen = full ? { fullCursor: next, fullSeen: [...new Set([...(s.fullSeen || []), ...merged.seenIds])] } : { cursor: next };
          s = patch({ ...seen, lastSyncAt: now(), lastCount: merged.leads.filter((x) => x.cf && !x.cf.gone).length });
          if (!r.hasMore) { complete = true; cursor = next; break; }
          if (next === cursor) return fail('bad_response');
          cursor = next; await wait(600);
          if (stale()) return cancelled;
        }
        if (!complete) return fail('bad_response');
        if (full) {
          io.setLeads(reconcileFull(io.getLeads(), io.getState().fullSeen));
          patch({ cursor, lastFullAt: now(), fullCursor: '', fullStartedAt: 0, fullSeen: [], lastCount: io.getLeads().filter((x) => x.cf && !x.cf.gone).length });
        }
        patch({ lastError: '' });
        if (io.flush) await io.flush();
        return stale() ? cancelled : { ok: true, full, pages };
      } finally { if (runId === epoch) busy = false; }
    }
    return { run, cancel() { epoch++; busy = false; }, get busy() { return busy; } };
  }
  return { phone, digits, tail, cfIds, hasWork, mergePage, reconcileFull, audienceItems, optoutsToSend, freshSync, createSyncEngine };
});
