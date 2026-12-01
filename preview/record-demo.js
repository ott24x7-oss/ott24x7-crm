// Records short, real renderer demos for the marketing site.
// Run from the APP root while preview/server.js is listening:
//   npx electron preview/record-demo.js
const { app, BrowserWindow, desktopCapturer, session } = require('electron');
const fs = require('fs');
const path = require('path');

const BASE = 'http://localhost:5178/renderer/index.html';
const DEMO_DIR = path.resolve(__dirname, '..', '..', 'ott24x7-license-server-1', 'public', 'brand', 'demo');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const pagePrelude = `
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const byText = (text, root = document) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
  const clickText = (text, root = document) => { const b = byText(text, root); if (!b) throw new Error('Missing button: ' + text); b.click(); return b; };
  const setValue = (node, value) => { node.focus(); node.value = value; node.dispatchEvent(new Event('input', { bubbles: true })); node.dispatchEvent(new Event('change', { bubbles: true })); };
  const typeInto = async (selector, value, ms = 40) => {
    const node = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (!node) throw new Error('Missing field: ' + selector);
    node.focus(); node.value = '';
    for (const ch of value) { node.value += ch; node.dispatchEvent(new Event('input', { bubbles: true })); await sleep(ms); }
    node.dispatchEvent(new Event('change', { bubbles: true }));
    return node;
  };
  const open = async (id) => { closeFeature(); openFeature(FEATURES.find((f) => f.id === id)); await sleep(450); };
  const markPoster = (id) => { document.body.dataset.demoPoster = id; };
`;

const FLOWS = [
  {
    id: 'inbox',
    script: `
      (async () => { ${pagePrelude}
        const tabs = [...document.querySelectorAll('#tabs .tab')];
        if (tabs[1]) { tabs[1].click(); await sleep(650); }
        if (tabs[0]) { tabs[0].click(); await sleep(650); }
        const filters = document.querySelector('#rail button[data-fid="chatfilters"]');
        if (!filters) throw new Error('Missing Chat Filters rail button');
        filters.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
        filters.click();
        await sleep(900);
        const unread = document.querySelector('#rail-sub-chatfilters button');
        if (unread) unread.click();
        await sleep(700);
        await open('chatfilters');
        markPoster('inbox');
        await sleep(1500);
        closeFeature();
        if (tabs[0]) tabs[0].click();
        await sleep(500);
      })()
    `,
  },
  {
    id: 'broadcast',
    script: `
      (async () => { ${pagePrelude}
        await open('broadcast');
        const numbers = document.querySelector('#fpBody textarea[placeholder^="919876"]');
        const message = document.querySelector('#fpBody textarea[placeholder^="Type your message"]');
        await typeInto(numbers, '919876543210\\n919812345678\\n919900112233');
        await sleep(500);
        await typeInto(message, "Hi [NAME], today's new collection is live. Reply PRICE for details.");
        const fields = [...document.querySelectorAll('#fpBody input[type="number"]')];
        if (fields[0]) setValue(fields[0], '4');
        if (fields[1]) setValue(fields[1], '8');
        const when = document.querySelector('#fpBody input[type="datetime-local"]');
        if (when) { const d = new Date(Date.now() + 60 * 60 * 1000); setValue(when, new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)); }
        await sleep(1300);
        markPoster('broadcast');
        await sleep(1300);
        clickText('Schedule');
        await sleep(800);
        closeFeature();
      })()
    `,
  },
  {
    id: 'autoreply',
    script: `
      (async () => { ${pagePrelude}
        await open('autoreply');
        const toggle = document.querySelector('#fpBody input[type="checkbox"]');
        if (toggle && !toggle.checked) toggle.click();
        await sleep(350);
        await typeInto('#fpBody input[placeholder^="User sends"]', 'price');
        await typeInto('#fpBody textarea[placeholder^="Then reply"]', 'Our latest collection starts at ₹499. I can share the catalog.');
        await sleep(450);
        clickText('＋ Add rule');
        await sleep(700);
        markPoster('autoreply');
        await sleep(1500);
        clickText('Save & apply');
        await sleep(750);
        closeFeature();
      })()
    `,
  },
  {
    id: 'invoice',
    script: `
      (async () => { ${pagePrelude}
        localStorage.setItem('ott_invoice_cfg', JSON.stringify({ name: 'Aarav Textiles', address: '12 Market Road, Surat', gstin: '24AABCA1234F1Z5', state: '24', gstEnabled: true, logo: '', phone: '+91 98765 43210', email: 'hello@aaravtextiles.in', bank: '', prefix: 'INV-', counter: 42, template: 'classic' }));
        await open('invoice');
        const mode = document.querySelector('#fpBody select');
        if (mode && mode.value !== 'create') { setValue(mode, 'create'); }
        await sleep(450);
        await typeInto('#fpBody input[placeholder="Customer name"]', 'Meera Boutique');
        await typeInto('#fpBody input[placeholder^="Customer phone"]', '919876500123');
        await typeInto('#fpBody input[placeholder="Item"]', 'Cotton kurti');
        const lineNums = [...document.querySelectorAll('#fpBody input[type="number"]')];
        if (lineNums[0]) setValue(lineNums[0], '2');
        if (lineNums[1]) setValue(lineNums[1], '899');
        await sleep(900);
        clickText('Preview');
        await sleep(1200);
        markPoster('invoice');
        await sleep(1500);
        const close = byText('Close');
        if (close) close.click();
        await sleep(500);
        closeFeature();
      })()
    `,
  },
];

