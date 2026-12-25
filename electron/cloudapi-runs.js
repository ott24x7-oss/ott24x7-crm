'use strict';

const ordered = ['submitting', 'unconfirmed', 'accepted', 'sent', 'delivered', 'read'];

function forwardStatus(old, status, extra = {}, now = Date.now()) {
  const current = old.status || 'queued';
  if (['skipped', 'failed', 'read'].includes(current) && status !== current) return null;
  if (status === 'failed' && !['submitting', 'unconfirmed', 'accepted', 'sent'].includes(current)) return null;
  if (current !== 'submitting' && current !== 'unconfirmed' && current !== 'queued') {
    if (status !== 'failed' && ordered.indexOf(status) < ordered.indexOf(current)) return null;
  }
  if (status === 'queued' && current !== 'submitting' && current !== 'queued') return null;
  return { ...old, status, ...extra, ts: now };
}

function countRows(run) {
  const counts = {
    queued: run.recipients.length,
    submitting: 0,
    accepted: 0,
    sent: 0,
    delivered: 0,
    read: 0,
    failed: 0,
    unconfirmed: 0,
    skipped: 0,
    replied: 0,
  };
  for (const row of run.rows.values()) {
    if (row.status && row.status !== 'queued') counts.queued--;
    if (row.status && row.status !== 'queued' && counts[row.status] !== undefined) counts[row.status]++;
    if (row.replied) counts.replied++;
  }
  counts.queued = Math.max(0, counts.queued);
  return counts;
}

module.exports = { ordered, forwardStatus, countRows };
