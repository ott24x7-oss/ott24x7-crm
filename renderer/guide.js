// ================= voice guide =================
// A short spoken guide (EN / हिन्दी) for the licence screen, the first WhatsApp link and every
// feature panel. Each clip plays by itself once, the first time that screen opens; the chip
// replays it, switches language or turns the guide off for good (the chip goes away too; the
// headset button in the top bar and Ctrl+K bring it back). UI only: it watches the screens the
// app already shows and never touches feature data. Clips live in renderer/voice/<key>-<lang>.mp3.

(function () {
  const KEYS = new Set(['gate', 'welcome', 'home', 'chatfilters', 'leads', 'invoice', 'broadcast', 'gbroadcast',
    'autoreply', 'guard', 'schedule', 'reminder', 'quick', 'extractor', 'filter', 'grouputils', 'memberadd',
    'groupextract', 'status', 'autopost', 'blur', 'link', 'direct', 'translate', 'signature', 'deals', 'books',
    'notes', 'backup']);
  const TITLES = { gate: 'Getting started', welcome: 'Link your WhatsApp' };
  const S_ON = 'ott_voice_on', S_LANG = 'ott_voice_lang', S_HEARD = 'ott_voice_heard';

  const ls = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
    // store.set also writes the durable file, so the choice survives app updates.
    set(k, v) { try { store.set(k, v); } catch (_) {} },
  };
  let enabled = ls.get(S_ON, true) !== false;
  let lang = ls.get(S_LANG, null);
  if (lang !== 'en' && lang !== 'hi') lang = /^en/i.test(navigator.language || '') && !/IN$/i.test(navigator.language || '') ? 'en' : 'hi';

  let key = null, audio = null, playing = false, timer = 0, unlock = null;

  const $ = (s) => document.querySelector(s);
  const visible = (n) => n && !n.classList.contains('hidden');
  const titleFor = (k) => TITLES[k] || ((typeof FEATURES !== 'undefined' && (FEATURES.find((f) => f.id === k) || {}).name) || 'Guide');

  // ----- chip -----
  const svg = (d) => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC_PLAY = svg('<path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="M16 9a5 5 0 0 1 0 6"/>');
  const IC_STOP = svg('<rect x="7" y="7" width="10" height="10" rx="2"/>');
  const IC_OFF = svg('<path d="M11 5 6 9H3v6h3l5 4V5z"/><path d="m22 9-6 6M16 9l6 6"/>');

  const chip = document.createElement('div');
  chip.className = 'vg hidden';
  chip.setAttribute('role', 'group');
  chip.setAttribute('aria-label', 'Voice guide');
  chip.innerHTML = `
    <button type="button" class="vg-main">
      <span class="vg-bars" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <span class="vg-ico"></span>
      <span class="vg-copy"><small></small><b></b></span>
    </button>
    <button type="button" class="vg-lang" title="Switch guide language" aria-label="Switch guide language"></button>
    <button type="button" class="vg-mute" title="Turn the voice guide off permanently" aria-label="Turn the voice guide off permanently">${IC_OFF}<span>Turn off</span></button>`;
  const mainBtn = chip.querySelector('.vg-main'), langBtn = chip.querySelector('.vg-lang'), muteBtn = chip.querySelector('.vg-mute');

  // Sit just right of the feature sidebar so no menu item is covered (the sidebar can collapse).
  function place() {
    const rail = $('#rail');
    const r = key !== 'gate' && rail && rail.getBoundingClientRect();
    chip.style.left = r && r.width ? Math.round(r.right + 14) + 'px' : '';
  }
  function draw() {
    place();
    chip.classList.toggle('hidden', !key || !enabled);
    chip.classList.toggle('is-playing', playing);
    chip.classList.toggle('on-gate', key === 'gate');
    chip.querySelector('.vg-ico').innerHTML = playing ? IC_STOP : IC_PLAY;
    chip.querySelector('.vg-copy small').textContent = playing ? (lang === 'hi' ? 'Guide बोल रही है' : 'Guide speaking') : 'Voice guide';
    chip.querySelector('.vg-copy b').textContent = key ? titleFor(key) : '';
    mainBtn.setAttribute('aria-label', playing ? 'Stop the voice guide' : 'Play the voice guide for this screen');
    langBtn.textContent = lang === 'hi' ? 'हि' : 'EN';
    const top = $('#guideBtn');
    if (top) {
      top.classList.toggle('off', !enabled);
      top.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      top.title = enabled ? 'Voice guide on. Click to turn it off permanently' : 'Voice guide off. Click to turn it on';
    }
  }
  function setEnabled(on) {
    enabled = on;
    ls.set(S_ON, on);
    clearTimeout(timer);
    stop();
    if (typeof toast === 'function') toast(on ? 'Voice guide on' : 'Voice guide off. Turn it back on from the headset button in the top bar.');
  }
  window.voiceGuide = { isOn: () => enabled, toggle: () => setEnabled(!enabled) };

  // ----- playback -----
  function clearUnlock() { if (unlock) { unlock(); unlock = null; } }
  function stop() {
    clearUnlock();
    if (audio) { audio.pause(); audio = null; }
    playing = false;
    draw();
  }
  function play(k) {
    stop();
    if (!k) return;
    const a = new Audio(`voice/${k}-${lang}.mp3`);
    a.volume = 0.9; // the clips already carry their soft background music
    audio = a;
    const done = () => { if (audio !== a) return; audio = null; playing = false; draw(); };
    a.addEventListener('ended', done);
    a.addEventListener('error', done);
    const begin = () => a.play().then(() => {
      if (audio !== a) return a.pause();
      playing = true; draw();
      const heard = ls.get(S_HEARD, []);
      if (!heard.includes(k)) ls.set(S_HEARD, heard.concat(k));
    }).catch(() => {
      // Autoplay refused: start on the first click or key press instead.
      const go = () => { clearUnlock(); if (audio === a) begin(); };
      window.addEventListener('pointerdown', go, { once: true });
      window.addEventListener('keydown', go, { once: true });
      unlock = () => { window.removeEventListener('pointerdown', go); window.removeEventListener('keydown', go); };
    });
    begin();
  }

  mainBtn.addEventListener('click', () => {
    if (playing) return stop();
    play(key);
  });
  langBtn.addEventListener('click', () => {
    lang = lang === 'hi' ? 'en' : 'hi';
    ls.set(S_LANG, lang);
    if (playing) play(key); else draw();
  });
  muteBtn.addEventListener('click', () => setEnabled(false));

  // ----- which screen is showing -----
  function currentKey() {
    if (visible($('#gate'))) return 'gate';
    if (!visible($('#app'))) return null;
    const panel = $('#featurePanel');
    if (visible(panel)) return KEYS.has(panel.dataset.fid) ? panel.dataset.fid : null;
    const empty = $('#waEmpty');
    if (empty && getComputedStyle(empty).display !== 'none') return 'welcome';
    return null;
  }
  function sync() {
    const k = currentKey();
    if (k === key) return;
    key = k;
    enabled = ls.get(S_ON, true) !== false; // the durable copy is restored after this script loads
    stop();
    clearTimeout(timer);
    if (k && enabled && !ls.get(S_HEARD, []).includes(k)) timer = setTimeout(() => { if (key === k && enabled && ls.get(S_ON, true) !== false) play(k); }, 700);
  }
  let pending = 0;
  const schedule = () => { if (!pending) pending = setTimeout(() => { pending = 0; sync(); }, 30); };

  function start() {
    document.body.append(chip);
    const top = $('#guideBtn');
    if (top) top.addEventListener('click', () => setEnabled(!enabled));
    draw();
    const mo = new MutationObserver(schedule);
    ['#gate', '#app', '#featurePanel', '#waEmpty'].forEach((s) => {
      const n = $(s); if (n) mo.observe(n, { attributes: true, attributeFilter: ['class', 'style', 'data-fid'] });
    });
    const rail = $('#rail');
    if (rail && window.ResizeObserver) new ResizeObserver(place).observe(rail);
    window.addEventListener('resize', place);
    schedule();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
