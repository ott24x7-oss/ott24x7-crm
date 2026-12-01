// Records the REAL WA-CRM window to webm. Run: npx electron preview/record-real.js <outDir>
// Control: GET http://127.0.0.1:5199/start?name=inbox  ->  GET /stop  (writes <outDir>/<name>.webm)
//          GET /status
const { app, BrowserWindow, desktopCapturer, ipcMain } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const outDir = path.resolve(process.argv.find((a, i) => i > 1 && !a.startsWith('-') && !a.endsWith('.js')) || '.');
let rec, current = null, pendingStop = null;

const html = `<!doctype html><title>rec</title><script>
const { ipcRenderer } = require('electron');
let mr, chunks = [], stream;
ipcRenderer.on('start', async (_e, id) => {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: {
      chromeMediaSource: 'desktop', chromeMediaSourceId: id, maxWidth: 1920, maxHeight: 1200, maxFrameRate: 30 } } });
    chunks = [];
    mr = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp9', videoBitsPerSecond: 3000000 });
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = async () => {
      const buf = Buffer.from(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer());
      stream.getTracks().forEach((t) => t.stop());
      ipcRenderer.send('done', buf);
    };
    mr.start(1000);
    ipcRenderer.send('started', { w: stream.getVideoTracks()[0].getSettings().width, h: stream.getVideoTracks()[0].getSettings().height });
  } catch (err) { ipcRenderer.send('started', { error: String(err) }); }
});
ipcRenderer.on('stop', () => mr && mr.state !== 'inactive' && mr.stop());
</script>`;

app.whenReady().then(() => {
  rec = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false } });
  const page = path.join(app.getPath('temp'), 'wacrm-rec.html');
  fs.writeFileSync(page, html);
  rec.loadFile(page);

  http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (u.pathname === '/status') return send(200, { recording: current });
    if (u.pathname === '/sources') {
      const s = await desktopCapturer.getSources({ types: ['window'] });
      return send(200, s.map((x) => x.name));
    }
    if (u.pathname === '/start') {
      if (current) return send(409, { error: 'already recording ' + current });
      const want = u.searchParams.get('title') || 'WA-CRM';
      const srcs = await desktopCapturer.getSources({ types: ['window'] });
      const src = srcs.find((s) => s.name === want) || srcs.find((s) => s.name.includes(want) && s.name !== 'rec');
      if (!src) return send(404, { error: 'window not found', windows: srcs.map((s) => s.name) });
      current = u.searchParams.get('name') || 'clip';
      ipcMain.once('started', (_e, info) => { if (info.error) current = null; send(info.error ? 500 : 200, { name: current, window: src.name, ...info }); });
      rec.webContents.send('start', src.id);
      return;
    }
    if (u.pathname === '/stop') {
      if (!current) return send(409, { error: 'not recording' });
      const name = current;
      ipcMain.once('done', (_e, buf) => {
        fs.mkdirSync(outDir, { recursive: true });
        const file = path.join(outDir, name + '.webm');
        fs.writeFileSync(file, buf);
        current = null;
        send(200, { file, bytes: buf.length });
      });
      rec.webContents.send('stop');
      return;
    }
    send(404, { error: 'unknown' });
  }).listen(5199, '127.0.0.1', () => console.log('recorder ready on :5199 ->', outDir));
});
app.on('window-all-closed', (e) => e.preventDefault());
