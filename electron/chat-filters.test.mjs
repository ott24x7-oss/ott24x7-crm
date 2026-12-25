// Chat Filters run inside the WhatsApp page; these run the same code against a fake engine.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../renderer/app.js', import.meta.url), 'utf8').replace(/\r/g, '');
const from = src.indexOf('const CHAT_FILTERS');
const code = src.slice(from, src.indexOf('\n}\n', src.indexOf('async function chatFilter(', from)) + 2);

const chat = (id, extra = {}) => {
  const server = id.split('@')[1];
  return { id: { _serialized: id, server }, isGroup: server === 'g.us', unreadCount: 0, contact: {}, ...extra };
};
const CHATS = [
  chat('1@c.us', { contact: { isMyContact: true }, unreadCount: 2 }),
  chat('2@lid', { contact: { isAddressBookContact: true } }),
  chat('3@c.us', { unreadCount: -1 }),
  chat('4@g.us', { unreadCount: 5 }),
  chat('5@newsletter'),
];
let calls, toasts, native, linked, chats, listener, run;

beforeEach(() => {
  calls = []; toasts = []; native = true; linked = true; chats = CHATS; listener = null;
  globalThis.window = { WPP: {
    conn: { isAuthenticated: async () => linked },
    on: (_name, fn) => { listener = fn; },
    chat: {
      list: async (o) => (o.withLabels ? chats.slice(0, 1) : chats),
      setChatList: async (kind, ids) => {
        calls.push([kind, ids]);
        if (native === 'throws' && kind !== 'custom' && kind !== 'all') throw new Error('unknown filter');
        if (native === true && listener && kind !== 'custom') listener({ kind, label: ids ? ids[0] : null });
      },
    },
  } };
  const wv = { executeJavaScript: async (js) => (0, eval)(js) };
  run = new Function('activeWv', 'toast', `${code}; return chatFilter;`)(() => wv, (m, t) => toasts.push([m, t]));
});

test('every menu entry has a filter behind it', () => {
  const subs = src.match(/id: 'chatfilters'.*?sub: (\[\[.*?\]\])/)[1];
  const map = new Function(`${code}; return CHAT_FILTERS;`)();
  for (const [id] of (0, eval)(subs)) if (id !== 'label') assert.ok(map[id], id);
});

test('WhatsApp does the filtering when it confirms the filter', async () => {
  const kinds = { unread: 'unread', groups: 'group', chats: 'personal', contacts: 'contact', noncontacts: 'non_contact' };
  for (const [name, kind] of Object.entries(kinds)) {
    calls = [];
    await run(name);
    assert.deepStrictEqual(calls, [[kind, undefined]], name);
  }
  assert.ok(toasts.every(([, t]) => t === 'ok'));
});

test('All clears the filter', async () => {
  await run('all');
  assert.deepStrictEqual(calls, [['all', undefined]]);
  assert.deepStrictEqual(toasts, [['Showing all chats', 'ok']]);
});

for (const mode of [false, 'throws']) {
  test(`shows the matching chats itself when WhatsApp ${mode ? 'rejects' : 'ignores'} the filter`, async () => {
    native = mode;
    const want = {
      unread: ['1@c.us', '3@c.us', '4@g.us'], groups: ['4@g.us'], chats: ['1@c.us', '2@lid', '3@c.us'],
      contacts: ['1@c.us', '2@lid'], noncontacts: ['3@c.us'],
    };
    for (const [name, ids] of Object.entries(want)) {
      await run(name);
      assert.deepStrictEqual(calls.at(-1), ['custom', ids], name);
    }
  });
}

test('a label is filtered by its id', async () => {
  await run('label', { id: '7', name: 'New order' });
  assert.deepStrictEqual(calls, [['labels', ['7']]]);
  native = false; window.__ottFilter = {};
  await run('label', { id: '8', name: 'Paid' });
  assert.deepStrictEqual(calls.at(-1), ['custom', ['1@c.us']]);
});

test('no match goes back to all chats and says so', async () => {
  native = false; chats = [];
  await run('unread');
  assert.deepStrictEqual(calls.at(-1), ['all', undefined]);
  assert.match(toasts[0][0], /No chats match/);
});

test('a quick second click wins over a slow first one', async () => {
  native = false;
  await Promise.all([run('unread'), run('groups')]);
  assert.deepStrictEqual(calls.filter(([k]) => k === 'custom'), [['custom', ['4@g.us']]]);
  assert.strictEqual(toasts.length, 1);
});

test('says why when WhatsApp is not linked or still loading', async () => {
  linked = false; await run('unread');
  window.WPP = undefined; await run('unread');
  assert.match(toasts[0][0], /Link this WhatsApp/);
  assert.match(toasts[1][0], /still loading/);
  assert.deepStrictEqual(calls, []);
});
