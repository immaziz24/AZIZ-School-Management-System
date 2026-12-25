// AZIZ Account Centre: applies the person's saved preferences on every signed-in page (ACC013-ACC032).
// It runs first, from the copy kept in this browser (so there is no flash), then checks the server copy once signed in and again
// when the window comes back into focus (another browser may have changed it). Display only: nothing here changes a school's,
// a centre's or a recorded value - times and dates stay stored as they are and are only shown the way the person chose.
const KEY = 'aziz.prefs';
export const DEFAULTS = { lang: 'en', timeZone: 'Asia/Kolkata', dateFormat: 'DD-MM-YYYY', clock: '12', landing: '', defaultWorkspace: '', region: 'en-IN',
  theme: 'royal-dark', fontScale: 100, density: 'comfortable', motion: 'system', favourites: {}, rev: 0 };
const read = () => { try { return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) || '{}') || {}) }; } catch { return { ...DEFAULTS }; } };
const write = (p) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage may be off */ } };

// Themes as colour sets for the three page families (school app; tuition, coaching and teacher; Super Admin). Brand gold stays gold.
export const THEME_VARS = {
  'royal-dark': null,
  'midnight-blue': { bg: '#07122b', bg2: '#0b1d42', card: 'rgba(14,32,72,.88)', ink: '#eef3ff', mut: '#a9b6d6', line: 'rgba(120,160,255,.28)', gold: '#c9a24a', gold2: '#ecd592', page: '#07122b' },
  'pure-black': { bg: '#000000', bg2: '#050505', card: 'rgba(10,10,10,.96)', ink: '#f6f1e4', mut: '#b3b3b3', line: 'rgba(215,182,108,.38)', gold: '#d7b66c', gold2: '#f0d896', page: '#000000' },
  'royal-light': { bg: '#f7f3ea', bg2: '#efe8d8', card: '#ffffff', ink: '#1b2233', mut: '#4f586b', line: 'rgba(140,105,40,.35)', gold: '#8a6a22', gold2: '#6f5419', page: '#f7f3ea' },
};
export function themeCss(name) {
  const t = THEME_VARS[name]; if (!t) return '';
  const vars = '--bg:' + t.bg + ';--bg2:' + t.bg2 + ';--card:' + t.card + ';--ink:' + t.ink + ';--mut:' + t.mut + ';--muted:' + t.mut + ';--line:' + t.line + ';--line2:' + t.line + ';--gold:' + t.gold + ';--gold2:' + t.gold2
    + ';--navy:' + t.bg + ';--navy2:' + t.bg2 + ';--ivory:' + t.ink + ';';
  let css = ':root,html[data-theme]{' + vars + '}html[data-theme] body{background:' + t.page + '!important;color:' + t.ink + '}html[data-theme] body::before,html[data-theme] body::after{opacity:.35}';
  if (name === 'royal-light') {
    // Royal Light: cards, panels, fields, tables and buttons drawn with the light set even where a page wrote a dark colour.
    css += 'html[data-theme=royal-light] :is(.card,.panel,section.mod,.launcher,.launcher-bar,.tile,.cat-tab,header.bar,.side,aside,nav.side,.pop,#acct-btn,dialog,.ph-card,.ph-head,main>h1)'
      + '{background:#ffffff!important;color:#1b2233!important;border-color:rgba(140,105,40,.35)!important}'
      + 'html[data-theme=royal-light] :is(input,select,textarea){background:#ffffff!important;color:#1b2233!important;border-color:rgba(140,105,40,.45)!important}'
      + 'html[data-theme=royal-light] :is(th,td){color:#1b2233!important;border-color:rgba(140,105,40,.25)!important}'
      + 'html[data-theme=royal-light] :is(h1,h2,h3,h4,b,strong,label,p,li,span){color:inherit}'
      + 'html[data-theme=royal-light] :is(.muted,.hint,small){color:#4f586b!important}'
      // ACC138: on ivory, gold buttons keep the light gold behind dark text, and green and red text are dark enough to read (4.5:1 or better).
      + 'html[data-theme=royal-light] :is(.checks li.done,.msg.ok,.chip.ok,.lc-ok){color:#1d6b42!important;border-color:#1d6b42!important}'
      + 'html[data-theme=royal-light] :is(.msg.err,.chip.off,button.ruby){color:#a3261d!important;border-color:#a3261d!important}'
      + 'html[data-theme=royal-light] button:not(.gold):not(.on):not([aria-current]){background:#fbf8f1!important;color:#3a2f12!important;border-color:rgba(140,105,40,.5)!important}'
      + 'html[data-theme=royal-light] :is(button.gold,.cat-tab.on,.ph-tabs button.on){background:#d7b66c!important;color:#120d02!important}'
      + 'html[data-theme=royal-light] :is([aria-checked=true],[aria-current=page],[aria-current=true],[aria-pressed=true],[aria-selected=true]){background:#f1e6cb!important;border-color:#b48a38!important;color:#3a2f12!important}'
      + 'html[data-theme=royal-light] :is([style*="9ca7c0"],[style*="9fa8bd"],[style*="a7aebd"],.s,.ph-count,.acct-rl,.acct-mail,.acct-sub){color:#4f586b!important}'
      + 'html[data-theme=royal-light] :is(.ok,.chip.ok,.ph-chip.ok,[style*="7ee0ad"],[style*="3ecf8e"]){color:#1d7a4c!important;border-color:#1d7a4c!important}html[data-theme=royal-light] :is(.warn,.chip.warn,.ph-chip.warn){color:#8a5a00!important;border-color:#8a5a00!important}html[data-theme=royal-light] :is(.err,.bad,.chip.off,.ph-chip.off){color:#a12b2b!important;border-color:#a12b2b!important}'
      + 'html[data-theme=royal-light] #acct-menu{background:#ffffff!important;color:#1b2233!important}html[data-theme=royal-light] #acct-menu .acct-item:hover{background:#f3ecdc!important}';
  }
  return css;
}
const systemDark = () => { try { return !matchMedia('(prefers-color-scheme: light)').matches; } catch { return true; } };
const systemReduce = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
// ACC027: 'system' follows the device: light device = Royal Light, dark device = Royal Dark.
export const effectiveTheme = (theme, dark = systemDark()) => (theme === 'system' ? (dark ? 'royal-dark' : 'royal-light') : THEME_VARS[theme] !== undefined ? theme : 'royal-dark');
export const effectiveMotion = (motion, reduce = systemReduce()) => (motion === 'reduce' || (motion === 'system' && reduce) ? 'reduce' : 'full');

