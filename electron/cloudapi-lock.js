'use strict';
const fs = require('node:fs');
const path = require('node:path');

const pauseCell = new Int32Array(new SharedArrayBuffer(4));

// Antivirus and backup tools can hold the file for a moment on Windows. One
// such moment must not cost the window its lock and pause a broadcast.
function retryBusy(work) {
  for (let attempt = 0; ; attempt++) {
    try {
      return work();
    } catch (error) {
      if (attempt >= 4 || !['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) throw error;
      Atomics.wait(pauseCell, 0, 0, 10 * (attempt + 1));
    }
  }
}

function createCloudLock({ dir, owner, now = Date.now, stopped = () => false, onAcquire = () => {}, onLose = () => {} }) {
  const file = path.join(dir, 'lock');
  let held = false;

  function setHeld() {
    const regained = !held;
    held = true;
    onAcquire(regained);
    return true;
  }

  function lose() {
    if (held) onLose();
    held = false;
    return false;
  }

  function staleExisting() {
    let content = '';
    let signature = '';
    let unreadable = false;
    try {
      content = fs.readFileSync(file, 'utf8');
      const stat = fs.statSync(file);
      const previous = JSON.parse(content);
      if (previous.owner === owner) return { self: true };
      let alive = true;
      try {
        process.kill(Number(previous.pid), 0);
      } catch (error) {
        alive = error.code === 'EPERM';
      }
      if (alive && now() - Number(previous.ts || 0) < 90000) return { stale: false };
      signature = `${stat.ino}:${stat.mtimeMs}:${stat.size}`;
    } catch (error) {
      try {
        const stat = fs.statSync(file);
        if (now() - stat.mtimeMs < 90000) return { stale: false };
        signature = `${stat.ino}:${stat.mtimeMs}:${stat.size}`;
        unreadable = true;
      } catch {
        if (error.code !== 'ENOENT') return { stale: false };
        return { missing: true };
      }
    }
    return { stale: true, content, signature, unreadable };
  }

  function removeStale(stale) {
    if (!stale.stale) return !stale.missing;
    try {
      const stat = fs.statSync(file);
      const signature = `${stat.ino}:${stat.mtimeMs}:${stat.size}`;
      if (signature !== stale.signature) return false;
      if (!stale.unreadable && fs.readFileSync(file, 'utf8') !== stale.content) return false;
      fs.unlinkSync(file);
      return true;
    } catch (error) {
      return error.code === 'ENOENT';
    }
  }

  function acquire() {
    if (stopped()) return false;
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {
      return lose();
    }
    const existing = staleExisting();
    if (existing.self) return setHeld();
    if (!existing.missing && !existing.stale) return lose();
    if (existing.stale && !removeStale(existing)) return lose();
    try {
      fs.writeFileSync(file, JSON.stringify({ owner, pid: process.pid, ts: now() }), { flag: 'wx' });
      return setHeld();
    } catch {
      return lose();
    }
  }

  function refresh() {
    if (!held) return acquire();
    try {
      const current = JSON.parse(retryBusy(() => fs.readFileSync(file, 'utf8')));
      if (current.owner !== owner) return lose();
      retryBusy(() => fs.writeFileSync(file, JSON.stringify({ owner, pid: process.pid, ts: now() })));
      return true;
    } catch {
      return lose();
    }
  }

  function verify() {
    if (!held) return false;
    try {
      const current = JSON.parse(retryBusy(() => fs.readFileSync(file, 'utf8')));
      if (current.owner === owner) return true;
    } catch {}
    return lose();
  }

  function release() {
    try {
      const current = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (current.owner === owner) fs.unlinkSync(file);
    } catch {}
    return lose();
  }

  return { acquire, refresh, verify, release, isHeld: () => held };
}

module.exports = { createCloudLock };
