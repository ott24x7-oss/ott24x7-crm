const { app, BrowserWindow, ipcMain, session, shell, dialog, net, safeStorage, powerSaveBlocker } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { Readable } = require('node:stream');
const { Worker } = require('node:worker_threads');
const config = require('../config.js');
const brand = require('../brand.js');
const license = require('./license.js');
const { createCommentFlow } = require('./commentflow.js');
const { createCloudApi } = require('./cloudapi.js');
const mac = require('./mac.js');
// net.fetch follows the system proxy, like the licence calls.
const commentflow = createCommentFlow({ fetch: (u, o) => net.fetch(u, o), safeStorage, filePath: path.join(app.getPath('userData'), 'commentflow.bin'), isPackaged: app.isPackaged });
const cloudapi = createCloudApi({
  fetch: (u, o) => net.fetch(u, o), safeStorage, dir: path.join(app.getPath('userData'), 'cloudapi'),
  getLicence: () => ({ key: license.loadKey(app), deviceId: license.deviceId() }), server: config.LICENSE_SERVER,
  isPackaged: app.isPackaged, graphUrl: process.env.CLOUDAPI_GRAPH_URL, isOnline: () => net.isOnline(),
  emit: (e) => { if (win && !win.isDestroyed()) win.webContents.send('cloudapi:event', e); },
  pickFile: async ({ kind } = {}) => {
    const filters = kind === 'image' ? [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png'] }]
      : kind === 'video' ? [{ name: 'Videos', extensions: ['mp4', '3gp'] }]
        : [{ name: 'PDF', extensions: ['pdf'] }];
    const result = await dialog.showOpenDialog(win, { properties: ['openFile'], filters });
    return result.canceled || !result.filePaths[0] ? null : { path: result.filePaths[0] };
  },
});
cloudapi.setLocked(true);

let win;
let quitting = false;

// Extract phone-number-like tokens (7–15 digits) from arbitrary text.
function extractNumbers(text) {
  const out = [];
  const seen = new Set();
  for (const m of String(text).matchAll(/\d[\d\s\-()]{5,}\d/g)) {
    const d = m[0].replace(/\D/g, '');
    if (d.length >= 7 && d.length <= 15 && !seen.has(d)) { seen.add(d); out.push(d); }
  }
  return out;
}

// Remote content (WhatsApp Web) must not be able to silently take the camera, microphone
// or location. WhatsApp only needs notifications and clipboard to work normally; anything
// more sensitive is denied rather than auto-granted.
const ALLOWED_PERMISSIONS = new Set(['notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'background-sync']);
function hardenSession(sess) {
  try {
    sess.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(ALLOWED_PERMISSIONS.has(permission));
    });
    sess.setPermissionCheckHandler((_wc, permission) => ALLOWED_PERMISSIONS.has(permission));
  } catch (e) { /* older Electron */ }
}

// Every account gets its own partition, so harden each one as it appears, and stop any
// embedded page from opening arbitrary windows or navigating the app away from WhatsApp.
function guardWebContents() {
  app.on('web-contents-created', (_e, contents) => {
    if (contents.getType() === 'webview') {
      try { hardenSession(contents.session); } catch (_) {}
      // <webview> has allowpopups; without a handler any link could spawn an unrestricted
      // Electron window. Send external links to the real browser instead.
      contents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//i.test(url)) shell.openExternal(url);
        return { action: 'deny' };
      });
      contents.on('will-navigate', (ev, url) => {
        // Keep the guest on WhatsApp; anything else opens externally.
        if (!/^https:\/\/([a-z0-9-]+\.)*whatsapp\.(com|net)\//i.test(url)) {
          ev.preventDefault();
          if (/^https?:\/\//i.test(url)) shell.openExternal(url);
        }
      });
      contents.on('will-attach-webview', (ev) => ev.preventDefault()); // no nested webviews
    }
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 940,
    minHeight: 640,
    backgroundColor: '#0a0f14',
    icon: path.join(__dirname, '..', 'assets', brand.icon),
    title: brand.name,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: true, // we embed WhatsApp Web in a <webview>
      // Chromium throttles timers in a hidden window to roughly once a minute. The renderer
      // drives the poll that drains incoming messages and hands them to the AI, so a
      // minimised CRM answered customers a minute late at best. The webviews already opt
      // out of this; the window that reads them did not.
      backgroundThrottling: false,
    },
  });
  win.webContents.on('did-start-navigation', (event, _url, _inPlace, isMainFrame) => {
    const mainFrame = typeof event?.isMainFrame === 'boolean' ? event.isMainFrame : isMainFrame;
    const sameDocument = typeof event?.isSameDocument === 'boolean' ? event.isSameDocument : _inPlace;
    if (mainFrame !== false && !sameDocument) cloudapi.setLocked(true);
  });

  // A recent Chrome UA for the WhatsApp partition so WA Web loads normally.
  const waSession = session.fromPartition(config.WA_PARTITION);
  waSession.setUserAgent(config.USER_AGENT);
  hardenSession(waSession);

  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.removeMenu();
  if (process.platform === 'darwin') mac.hideOnClose(win, () => quitting);
  cloudapi.start();
}