export function apply(p0) {
  const p = { ...DEFAULTS, ...(p0 || {}) }; const html = document.documentElement;
  const theme = effectiveTheme(p.theme);
  if (theme === 'royal-dark') html.removeAttribute('data-theme'); else html.setAttribute('data-theme', theme);
  let style = document.getElementById('aziz-theme'); if (!style) { style = document.createElement('style'); style.id = 'aziz-theme'; document.head.append(style); }
  const motion = effectiveMotion(p.motion);
  // ACC028 text size (zoom keeps the layout in proportion), ACC029/030 density (touch targets stay at least 44 px), ACC032 motion.
  const zoom = [90, 100, 112, 125].includes(Number(p.fontScale)) ? Number(p.fontScale) : 100;
  style.textContent = themeCss(theme)
    + (zoom !== 100 ? 'html{zoom:' + zoom / 100 + '}' : '')
    + (p.density === 'compact' ? 'html[data-density=compact] :is(.card,.panel,section.mod,.tile,.ph-card){padding-top:.55rem!important;padding-bottom:.55rem!important}html[data-density=compact] :is(.tiles,.ph-grid){gap:.5rem!important}html[data-density=compact] :is(p,li){margin-top:.3em;margin-bottom:.3em}html[data-density=compact] :is(button,input,select,.tile){min-height:44px}' : '')
    + (motion === 'reduce' ? '*,*::before,*::after{animation-duration:.001ms!important;animation-iteration-count:1!important;transition-duration:.001ms!important;scroll-behavior:auto!important}' : '');
  html.setAttribute('data-density', p.density === 'compact' ? 'compact' : 'comfortable');
  html.setAttribute('data-motion', motion);
  window.__azizPrefs = p;
  return p;
}