function writePoster(win, id) {
  const image = win.webContents.capturePage();
  return image.then((nativeImage) => {
    const jpeg = nativeImage.toJPEG(82);
    fs.writeFileSync(path.join(DEMO_DIR, id + '.jpg'), jpeg);
    return jpeg.length;
  });
}

async function captureFrame(win, file) {
  const image = await win.webContents.capturePage();
  const size = image.getSize();
  const frame = size.width > 1280 ? image.resize({ width: 1280 }) : image;
  fs.writeFileSync(file, frame.toJPEG(80));
}

async function captureSequence(win, flow, flowTask) {
  const dir = path.join(DEMO_DIR, flow.id);
  fs.mkdirSync(dir, { recursive: true });
  const frames = 10;
  const started = Date.now();
  for (let i = 0; i < frames; i += 1) {
    await captureFrame(win, path.join(dir, String(i + 1).padStart(2, '0') + '.jpg'));
    const target = started + ((i + 1) * 840);
    await wait(Math.max(0, target - Date.now()));
  }
  await flowTask.catch(() => {});
  return dir;
}

async function findReady(win) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const ready = await win.webContents.executeJavaScript("Boolean(document.querySelector('#app:not(.hidden)') && document.querySelectorAll('#tabs .tab').length >= 2)").catch(() => false);
    if (ready) return;
    await wait(150);
  }
  throw new Error('Renderer did not enter the demo state');
}

async function seedDemoAccounts(win) {
  await win.webContents.executeJavaScript(`
    localStorage.setItem('ott_accounts', JSON.stringify([
      { id: 'apreview-sales', name: 'Sales · +91 98765' },
      { id: 'apreview-support', name: 'Support · +91 91234' }
    ]));
    location.reload();
  `);
  await findReady(win);
}

async function startDisplayRecording(win, duration) {
  const script = `
    window.__demoRecordState = 'starting';
    window.__demoRecordPromise = (async () => {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false });
        const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
        const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 1500000 });
        const chunks = [];
        const result = new Promise((resolve, reject) => {
          recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
          recorder.onerror = (e) => reject(e.error || new Error('MediaRecorder error'));
          recorder.onstop = () => {
            const blob = new Blob(chunks, { type: mime });
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
            reader.onerror = () => reject(reader.error || new Error('Blob read failed'));
            reader.readAsDataURL(blob);
          };
        });
        recorder.start(1000);
        window.__demoRecordState = 'recording';
        await new Promise((r) => setTimeout(r, ${duration}));
        if (recorder.state !== 'inactive') recorder.stop();
        const data = await result;
        stream.getTracks().forEach((track) => track.stop());
        window.__demoRecordState = 'done';
        return data;
      } catch (error) {
        window.__demoRecordState = 'error:' + (error && error.message || error);
        return '';
      }
    })();
    true;
  `;
  await win.webContents.executeJavaScript(script);
  let state = '';
  for (let i = 0; i < 20; i += 1) {
    state = await win.webContents.executeJavaScript('window.__demoRecordState').catch(() => 'error:renderer');
    if (state === 'recording' || String(state).startsWith('error:')) return state;
    await wait(150);
  }
  return 'error:display capture timed out';
}

