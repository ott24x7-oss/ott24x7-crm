'use strict';

function contactIndex(contacts = {}) {
  const byUser = new Map();
  for (const [key, contact] of Object.entries(contacts)) {
    if (!key.startsWith('u:') && contact.userId) byUser.set(String(contact.userId), key);
  }
  return byUser;
}

function canonicalId(message, byUser) {
  return message.number || byUser.get(String(message.userId || ''))
    || (message.userId ? 'u:' + message.userId : '');
}

function statusesByWamid(messages, ordered) {
  const result = new Map();
  for (const message of messages) {
    if (message.type !== 'status' || !message.wamid) continue;
    const old = result.get(message.wamid);
    if (!old || (message.status === 'failed' && ['accepted', 'sent'].includes(old))
        || ordered.indexOf(message.status) > ordered.indexOf(old)) result.set(message.wamid, message.status);
  }
  return result;
}

function lastInbound(state, number, userId) {
  return Math.max(Number(state.lastInbound?.[number] || 0), Number(state.lastInbound?.['u:' + userId] || 0));
}

module.exports = { contactIndex, canonicalId, statusesByWamid, lastInbound };
