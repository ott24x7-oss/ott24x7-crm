// ================= colour themes =================
// Every theme is generated from two hues (ground + accent) so all 12 stay visually
// consistent and each token keeps its contrast relationship. Token NAMES never change
// (--green* are simply the accent slots), so no other CSS needs to know about theming.
// Light-first, after the owner's verdict on the old set: "too dark in all palettes."
// Every palette is now a softly hue-tinted light ground built for the neumorphic layer in
// styles.css; the accent hue is what tells them apart. Ids never change, so a remembered
// choice keeps working. Graphite remains the one deliberate dark theme, renamed Midnight.
// 0.45: curated to four. Old ids still resolve (THEME_ALIAS) so a remembered choice
// lands on the nearest new theme instead of silently resetting.
const THEMES = [
  { id: 'midnight', name: 'Midnight Teal', g: 200, a: 152, gc: 0.022, dark: true },
  { id: 'graphite', name: 'Graphite', g: 250, a: 152, gc: 0.006, ac: 0.17, dark: true },
  { id: 'daylight', name: 'Porcelain', g: 220, a: 152, gc: 0.012 },
  { id: 'emerald', name: 'Emerald', g: 165, a: 152 },
];
const THEME_DEFAULT = 'midnight';
const THEME_ALIAS = {
  ocean: 'daylight', violet: 'daylight', indigo: 'daylight', magenta: 'daylight', rose: 'daylight', crimson: 'daylight', amber: 'daylight',
  cyan: 'emerald', lime: 'emerald',
};
function resolveTheme(id) {
  if (THEMES.some(function (x) { return x.id === id; })) return id;
  return THEME_ALIAS[id] || THEME_DEFAULT;
}

function themeTokens(t) {
  const g = t.g, a = t.a;
  // Ground chroma has to be high enough to actually SEE the hue at low lightness —
  // 0.016 rendered every dark theme as the same near-black.
  const gc = t.gc != null ? t.gc : (t.mono ? 0.006 : 0.038);
  const ac = t.ac != null ? t.ac : (t.mono ? 0.03 : 0.18);
  const r3 = function (n) { return Math.round(n * 1000) / 1000; };

  if (!t.dark) {
    return {
      '--bg': 'oklch(94.5% ' + r3(gc * 0.55) + ' ' + g + ')',
      '--stage': 'oklch(91% ' + r3(gc * 0.5) + ' ' + g + ')',
      '--sunken': 'oklch(92.5% ' + r3(gc * 0.5) + ' ' + g + ')',
      '--panel': 'oklch(97.5% ' + r3(gc * 0.3) + ' ' + g + ')',
      '--panel-2': 'oklch(95.5% ' + r3(gc * 0.42) + ' ' + g + ')',
      '--rail': 'oklch(96% ' + r3(gc * 0.4) + ' ' + g + ')',
      '--elev': 'oklch(100% 0 0)',
      '--text': 'oklch(22% .03 ' + g + ')',
      '--muted': 'oklch(46% .03 ' + g + ')',
      '--muted-2': 'oklch(60% .02 ' + g + ')',
      '--line': 'oklch(0% 0 0/.10)', '--line-2': 'oklch(0% 0 0/.16)',
      '--green': 'oklch(58% ' + ac + ' ' + a + ')',
      '--green-2': 'oklch(48% ' + ac + ' ' + (a + 3) + ')',
      '--green-soft': 'oklch(40% ' + ac + ' ' + a + ')',
      '--wa': 'oklch(58% ' + ac + ' ' + a + ')',
      // neumorphism: light source top-left
      '--neu-hi': 'rgba(255,255,255,.95)',
      '--neu-lo': 'rgba(0,0,0,.13)',
      // glassmorphism
      '--glass': 'oklch(100% 0 0/.62)',
      '--glass-brd': 'oklch(0% 0 0/.09)',
      '--btn-top': 'oklch(100% 0 0)',
      '--btn-bot': 'oklch(93.5% ' + r3(gc * 0.45) + ' ' + g + ')',
      '--on-accent': '#ffffff',
      '--scroll': 'oklch(0% 0 0/.20)',
      '--shadow': '0 1px 2px rgba(0,0,0,.10)',
      '--shadow-lg': '0 24px 60px rgba(0,0,0,.18), 0 2px 8px rgba(0,0,0,.10)',
    };
  }
  return {
    '--bg': 'oklch(16% ' + gc + ' ' + g + ')',
    '--stage': 'oklch(12.5% ' + r3(gc * 0.9) + ' ' + g + ')',
    '--sunken': 'oklch(13% ' + r3(gc * 0.95) + ' ' + g + ')',
    '--panel': 'oklch(21% ' + r3(gc * 1.05) + ' ' + g + ')',
    '--panel-2': 'oklch(25% ' + r3(gc * 1.1) + ' ' + g + ')',
    '--rail': 'oklch(18.5% ' + gc + ' ' + g + ')',
    '--elev': 'oklch(24% ' + r3(gc * 1.08) + ' ' + g + ')',
    '--text': 'oklch(96% .02 ' + a + ')',
    '--muted': 'oklch(74% .035 ' + g + ')',
    '--muted-2': 'oklch(58% .03 ' + g + ')',
    '--line': 'oklch(100% 0 0/.09)', '--line-2': 'oklch(100% 0 0/.16)',
    '--green': 'oklch(72% ' + ac + ' ' + a + ')',
    '--green-2': 'oklch(58% ' + r3(ac * 0.83) + ' ' + (a + 3) + ')',
    '--green-soft': 'oklch(86% ' + r3(ac * 0.72) + ' ' + a + ')',
    '--wa': 'oklch(82% ' + r3(ac * 1.2) + ' ' + a + ')',
    '--neu-hi': 'oklch(100% 0 0/.055)',
    '--neu-lo': 'oklch(0% 0 0/.55)',
    '--glass': 'oklch(22% ' + r3(gc * 1.05) + ' ' + g + '/.62)',
    '--glass-brd': 'oklch(100% 0 0/.10)',
    '--btn-top': 'oklch(28% ' + r3(gc * 1.15) + ' ' + g + ')',
    '--btn-bot': 'oklch(21% ' + r3(gc * 1.05) + ' ' + g + ')',
    '--on-accent': '#04140b',
    '--scroll': 'oklch(100% 0 0/.16)',
    '--shadow': '0 1px 2px rgba(0,0,0,.4)',
    '--shadow-lg': '0 24px 60px rgba(0,0,0,.6), 0 2px 8px rgba(0,0,0,.45)',
  };
}

