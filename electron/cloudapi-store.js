'use strict';
const fs = require('node:fs');
const path = require('node:path');

const sleepSync = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

function renameWithRetry(from, to) {
  for (let attempt = 0; ; attempt++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (error) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code) || attempt >= 4) throw error;
      sleepSync(20 * (attempt + 1));
    }
  }
}

function atomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  renameWithRetry(tmp, file);
  try {
    const d = fs.openSync(path.dirname(file), 'r');
    fs.fsyncSync(d);
    fs.closeSync(d);
  } catch {}
}

function append(file, row, durable = true) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const fd = fs.openSync(file, 'a+');
  try {
    const st = fs.fstatSync(fd);
    if (st.size) {
      const tail = Buffer.alloc(1);
      fs.readSync(fd, tail, 0, 1, st.size - 1);
      if (tail[0] !== 10) fs.writeSync(fd, '\n');
    }
    fs.writeSync(fd, JSON.stringify(row) + '\n');
    if (durable) fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function flush(file) {
  const fd = fs.openSync(file, 'a');
  try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}

function lines(file) {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap(line => {
      try { return [JSON.parse(line)]; } catch { return []; }
    });
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

const blankState = () => ({
  rates: { asOf: '2026-10-01', currency: 'INR', gst: 18, byPrefix: { '91': { marketing: 0.8631, utility: 0.115 } } },
  optins: {}, stops: {}, templates: [], contacts: {}, health: [], displayNumber: '', unread: {}, lastInbound: {},
  optouts: null, localMarketingStops: {},
});

function createCloudStore(dir, safeStorage) {
  const accountFile = path.join(dir, 'account.bin');
  const stateFile = path.join(dir, 'state.json');
  let writable = true;
  let accountCache;
  let stateCache;
  let stateStamp = '';
  const lineCache = new Map();
  const appendHandles = new Map();

  function closeHandles() {
    for (const { fd } of appendHandles.values()) {
      try { fs.closeSync(fd); } catch {}
    }
    appendHandles.clear();
    lineCache.clear();
  }
  function setWritable(value) {
    writable = value === true;
    if (!writable) closeHandles();
  }
  function assertWritable() {
    if (!writable) throw new Error('other_window');
  }
  function stamp(file) {
    try {
      const stat = fs.statSync(file);
      return `${stat.mtimeMs}:${stat.size}`;
    } catch (error) {
      if (error.code === 'ENOENT') return 'missing';
      throw error;
    }
  }
  function account() {
    if (writable && accountCache) return accountCache.value;
    const key = stamp(accountFile);
    if (accountCache?.key === key) return accountCache.value;
    let sealed;
    try {
      sealed = fs.readFileSync(accountFile);
    } catch (error) {
      if (error.code === 'ENOENT') accountCache = { key, value: null };
      return null;
    }
    try {
      const value = JSON.parse(safeStorage.decryptString(sealed)) || null;
      accountCache = { key, value };
      return value;
    } catch {
      // The file was sealed by another Windows user or is damaged. Leave it in
      // place and act as not connected, so the app opens and can reconnect.
      accountCache = { key, value: null, unreadable: true };
      return null;
    }
  }
  function accountUnreadable() { account(); return accountCache?.unreadable === true; }
  function saveAccount(data) {
    assertWritable();
    if (!safeStorage?.isEncryptionAvailable?.()) throw new Error('no_secure_storage');
    atomic(accountFile, safeStorage.encryptString(JSON.stringify(data)));
    accountCache = { key: stamp(accountFile), value: data };
  }
  function removeAccount() {
    assertWritable();
    try { fs.unlinkSync(accountFile); } catch (error) { if (error.code !== 'ENOENT') throw error; }
    accountCache = { key: 'missing', value: null };
  }
  function state() {
    const key = stamp(stateFile);
    if (stateCache && (writable || stateStamp === key)) return stateCache;
    try {
      const raw = fs.readFileSync(stateFile, 'utf8');
      try {
        stateCache = { ...blankState(), ...JSON.parse(raw) };
      } catch {
        const corrupt = path.join(dir, 'state.corrupt.json');
        if (writable && !fs.existsSync(corrupt)) {
          const tmp = corrupt + '.' + process.pid + '.tmp';
          fs.writeFileSync(tmp, raw);
          renameWithRetry(tmp, corrupt);
        }
        stateCache = blankState();
      }
      stateStamp = key;
      return stateCache;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      stateCache = blankState();
      stateStamp = 'missing';
      return stateCache;
    }
  }
  function saveState(data) {
    assertWritable();
    atomic(stateFile, JSON.stringify(data));
    stateCache = data;
    stateStamp = stamp(stateFile);
  }
  function reload() {
    accountCache = undefined;
    stateCache = undefined;
    stateStamp = '';
    closeHandles();
    account();
    state();
  }
  function cachedLines(file) {
    // These files only ever grow, so their size says whether the cache is current.
    let size = 0;
    try { size = fs.statSync(file).size; } catch (error) { if (error.code !== 'ENOENT') throw error; }
    const cached = lineCache.get(file);
    if (cached && cached.size === size) return cached.value;
    const value = lines(file);
    lineCache.set(file, { size, value });
    return value;
  }
  function appendCached(file, row, durable) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    let handle = appendHandles.get(file);
    if (handle === undefined) {
      const fd = fs.openSync(file, 'a+');
      handle = { fd, size: -1 };
      appendHandles.set(file, handle);
    }
    const { fd } = handle;
    const st = fs.fstatSync(fd);
    if (st.size !== handle.size) {
      if (st.size) {
        const tail = Buffer.alloc(1);
        fs.readSync(fd, tail, 0, 1, st.size - 1);
        if (tail[0] !== 10) {
          fs.writeSync(fd, '\n');
          handle.size = st.size + 1;
        } else {
          handle.size = st.size;
        }
      } else {
        handle.size = 0;
      }
    }
    const line = JSON.stringify(row) + '\n';
    const cached = lineCache.get(file);
    const current = cached && cached.size === handle.size;
    fs.writeSync(fd, line);
    handle.size += Buffer.byteLength(line);
    if (current) {
      cached.value.push(JSON.parse(line));
      cached.size = handle.size;
    } else lineCache.delete(file);
    if (durable) fs.fsyncSync(fd);
  }
  function message(row, durable = true) {
    assertWritable();
    const file = path.join(dir, 'messages.jsonl');
    appendCached(file, row, durable);
  }
  function wipeHistory() {
    assertWritable();
    closeHandles();
    fs.rmSync(path.join(dir, 'messages.jsonl'), { force: true });
    fs.rmSync(path.join(dir, 'broadcasts'), { recursive: true, force: true });
  }
  function journal(id, row, durable = false) {
    assertWritable();
    const file = path.join(dir, 'broadcasts', id + '.jsonl');
    appendCached(file, row, durable);
  }
  function snapshot(id, row) { assertWritable(); atomic(path.join(dir, 'broadcasts', id + '.json'), JSON.stringify(row)); }
  function flushFile(file) {
    assertWritable();
    const handle = appendHandles.get(file);
    if (handle === undefined) return flush(file);
    fs.fsyncSync(handle.fd);
  }
  function flushMessages() { flushFile(path.join(dir, 'messages.jsonl')); }
  function flushJournal(id) { flushFile(path.join(dir, 'broadcasts', id + '.jsonl')); }
  function readSnapshot(id) {
    try { return JSON.parse(fs.readFileSync(path.join(dir, 'broadcasts', id + '.json'), 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  function broadcastIds() {
    try { return fs.readdirSync(path.join(dir, 'broadcasts')).filter(x => x.endsWith('.json')).map(x => x.slice(0, -5)); }
    catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  }
  return { account, accountUnreadable, wipeHistory, saveAccount, removeAccount, state, saveState, message, journal, snapshot, readSnapshot,
    broadcastIds, lines: cachedLines, dir, setWritable, reload, flushMessages, flushJournal };
}

module.exports = { createCloudStore, atomic, append, flush, lines, blankState };