// ---- IPC: license ----
ipcMain.handle('license:deviceId', () => license.deviceId());
ipcMain.handle('license:load', () => license.loadKey(app));
ipcMain.handle('license:save', (_e, key) => { license.saveKey(app, key); return true; });
ipcMain.handle('license:clear', () => { license.clearKey(app); return true; });
ipcMain.handle('license:activate', (_e, key) => license.activate(key));
ipcMain.handle('license:validate', (_e, key) => license.validate(key));
ipcMain.handle('license:trial', () => license.trial());
ipcMain.handle('license:lock', (e, locked) => {
  if (!win || e.sender !== win.webContents || e.senderFrame !== win.webContents.mainFrame) return false;
  return cloudapi.setLocked(!!locked);
});
ipcMain.handle('commentflow:status', () => commentflow.status());
ipcMain.handle('commentflow:connect', (_e, key) => commentflow.connect(key));
ipcMain.handle('commentflow:test', () => commentflow.test());
ipcMain.handle('commentflow:page', (_e, page) => commentflow.page(page || {}));
ipcMain.handle('commentflow:optouts', (_e, phones) => commentflow.sendOptouts(phones));
ipcMain.handle('commentflow:disconnect', () => commentflow.disconnect());
ipcMain.handle('cloudapi:call', (_e, method, args) => cloudapi.call(method, args));
const keepAwake = mac.createKeepAwake(powerSaveBlocker);
ipcMain.handle('app:keepAwake', (_e, on) => process.platform === 'darwin' && keepAwake(!!on));
ipcMain.handle('app:openExternal', (_e, url) => {
  if (/^https?:\/\//i.test(String(url))) shell.openExternal(url);
});

// ---- IPC: hand the wa-js bundle source to the renderer for injection ----
ipcMain.handle('wa:getEngine', () => {
  return fs.readFileSync(path.join(__dirname, '..', 'assets', 'wa-js.js'), 'utf8');
});

ipcMain.handle('app:config', () => ({
  server: config.LICENSE_SERVER,
  product: config.PRODUCT_SLUG,
  version: app.getVersion(),
  // Branding travels to the renderer rather than being hardcoded there, so a
  // white-label build needs no renderer edits.
  brand: {
    name: brand.name, company: brand.company, slug: brand.slug,
    site: brand.site, buyUrl: brand.buyUrl, logoMark: brand.logoMark,
    hasUpdates: !!brand.updateRepo,
  },
}));

// Import numbers from a .csv / .txt / .xlsx / .xls file.
ipcMain.handle('app:importNumbers', async (_e, filePath) => {
  try {
    const ext = path.extname(filePath || '').toLowerCase();

    // Plain text formats are safe to read directly.
    if (ext !== '.xlsx' && ext !== '.xls') {
      const text = fs.readFileSync(filePath, 'utf8');
      return { ok: true, numbers: extractNumbers(text) };
    }

    // Spreadsheets are untrusted input handed to a parser with known issues. Refuse
    // absurd files outright, then parse in a worker with a hard timeout so neither
    // prototype pollution nor a ReDoS payload can reach or stall the main process.
    const MAX = 25 * 1024 * 1024;
    const size = fs.statSync(filePath).size;
    if (size > MAX) return { ok: false, err: 'File is too large (max 25 MB).' };

    return await runXlsxWorker(filePath, 'numbers');
  } catch (e) {
    return { ok: false, err: String((e && e.message) || e) };
  }
});

// Parse a spreadsheet in a sandboxed worker with a hard timeout (see xlsx-worker.js).
function runXlsxWorker(filePath, mode) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v) => { if (!settled) { settled = true; resolve(v); } };
    let worker;
    try {
      worker = new Worker(path.join(__dirname, 'xlsx-worker.js'), {
        workerData: { filePath, mode },
        resourceLimits: { maxOldGenerationSizeMb: 512 },
      });
    } catch (e) {
      return finish({ ok: false, err: String((e && e.message) || e) });
    }
    const timer = setTimeout(() => {
      try { worker.terminate(); } catch (_) {}
      finish({ ok: false, err: 'That file took too long to read and was stopped.' });
    }, 20000);
    worker.on('message', (msg) => { clearTimeout(timer); try { worker.terminate(); } catch (_) {} finish(msg); });
    worker.on('error', (err) => { clearTimeout(timer); finish({ ok: false, err: String((err && err.message) || err) }); });
    worker.on('exit', () => { clearTimeout(timer); finish({ ok: false, err: 'Could not read that file.' }); });
  });
}