// ACC016-ACC018, ACC021: show a time or date the person's way. The stored value is not changed.
export function formatDate(value, p0) {
  const p = { ...DEFAULTS, ...(p0 || (typeof window !== 'undefined' && window.__azizPrefs) || {}) }; const d = value instanceof Date ? value : new Date(value); if (Number.isNaN(d.getTime())) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: p.timeZone, day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(d).map((x) => [x.type, x.value]));
  if (p.dateFormat === 'DD/MM/YYYY') return parts.day + '/' + parts.month + '/' + parts.year;
  if (p.dateFormat === 'YYYY-MM-DD') return parts.year + '-' + parts.month + '-' + parts.day;
  if (p.dateFormat === 'D MMM YYYY') return new Intl.DateTimeFormat(p.region || 'en-IN', { timeZone: p.timeZone, day: 'numeric', month: 'short', year: 'numeric' }).format(d);
  return parts.day + '-' + parts.month + '-' + parts.year;
}
export function formatTime(value, p0, seconds) {
  const p = { ...DEFAULTS, ...(p0 || (typeof window !== 'undefined' && window.__azizPrefs) || {}) }; const d = value instanceof Date ? value : new Date(value); if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', { timeZone: p.timeZone, hour: '2-digit', minute: '2-digit', ...(seconds ? { second: '2-digit' } : {}), hour12: p.clock !== '24' }).format(d).toUpperCase();
}
export function formatNumber(n, p0) { const p = { ...DEFAULTS, ...(p0 || (typeof window !== 'undefined' && window.__azizPrefs) || {}) }; return new Intl.NumberFormat(p.region || 'en-IN').format(Number(n) || 0); }

// The browser copy wins at first paint; the language choice is shared with the existing translation switch (aziz-lang).
if (typeof document !== 'undefined') {
  const first = apply(read());
  try { if (first.lang && localStorage.getItem('aziz-lang') !== first.lang && first.rev > 0) localStorage.setItem('aziz-lang', first.lang); } catch { /* ignore */ }
  try { matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if ((window.__azizPrefs || {}).theme === 'system') apply(window.__azizPrefs); }); } catch { /* old browser */ }
  try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { if ((window.__azizPrefs || {}).motion === 'system') apply(window.__azizPrefs); }); } catch { /* old browser */ }
}

let callFn = null;
async function call(app, data) {
  if (!callFn) { const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js'); callFn = httpsCallable(getFunctions(app, 'asia-south1'), 'accountCentre'); }
  return (await callFn(data)).data;
}
// ACC022: take the server copy when it is newer. A new language needs one reload so every label is translated.
export function adopt(server) {
  const cur = read(); if (!server || (server.rev || 0) < (cur.rev || 0)) return cur;
  const langChanged = server.lang && server.lang !== cur.lang;
  write(server); apply(server);
  if (langChanged) { try { if (localStorage.getItem('aziz-lang') !== server.lang) { localStorage.setItem('aziz-lang', server.lang); if (!sessionStorage.getItem('aziz.langReload')) { sessionStorage.setItem('aziz.langReload', '1'); location.reload(); } } } catch { /* ignore */ } }
  document.dispatchEvent(new CustomEvent('aziz-prefs', { detail: server }));
  return server;
}
// Called by each shell once the person is signed in.
export function startPrefs(app) {
  if (window.__azizPrefsStarted) return; window.__azizPrefsStarted = true;
  const pull = async () => { try { const r = await call(app, { action: 'prefs' }); adopt(r.prefs); } catch { /* the browser copy stays */ } };
  pull();
  addEventListener('focus', () => { if (Date.now() - (window.__azizPrefsPulled || 0) > 15000) { window.__azizPrefsPulled = Date.now(); pull(); } });
  // A screen asks to change a preference (for example a favourite module): saved with the rev it started from.
  document.addEventListener('aziz-prefs-save', async (e) => {
    const patch = (e && e.detail) || {}; const cur = read(); const next = { ...cur, ...patch }; write(next); apply(next);
    try { const r = await call(app, { action: 'savePrefs', prefs: patch, baseRev: cur.rev || 0 });
      if (r.ok) adopt(r.prefs); else if (r.conflict) { const again = await call(app, { action: 'savePrefs', prefs: patch, baseRev: r.prefs.rev }); if (again.ok) adopt(again.prefs); }
    } catch { /* kept in this browser; the next save tries again */ }
  });
}
export { read as readPrefs, write as writePrefs };
