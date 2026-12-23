// Parses an untrusted spreadsheet in an isolated worker thread.
//
// xlsx@0.18.5 is the last npm release and carries known issues (prototype pollution during
// parse, and ReDoS on crafted input). The patched build only ships from SheetJS's own CDN,
// which this environment cannot reach, so instead we contain the blast radius:
//   * a worker has its OWN JS realm, so any Object.prototype pollution dies with it and
//     never touches the Electron main process
//   * the parent kills the worker on a timeout, so a ReDoS payload cannot hang the app
//   * only extracted phone-number text (or, in table mode, plain cell strings) is returned,
//     never live objects
const { parentPort, workerData } = require('node:worker_threads');

function extractNumbers(text) {
  const out = [];
  const seen = new Set();
  for (const m of String(text).matchAll(/\d[\d\s\-()]{5,}\d/g)) {
    const d = m[0].replace(/\D/g, '');
    if (d.length >= 7 && d.length <= 15 && !seen.has(d)) { seen.add(d); out.push(d); }
  }
  return out;
}

// Table mode keeps rows and columns so the user can pick which column is the number and
// which is the name. Only plain strings cross back to the parent, capped in size.
const MAX_ROWS = 20000, MAX_COLS = 50;
const cellText = (v) => {
  if (v == null) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? v.toFixed(0) : String(v);
  return String(v).slice(0, 200);
};

try {
  const XLSX = require('xlsx');
  const wb = XLSX.readFile(workerData.filePath, { cellFormula: false, cellHTML: false });
  if (workerData.mode === 'table') {
    let rows = [];
    for (const sheet of wb.SheetNames) {
      const raw = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, raw: true, defval: '', blankrows: false });
      rows = raw.slice(0, MAX_ROWS).map((r) => (Array.isArray(r) ? r : []).slice(0, MAX_COLS).map(cellText))
        .filter((r) => r.some((c) => c.trim()));
      if (rows.length) break; // first sheet that has data
    }
    parentPort.postMessage({ ok: true, rows });
  } else {
    let text = '';
    for (const sheet of wb.SheetNames) {
      text += XLSX.utils.sheet_to_csv(wb.Sheets[sheet]) + '\n';
      if (text.length > 20 * 1024 * 1024) break; // don't build an unbounded string
    }
    parentPort.postMessage({ ok: true, numbers: extractNumbers(text) });
  }
} catch (e) {
  parentPort.postMessage({ ok: false, err: String((e && e.message) || e) });
}