function applyTheme(id, save) {
  const rid = resolveTheme(id);
  const t = THEMES.find(function (x) { return x.id === rid; }) || THEMES[0];
  const tok = themeTokens(t);
  const r = document.documentElement;
  Object.keys(tok).forEach(function (k) { r.style.setProperty(k, tok[k]); });
  r.setAttribute('data-theme', t.id);
  r.style.colorScheme = t.dark ? 'dark' : 'light';
  // An old id that was mapped is re-saved under its new id, so the mapping happens once.
  if (save !== false || (id && id !== t.id)) { try { store.set('ott_theme', t.id); } catch (e) {} }
  // The chips / widget / lead button injected into WhatsApp carry their own colours —
  // refresh them so they pick up the new accent too.
  try {
    accounts.forEach(function (acc) {
      applyQuickReplies(acc.id);
      applyLeadButton(acc.id);
      applyChatWidget(acc.id);
    });
  } catch (e) {}
}

function themeSwatch(t) {
  const k = themeTokens(t);
  return el('div', { className: 'th-sw', style: { background: k['--bg'] } },
    el('div', { className: 'th-sw-rail', style: { background: k['--rail'] } }),
    el('div', { className: 'th-sw-main' },
      el('div', { className: 'th-sw-card', style: { background: k['--panel'] } }),
      el('div', { className: 'th-sw-btn', style: { background: k['--green'] } })));
}

// A small popover under the palette button — not a modal; click away or Esc closes it.
function openThemePicker() {
  const old = document.getElementById('themePop'); if (old) { old.remove(); return; }
  const btn = document.getElementById('themeBtn');
  const pop = el('div', { id: 'themePop', className: 'theme-pop', role: 'dialog', 'aria-label': 'Colour theme' },
    el('div', { className: 'theme-pop-h' }, el('b', {}, 'Colour theme'), el('span', {}, 'Saved on this device')));
  const grid = el('div', { className: 'theme-grid', role: 'radiogroup', 'aria-label': 'Themes' });
  pop.append(grid);
  const close = function () { pop.remove(); document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc, true); try { btn && btn.focus(); } catch (e) {} };
  const away = function (e) { if (!pop.contains(e.target) && e.target !== btn && !(btn && btn.contains(e.target))) close(); };
  const esc = function (e) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
  function draw() {
    grid.innerHTML = '';
    let active = THEME_DEFAULT;
    try { active = resolveTheme(store.get('ott_theme', THEME_DEFAULT)); } catch (e) {}
    THEMES.forEach(function (t) {
      const on = t.id === active;
      grid.append(el('button', {
        type: 'button', className: 'theme-opt' + (on ? ' on' : ''), role: 'radio', 'aria-checked': on ? 'true' : 'false',
        onclick: function () { applyTheme(t.id, true); draw(); toast(t.name + ' theme applied'); },
      }, themeSwatch(t), el('span', {}, t.name, el('small', {}, t.dark ? 'Dark' : 'Light'))));
    });
  }
  draw();
  document.body.append(pop);
  if (btn) { const r = btn.getBoundingClientRect(); pop.style.top = (r.bottom + 8) + 'px'; pop.style.right = Math.max(8, window.innerWidth - r.right) + 'px'; }
  setTimeout(function () { document.addEventListener('pointerdown', away, true); document.addEventListener('keydown', esc, true); const f = pop.querySelector('.theme-opt.on') || pop.querySelector('.theme-opt'); if (f) f.focus(); }, 0);
}