// Split CSV / TSV text into rows. Handles quoted cells; the delimiter is whichever of
// , ; tab | appears most in the first lines.
function parseDelimited(text, maxRows = 20000, maxCols = 50) {
  const head = text.slice(0, 4000);
  const delim = [',', ';', '\t', '|'].map((d) => [d, head.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length && rows.length < maxRows; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c;
    } else if (c === '"' && !cell) q = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim())) rows.push(row.slice(0, maxCols).map((x) => x.trim().slice(0, 200)));
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (rows.length < maxRows && row.some((x) => x.trim())) rows.push(row.slice(0, maxCols).map((x) => x.trim().slice(0, 200)));
  return rows;
}

// Import a .csv / .txt / .xlsx / .xls file as rows of cells, for the column picker.
ipcMain.handle('app:importTable', async (_e, filePath) => {
  try {
    const ext = path.extname(filePath || '').toLowerCase();
    const MAX = 25 * 1024 * 1024;
    if (fs.statSync(filePath).size > MAX) return { ok: false, err: 'File is too large (max 25 MB).' };
    if (ext !== '.xlsx' && ext !== '.xls') {
      return { ok: true, rows: parseDelimited(fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '')) };
    }
    return await runXlsxWorker(filePath, 'table');
  } catch (e) {
    return { ok: false, err: String((e && e.message) || e) };
  }
});

// Fetch a page (or product image) for the catalogue importer. The renderer is a file://
// document, so every cross-origin request has to come from here — and doing it in the main
// process also keeps a hostile page's markup away from the WhatsApp session: we return raw
// bytes, never anything that executes.
const FETCH_TIMEOUT = 20000;
const MAX_PAGE = 8 * 1024 * 1024;
const MAX_IMAGE = 2 * 1024 * 1024;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