async function recordFlow(win, flow) {
  await win.webContents.executeJavaScript(`document.body.dataset.demoPoster = ''; closeFeature();`);
  const state = await startDisplayRecording(win, 8600);
  const fallback = String(state || '').startsWith('error:'); console.log('record state', flow.id, state);
  const flowTask = win.webContents.executeJavaScript(flow.script);
  let finished = false;
  flowTask.then(() => { finished = true; }).catch(() => { finished = true; });

  if (fallback) {
    await captureSequence(win, flow, flowTask);
    await writePoster(win, flow.id);
    return { mode: 'frames', size: 0 };
  }

  let posterSaved = false;
  const deadline = Date.now() + 14000;
  while ((!finished || !posterSaved) && Date.now() < deadline) {
    if (!posterSaved) {
      const ready = await win.webContents.executeJavaScript(`document.body.dataset.demoPoster === ${JSON.stringify(flow.id)}`).catch(() => false);
      if (ready) {
        await writePoster(win, flow.id);
        posterSaved = true;
      }
    }
    await wait(100);
  }
  await flowTask.catch((error) => console.warn(flow.id + ' flow:', error.message));
  if (!posterSaved) await writePoster(win, flow.id);
  const base64 = await win.webContents.executeJavaScript('window.__demoRecordPromise').catch(() => '');
  if (!base64) throw new Error(flow.id + ' produced no video data');
  const video = Buffer.from(base64, 'base64');
  const file = path.join(DEMO_DIR, flow.id + '.webm');
  fs.writeFileSync(file, video);
  return { mode: 'video', size: video.length };
}

async function main() {
  fs.mkdirSync(DEMO_DIR, { recursive: true });
  let win;
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    if (win && win.webContents.mainFrame) return callback({ video: win.webContents.mainFrame });
    try {
      const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1280, height: 800 }, fetchWindowIcons: false });
      const wanted = win && win.webContents.getMediaSourceId ? win.webContents.getMediaSourceId() : '';
      const source = sources.find((item) => item.id === wanted)
        || sources.find((item) => /WA-CRM|Loading/.test(item.name))
        || sources[0];
      if (!source) return callback({});
      callback({ video: source });
    } catch (error) {
      console.warn('display source:', error.message);
      callback({});
    }
  }, { useSystemPicker: false });

  win = new BrowserWindow({
    width: 1280,
    height: 800,
    x: 0,
    y: 0,
    show: true,
    title: 'WA-CRM demo',
    backgroundColor: '#101614',
    webPreferences: { contextIsolation: true, sandbox: false },
  });
  win.webContents.on('console-message', (_event, _level, message) => console.log('[renderer]', message));
  await win.webContents.session.clearStorageData();
  await win.loadURL(BASE);
  await wait(1400);
  await seedDemoAccounts(win);

  const results = [];
  for (const flow of FLOWS) {
    console.log('recording', flow.id);
    const result = await recordFlow(win, flow);
    results.push({ id: flow.id, ...result });
    console.log('saved', flow.id, result.mode, result.size ? `${result.size} bytes` : '');
    await wait(300);
  }
  console.log(JSON.stringify({ output: DEMO_DIR, results }, null, 2));
  if (win && !win.isDestroyed()) win.close();
  app.quit();
}

app.whenReady().then(main).catch((error) => {
  console.error(error.stack || error);
  app.exit(1);
});