async function grab(url, { asDataUri = false } = {}) {
  let u;
  try { u = new URL(String(url)); } catch { return { ok: false, err: 'That does not look like a web address.' }; }
  // http/https only — file:, data: and app-internal schemes must never be reachable from
  // a URL the page under import supplied.
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, err: 'Only http and https addresses can be opened.' };

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT);
  try {
    const res = await fetch(u.href, {
      redirect: 'follow',
      signal: ctl.signal,
      headers: { 'User-Agent': UA, Accept: asDataUri ? 'image/*' : 'text/html,application/xhtml+xml' },
    });
    if (!res.ok) return { ok: false, err: `The site answered ${res.status}.` };

    const cap = asDataUri ? MAX_IMAGE : MAX_PAGE;
    const buf = Buffer.from(await res.arrayBuffer());
    // Length is checked after the read rather than from content-length, which is absent on
    // chunked responses and trivially wrong on a hostile one.
    if (buf.length > cap) return { ok: false, err: 'That file is too large to import.' };

    if (!asDataUri) return { ok: true, url: res.url, html: buf.toString('utf8') };
    const type = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
    if (!/^image\//.test(type)) return { ok: false, err: 'That address is not an image.' };
    // SVG is refused on purpose. WhatsApp cannot send one as a photo, so it would arrive as
    // an odd document — and an SVG can carry script, which is not something to hand on to
    // the WhatsApp session. Shops that emit generated SVG tiles instead of photographs
    // (ott24x7.com does) simply import without an image.
    if (/svg/i.test(type)) return { ok: false, err: 'That image is a vector placeholder, not a photo.' };
    return { ok: true, url: res.url, dataUri: `data:${type};base64,${buf.toString('base64')}` };
  } catch (e) {
    return { ok: false, err: e.name === 'AbortError' ? 'The site took too long to respond.' : String((e && e.message) || e) };
  } finally { clearTimeout(timer); }
}

ipcMain.handle('catalog:fetch', (_e, url) => grab(url));
ipcMain.handle('catalog:image', (_e, url) => grab(url, { asDataUri: true }));

// Backup to a real file the user chooses. A CRM's whole value is its history, and until
// now that history only existed in this machine's localStorage.
ipcMain.handle('backup:save', async (_e, json) => {
  const stamp = new Date().toISOString().slice(0, 10);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: `Save ${brand.name} backup`,
    defaultPath: `${brand.slug}-backup-${stamp}.json`,
    filters: [{ name: `${brand.name} backup`, extensions: ['json'] }],
  });
  if (canceled || !filePath) return { ok: false, canceled: true };
  try {
    fs.writeFileSync(filePath, json, 'utf8');
    return { ok: true, path: filePath, bytes: Buffer.byteLength(json) };
  } catch (e) { return { ok: false, err: String(e.message || e) }; }
});

ipcMain.handle('backup:open', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: `Open ${brand.name} backup`,
    properties: ['openFile'],
    filters: [{ name: `${brand.name} backup`, extensions: ['json'] }],
  });
  if (canceled || !filePaths || !filePaths[0]) return { ok: false, canceled: true };
  try {
    const raw = fs.readFileSync(filePaths[0], 'utf8');
    if (raw.length > 80 * 1024 * 1024) return { ok: false, err: 'That file is too large to be a backup.' };
    return { ok: true, json: raw, path: filePaths[0] };
  } catch (e) { return { ok: false, err: String(e.message || e) }; }
});

function dataDir() {
  const dir = path.join(app.getPath('userData'), 'data');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

ipcMain.handle('persist:load', (_e, key) => {
  try { const p = path.join(dataDir(), key.replace(/[^\w-]/g, '') + '.json'); if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) {}
  return null;
});
ipcMain.handle('persist:save', (_e, key, value) => {
  try { fs.writeFileSync(path.join(dataDir(), key.replace(/[^\w-]/g, '') + '.json'), JSON.stringify(value)); return true; } catch (e) { return false; }
});

// Render invoice HTML → PDF (base64 data URL) using Electron's built-in Chromium.
ipcMain.handle('invoice:pdf', async (_e, html) => {
  let win2, tmp;
  try {
    tmp = path.join(app.getPath('temp'), 'ott-invoice-' + Date.now() + '.html');
    fs.writeFileSync(tmp, String(html), 'utf8');
    win2 = new BrowserWindow({ show: false, width: 800, height: 1120, webPreferences: { offscreen: true, javascript: false } });
    await win2.loadFile(tmp);
    await new Promise((r) => setTimeout(r, 350));
    const buf = await win2.webContents.printToPDF({ printBackground: true, pageSize: 'A4', margins: { marginType: 'none' } });
    return { ok: true, data: 'data:application/pdf;base64,' + buf.toString('base64') };
  } catch (e) {
    return { ok: false, err: String(e && e.message || e) };
  } finally {
    try { if (win2) win2.destroy(); } catch (_) {}
    try { if (tmp) fs.unlinkSync(tmp); } catch (_) {}
  }
});

// Translate via Google's public endpoint from the main process (no CORS).
ipcMain.handle('app:translate', async (_e, { text, tl }) => {
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;
    const r = await net.fetch(url); // Node's fetch gets Google's bot page; Chromium's stack does not
    const j = await r.json();
    return { ok: true, text: (j[0] || []).map((x) => x[0]).join('') };
  } catch (e) {
    return { ok: false, err: String(e) };
  }
});

// macOS refuses to auto-update an app that is not code-signed, so on darwin we check the
// releases feed ourselves and send the user to the download page instead of failing.
// Derived from the brand. A white-label build left without an updateRepo gets no feed
// at all, which is deliberate: pointing a reseller's users at our releases would offer
// them WA-CRM-branded installers.
const RELEASES_API = brand.updateRepo ? `https://api.github.com/repos/${brand.updateRepo}/releases/latest` : '';
const RELEASES_PAGE = brand.updateRepo ? `https://github.com/${brand.updateRepo}/releases/latest` : '';

function newer(a, b) {
  const pa = String(a).replace(/^v/, '').split('.').map(Number);
  const pb = String(b).replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0); }
  return false;
}

async function checkManualUpdate() {
  const r = await fetch(RELEASES_API, { headers: { Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error('releases feed ' + r.status);
  const release = await r.json();
  const latest = String(release.tag_name || '').replace(/^v/, '');
  manualUpdateVersion = latest;
  if (latest && newer(latest, app.getVersion()) && mac.hasAsset(release, manualAssetName(latest))) {
    win?.webContents.send('update:available', { version: latest, manual: true, url: RELEASES_PAGE });
  } else {
    win?.webContents.send('update:none');
  }
}

let manualUpdateVersion = '';
let manualUpdatePath = '';

function manualAssetName(version) {
  if (process.platform === 'win32') return `WA-CRM-Setup-${version}.exe`;
  if (process.platform === 'darwin') {
    const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
    return `WA-CRM-${version}-mac-${arch}.dmg`;
  }
  throw new Error('Built-in updates are currently supported on Windows and macOS.');
}

async function downloadManualUpdate() {
  if (!manualUpdateVersion) throw new Error('Check for updates before downloading.');
  const name = manualAssetName(manualUpdateVersion);
  const url = `https://github.com/${brand.updateRepo}/releases/download/v${manualUpdateVersion}/${encodeURIComponent(name)}`;
  const response = await net.fetch(url);
  if (!response.ok) throw new Error(`update download ${response.status}`);

  const downloadDir = app.getPath('downloads');
  await fs.promises.mkdir(downloadDir, { recursive: true });
  const ext = path.extname(name);
  let destination = path.join(downloadDir, name);
  if (fs.existsSync(destination)) {
    destination = path.join(downloadDir, `${path.basename(name, ext)}-${Date.now()}${ext}`);
  }
  const partial = destination + '.part';
  const total = Number(response.headers.get('content-length')) || 0;
  let received = 0;
  win?.webContents.send('update:progress', { percent: 0 });

  try {
    if (response.body && typeof Readable.fromWeb === 'function') {
      const input = Readable.fromWeb(response.body);
      const output = fs.createWriteStream(partial);
      await new Promise((resolve, reject) => {
        let settled = false;
        const fail = (err) => { if (!settled) { settled = true; reject(err); } };
        const done = () => { if (!settled) { settled = true; resolve(); } };
        input.on('data', (chunk) => {
          received += chunk.length;
          if (total) win?.webContents.send('update:progress', { percent: Math.min(99, Math.floor(received * 100 / total)) });
        });
        input.once('error', fail);
        output.once('error', fail);
        output.once('close', done);
        input.pipe(output);
      });
    } else {
      const data = Buffer.from(await response.arrayBuffer());
      received = data.length;
      await fs.promises.writeFile(partial, data);
    }
    await fs.promises.rename(partial, destination);
    manualUpdatePath = destination;
    win?.webContents.send('update:progress', { percent: 100 });
    win?.webContents.send('update:downloaded', { path: destination, manual: true });
    return { ok: true, path: destination };
  } catch (e) {
    try { await fs.promises.rm(partial, { force: true }); } catch (_) {}
    throw e;
  }
}

function initManualUpdate() {
  ipcMain.handle('update:check', () => checkManualUpdate().catch((e) => {
    win?.webContents.send('update:error', { message: String((e && e.message) || e) });
  }));
  ipcMain.handle('update:download', () => downloadManualUpdate().catch((e) => {
    win?.webContents.send('update:error', { message: String((e && e.message) || e) });
    return { ok: false };
  }));
  ipcMain.handle('update:install', () => manualUpdatePath ? shell.openPath(manualUpdatePath) : shell.openExternal(RELEASES_PAGE));
  setTimeout(() => checkManualUpdate().catch(() => {}), 6000);
  setInterval(() => checkManualUpdate().catch(() => {}), 6 * 3600 * 1000);
}

// Registers the update IPC as no-ops. The preload bridge always exposes these, so the
// handlers must exist even when a build has no feed, or every renderer call rejects.
function initNoUpdate() {
  ipcMain.handle('update:check', () => { win?.webContents.send('update:none'); });
  ipcMain.handle('update:download', () => {});
  ipcMain.handle('update:install', () => {});
}

function initAutoUpdate() {
  // A brand with no updateRepo gets no updater at all. Without this the packaged
  // app-update.yml — written from the publish config at build time — would still point
  // at our repo, and a reseller's customers would be auto-updated into WA-CRM-branded
  // installers. Silently shipping someone else's brand to their users is the one
  // failure mode a white-label build cannot have.
  if (!brand.updateRepo) return initNoUpdate();
  // Unpackaged `npm start` has no app-update.yml, so electron-updater cannot answer the
  // version popup. The public releases tag can. macOS stays on that path too: an
  // unsigned build is not allowed to replace itself.
  if (!app.isPackaged || process.platform === 'darwin') return initManualUpdate();
  try {
    const { autoUpdater } = require('electron-updater');
    autoUpdater.autoDownload = false;              // ask the user first (popup)
    autoUpdater.autoInstallOnAppQuit = true;
    // The blockmap is produced before the installer is signed, so a differential
    // update builds a file that can never pass the checksum. Always take the full installer.
    autoUpdater.disableDifferentialDownload = true;
    autoUpdater.on('update-available', (info) => win?.webContents.send('update:available', { version: info.version }));
    autoUpdater.on('update-not-available', () => win?.webContents.send('update:none'));
    autoUpdater.on('download-progress', (p) => win?.webContents.send('update:progress', { percent: Math.round(p.percent || 0) }));
    autoUpdater.on('update-downloaded', () => win?.webContents.send('update:downloaded'));
    autoUpdater.on('error', (err) => {
      const message = String(err && err.message || err);
      win?.webContents.send('update:error', { message });
      // A failed check should still announce a newer release. A failed download must not
      // start a second check — the popup is already open and is waiting on this error.
      if (!/sha512|checksum|download|differential|cannot find/i.test(message)) {
        checkManualUpdate().catch(() => {});
      }
    });
    ipcMain.handle('update:download', () => { try { autoUpdater.downloadUpdate(); } catch (e) {} });
    ipcMain.handle('update:install', () => { try { autoUpdater.quitAndInstall(); } catch (e) {} });
    ipcMain.handle('update:check', () => { try { return autoUpdater.checkForUpdates().catch(() => {}); } catch (e) {} });
    // Delay the first check so the renderer has attached its update listeners.
    setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 6000);
    setInterval(() => autoUpdater.checkForUpdates().catch(() => {}), 30 * 60000);
  } catch (e) { /* updater unavailable — ignore */ }
}

app.whenReady().then(() => {
  try { app.setAppUserModelId(brand.appId); } catch (_) {}
  // Smoke mode: boot the main process and quit (CI/verification, no GUI needed).
  if (process.env.OTT_SMOKE) {
    console.log('OTT_SMOKE ok: main process booted, IPC handlers registered');
    setTimeout(() => app.quit(), 300);
    return;
  }
  guardWebContents();
  createWindow();
  initAutoUpdate();
  app.on('activate', () => { if (!win || win.isDestroyed()) createWindow(); else win.show(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { quitting = true; cloudapi.stop(); });
