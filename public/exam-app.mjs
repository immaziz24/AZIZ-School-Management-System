// AZIZ Exam Hub student dashboard (/exam-hub). Dashboard Guide v1.0, Marks 02-04.
// Every number comes from the server (examHub "dashboard") for the signed-in UID only. With no data the screen shows a dash or an
// empty message, never a sample score. There are no answer keys or scoring here: tests and solutions stay on the server.
import { app } from './firebase-client.mjs';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut }
  from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { confirmWorkspace, forgetWorkspace } from './session-core.mjs?v=ws4';

const auth = getAuth(app);
const hubFn = httpsCallable(getFunctions(app, 'asia-south1'), 'examHub');
const hub = async (action, args) => (await hubFn({ action, args: args || {} })).data;
const placesFn = httpsCallable(getFunctions(app, 'asia-south1'), 'accountHome'); // this login's own places, for Switch workspace
const root = document.getElementById('root');

// ---- the 21 destinations (Guide Mark 03): sidebar item → tabs inside it ----
export const ROUTES = {
  dashboard: { title: 'Dashboard', group: 'Overview', icon: 'home' },
  exams: { title: 'My Examinations', group: 'Overview', icon: 'cal', tabs: [['overview', 'Exam and pattern'], ['materials', 'Study Materials'], ['syllabus', 'Syllabus Tracker']] },
  mocks: { title: 'Mock Tests', group: 'Practice', icon: 'layers', tabs: [['full', 'Full Mock Tests'], ['previous', 'Previous Year Papers'], ['live', 'Live Examinations'], ['custom', 'Custom Test Builder']] },
  subjects: { title: 'Subject Practice', group: 'Practice', icon: 'book', tabs: [['subject', 'Subject-wise Tests'], ['chapter', 'Chapter-wise Tests']] },
  daily: { title: 'Daily Challenge', group: 'Practice', icon: 'target' },
  results: { title: 'My Results', group: 'Progress', icon: 'bars' },
  performance: { title: 'Performance', group: 'Progress', icon: 'trend' },
  leaderboard: { title: 'Leaderboard', group: 'Progress', icon: 'trophy' },
  bookmarks: { title: 'Bookmarks', group: 'Revision', icon: 'mark' },
  revision: { title: 'Revision Centre', group: 'Revision', icon: 'book', tabs: [['wrong', 'Wrong Answer Notebook'], ['centre', 'Revision Centre']] },
  profile: { title: 'My Profile', group: 'Account', icon: 'user', tabs: [['settings', 'Profile & Settings'], ['payments', 'Subscription & Payments'], ['notifications', 'Notifications']] },
  help: { title: 'Help & Support', group: 'Account', icon: 'help' },
  attempt: { title: 'Test', group: 'Practice', icon: 'layers' }, // Mark 07 question screen (not in the menu)
  pyqdl: { title: 'Download paper', group: 'Practice', icon: 'cal' }, // a previous year paper to save as PDF: questions, or the answer key with explanations (not in the menu)
  answers: { title: 'Answer sheet', group: 'Progress', icon: 'check' }, // the submitted answer sheet with keys and explanations (not in the menu)
};
// Volume 01 Mark 04 (W025-W029): the sidebar lists all 21 destinations by name, in this order, in five groups.
export const NAV = [
  ['Start', [['Dashboard', 'dashboard', '', 'home'], ['My Examinations', 'exams', 'overview', 'cal'], ['Full Mock Tests', 'mocks', 'full', 'layers'], ['Subject-wise Tests', 'subjects', 'subject', 'book'], ['Chapter-wise Tests', 'subjects', 'chapter', 'book']]],
  ['Practice', [['Previous Year Papers', 'mocks', 'previous', 'cal'], ['Daily Practice', 'daily', '', 'target'], ['Live Examinations', 'mocks', 'live', 'medal'], ['Custom Test Builder', 'mocks', 'custom', 'layers']]],
  ['Progress', [['My Results', 'results', '', 'bars'], ['Performance Analysis', 'performance', '', 'trend'], ['Rank & Leaderboard', 'leaderboard', '', 'trophy'], ['Wrong Answer Notebook', 'revision', 'wrong', 'check']]],
  ['Revision', [['Bookmarked Questions', 'bookmarks', '', 'mark'], ['Revision Centre', 'revision', 'centre', 'book'], ['Study Materials', 'exams', 'materials', 'book'], ['Syllabus Tracker', 'exams', 'syllabus', 'check']]],
  ['Account', [['Subscription & Payments', 'profile', 'payments', 'user'], ['Notifications', 'profile', 'notifications', 'bell'], ['Profile & Settings', 'profile', 'settings', 'user'], ['Help & Support', 'help', '', 'help']]],
];
const navHref = (v, t) => '#/' + v + (t ? '/' + t : '');
const navTitle = (r) => { for (const [, items] of NAV) for (const [n, v, t] of items) if (v === r.view && (t || '') === (r.tab || '')) return n; return ROUTES[r.view].title; };
// W030: the phone bottom bar. More opens the full menu (the 21 destinations above).
const BOTTOM = [['Home', '#/dashboard', 'home', ['dashboard']], ['Tests', '#/mocks/full', 'layers', ['mocks', 'subjects', 'daily']], ['Results', '#/results', 'bars', ['results', 'performance', 'leaderboard']], ['Revision', '#/revision/wrong', 'book', ['revision', 'bookmarks']]];
const MODE_OF = { 'mocks/full': 'fullMock', 'mocks/previous': 'previousYear', 'mocks/live': 'live', 'mocks/custom': 'custom', 'subjects/subject': 'subject', 'subjects/chapter': 'chapter', daily: 'daily' };
export function parseRoute(hash) {
  const [path, query = ''] = String(hash || '').replace(/^#\/?/, '').split('?');
  const [view, tab] = path.split('/');
  const r = ROUTES[view] ? view : 'dashboard';
  const tabs = ROUTES[r].tabs || [];
  return { view: r, tab: tabs.some(([k]) => k === tab) ? tab : (tabs[0] || [])[0] || '', q: new URLSearchParams(query) };
}

const ICON = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>', cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h4"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>', book: '<path d="M3 5a2 2 0 0 1 2-2h5v17H5a2 2 0 0 0-2 2zM21 5a2 2 0 0 0-2-2h-5v17h5a2 2 0 0 1 2 2z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>', bars: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>', trophy: '<path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
  mark: '<path d="M6 3h12v18l-6-4-6 4z"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>', help: '<path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="2" y="14" width="5" height="6" rx="2"/><rect x="17" y="14" width="5" height="6" rx="2"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 21a2 2 0 0 0 4 0"/>', check: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 12l3 3 5-6"/>', medal: '<circle cx="12" cy="14" r="6"/><path d="M8 3l4 5 4-5"/>',
};
const svgIcon = (k, extra = '') => '<svg viewBox="0 0 24 24" aria-hidden="true" ' + extra + '>' + (ICON[k] || '') + '</svg>';
// An original, decorative study illustration (no people, no logos): stacked books, a heartbeat line and plus signs.
const ART = '<svg class="art" viewBox="0 0 340 200" role="presentation" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round">'
  + '<ellipse cx="170" cy="184" rx="150" ry="12" fill="#CDEFE3"/><path d="M40 150c20-60 50-40 60-90M300 150c-18-55-46-38-58-84" stroke="#3FA46A" stroke-width="5"/>'
  + '<path d="M58 118c-14-4-20-14-18-24 12 2 20 10 18 24zM86 82c-14-2-22-12-21-22 13 1 22 9 21 22zM282 118c14-4 20-14 18-24-12 2-20 10-18 24zM256 84c13-3 20-13 18-23-12 2-20 10-18 23z" fill="#56B87B"/>'
  + '<rect x="96" y="136" width="170" height="38" rx="8" fill="#0E8A7B"/><rect x="104" y="100" width="160" height="38" rx="8" fill="#E6AA3B"/><rect x="92" y="64" width="166" height="38" rx="8" fill="#0E8A7B"/>'
  + '<path d="M250 64v38M256 100v38M258 136v38" stroke="#F4F7F6" stroke-width="6"/><path d="M120 83h70M124 119h60M122 155h80" stroke="#E4F8F1" stroke-width="5"/>'
  + '<path d="M196 40h24l8-16 10 32 8-16h22" stroke="#E0475B" stroke-width="5"/><path d="M70 30v20M60 40h20M290 46v16M282 54h16" stroke="#E6AA3B" stroke-width="5"/></g></svg>';

// ---- tiny DOM helper (no innerHTML for data) ----
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v === undefined || v === null || v === false) continue; if (k === 'class') el.className = v; else if (k === 'html') el.innerHTML = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
  for (const kid of kids.flat(Infinity)) if (kid !== undefined && kid !== null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};
const dash = '—';
const pct = (v) => (v === null || v === undefined ? dash : Math.round(v * 100) + '%');
const score = (v) => (v === null || v === undefined ? dash : (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, ''));
const when = (ms) => (ms ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(ms) : '');
const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || 'there';
const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((x) => x[0] || '').join('').toUpperCase() || '?';
const MODE_NAME = { fullMock: 'Full mock test', subject: 'Subject test', chapter: 'Chapter test', topic: 'Topic test', previousYear: 'Previous year paper', daily: 'Daily practice', live: 'Live examination', custom: 'Custom test' };

let S = fresh(); let ready = false; let checking = false; // checking: a sign-in on this page is being tested for an Exam Hub profile // nothing is drawn as signed out until Firebase has said who is signed in
function fresh() { return { places: null, wsOpen: false, user: null, d: null, loading: false, error: '', last: 8, menuOpen: false, drawer: false, notes: null, edit: null, saveErr: '', saving: false, wrongFilter: 'all' }; }

// The dashboard's "Recommended topic" changes the moment a syllabus tick is saved (owner, 31 Dec 2026), with the same rule as the
// server (functions/exam-stats.js nextTopic): a topic chosen from real accuracy stays; otherwise the first subject not yet ticked.
function refreshNextTopic() {
  const d = S.d; if (!d || (d.nextTopic && !/Syllabus Tracker/.test(d.nextTopic.why))) return;
  const open = (d.subjects || []).find((x) => !(d.profile.syllabus || {})[x.key]);
  d.nextTopic = open ? { key: open.key, name: open.name, why: 'Next subject not yet ticked in your Syllabus Tracker' } : null;
}

async function load() {
  S.loading = true; S.error = ''; draw();
  const uid = S.user && S.user.uid;
  try { const d = await hub('dashboard', { examId: S.d && S.d.examId, last: S.last }); if (!S.user || S.user.uid !== uid) return; S.d = d; S.clock = { serverNowMs: d.serverNowMs || Date.now(), at: performance.now() }; if (!d.closed) confirmWorkspace(uid, '/exam-hub');
    // Switch workspace (tuition-first logins only; an exam-first login has one place and gets no switch, W015)
    if (d.profile && d.profile.origin === 'tuition' && !S.places) placesFn({}).then((r) => { if (S.user && S.user.uid === uid) { S.places = (r.data.items || []).filter((w) => w.url); draw(); } }).catch(() => {}); } // a reply for an older login is dropped
  catch (e) { if (!S.user || S.user.uid !== uid) return; S.error = /No Exam Hub profile/.test(e.message) ? 'noprofile' : (e.message || 'Could not reach the server.'); }
  S.loading = false; draw();
}

// ---- rendering ----
function draw() {
  const focusId = document.activeElement && document.activeElement.id;
  root.replaceChildren();
  if (!ready) return root.append(h('div', { class: 'center' }, h('div', { class: 'skel', role: 'status', 'aria-label': 'Loading' })));
  if (!S.user) return drawSignIn();
  if (S.error === 'noprofile') return drawNoProfile();
  if (S.d && S.d.closed) return root.append(h('div', { class: 'center card' }, h('h1', {}, 'Exam Hub is paused'), h('p', {}, 'The dashboard is closed for a short while. Please try again later.')));
  const r = parseRoute(location.hash);
  if (r.view === 'answers') { root.append(answerScreen(r)); return; }
  if (r.view === 'pyqdl') { root.append(pyqDownloadScreen(r)); return; }
  if (r.view === 'attempt') { root.append(examScreen(r)); if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true }); return; }
  root.append(h('div', { class: 'shell' }, rail(r), h('div', { class: 'backdrop' + (S.drawer ? ' open' : ''), onclick: () => setDrawer(false) }),
    h('div', { class: 'main' }, topbar(r), h('main', { class: 'page', id: 'page', tabindex: '-1' }, body(r))), bottomBar(r)));
  if (focusId) document.getElementById(focusId)?.focus({ preventScroll: true });
}

function examSelect(id) {
  const d = S.d; const exams = (d && d.exams) || [{ id: 'wb-anm-gnm', name: 'WB ANM & GNM' }];
  return h('select', { class: 'exam', id, 'aria-label': 'Selected exam', onchange: async (e) => { try { await hub('setExam', { examId: e.target.value }); S.d.examId = e.target.value; } catch { /* keep */ } load(); } },
    exams.map((x) => h('option', { value: x.id, selected: d && d.examId === x.id }, x.name)));
}

function rail(r) {
  return h('nav', { class: 'rail' + (S.drawer ? ' open' : ''), id: 'rail', 'aria-label': 'Exam Hub', ...(S.drawer ? { role: 'dialog', 'aria-modal': 'true' } : {}), onkeydown: (e) => { if (!S.drawer) return; if (e.key === 'Escape') { setDrawer(false); return; }
      if (e.key === 'Tab') { const f = [...document.querySelectorAll('#rail a, #rail select')].filter((x) => x.getClientRects().length); if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } } } },
    h('a', { class: 'brand', href: '#/dashboard' }, h('span', { html: '<svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><path d="M4 15l16-8 16 8-16 8z" fill="none" stroke="#087E71" stroke-width="3" stroke-linejoin="round"/><path d="M11 19v8c5 4 13 4 18 0v-8" fill="none" stroke="#087E71" stroke-width="3"/></svg>' }), h('span', {}, h('b', {}, 'AZIZ'), h('small', {}, 'Exam Hub'))),
    h('div', { class: 'drawer-exam' }, examSelect('exam-drawer')),
    h('div', { class: 'nav' }, NAV.map(([g, items]) => [h('h2', {}, g),
      items.map(([n, v, t, icon]) => h('a', { href: navHref(v, t), id: 'nav-' + v + (t ? '-' + t : ''), ...(r.view === v && (r.tab || '') === (t || '') ? { 'aria-current': 'page' } : {}), onclick: () => setDrawer(false, false) }, h('span', { html: svgIcon(icon) }), n))])));
}

function bottomBar(r) {
  return h('nav', { class: 'bottombar', 'aria-label': 'Quick menu' }, BOTTOM.map(([n, href, icon, views]) => h('a', { href, ...(views.includes(r.view) && !S.drawer ? { 'aria-current': 'page' } : {}) }, h('span', { html: svgIcon(icon) }), h('small', {}, n))),
    h('button', { type: 'button', id: 'more', 'aria-expanded': String(S.drawer), 'aria-controls': 'rail', ...(S.drawer || !BOTTOM.some(([, , , v]) => v.includes(r.view)) ? { 'aria-current': 'page' } : {}), onclick: () => setDrawer(!S.drawer) },
      h('span', { html: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>' }), h('small', {}, 'More')));
}

function setDrawer(open, restore = true) {
  S.drawer = open; draw();
  if (open) document.querySelector('#rail a[aria-current=page]')?.focus(); else if (restore) { const b = document.getElementById('burger'); (b && b.getClientRects().length ? b : document.getElementById('more'))?.focus(); }
}

function topbar(r) {
  const d = S.d || {}; const p = d.profile || {};
  const streak = d.streakDays ? h('span', { class: 'chip' }, '🔥 ' + d.streakDays + ' day streak') : h('span', { class: 'chip muted' }, 'No study streak yet');
  return h('header', { class: 'top' },
    h('button', { class: 'burger', id: 'burger', type: 'button', 'aria-label': 'Open menu', 'aria-expanded': String(S.drawer), 'aria-controls': 'rail', onclick: () => setDrawer(!S.drawer), html: '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" stroke="#18283A" stroke-width="2" stroke-linecap="round"/></svg>' }),
    h('h1', {}, navTitle(r)), streak, examSelect('exam-top'),
    S.places && S.places.length > 1 ? h('div', { class: 'who ws' }, h('button', { type: 'button', id: 'ws-btn', class: 'btn', 'aria-haspopup': 'menu', 'aria-expanded': String(S.wsOpen),
        onclick: () => { S.wsOpen = !S.wsOpen; S.menuOpen = false; draw(); if (S.wsOpen) document.querySelector('#ws-menu a')?.focus(); } }, h('span', { 'aria-hidden': 'true' }, '⇄'), h('span', { class: 'ws-label' }, ' Switch workspace')),
      S.wsOpen ? h('div', { class: 'menu', id: 'ws-menu', role: 'menu', onkeydown: (e) => { if (e.key === 'Escape') { S.wsOpen = false; draw(); document.getElementById('ws-btn')?.focus(); } } },
        S.places.map((w) => h('a', { role: 'menuitem', href: w.url, ...(w.url === '/exam-hub' ? { 'aria-current': 'page', style: 'font-weight:800' } : {}), onclick: (e) => { if (w.url === '/exam-hub') { e.preventDefault(); S.wsOpen = false; draw(); return; }
          // W020: a running test keeps its timer on the server; say so before leaving it
          if (S.d && S.d.active && !S.d.active.expired && !confirm('You have a test in progress. Its timer keeps running while you are in another workspace. Switch anyway?')) e.preventDefault(); } },
          h('span', { style: 'display:flex;flex-direction:column;line-height:1.25;padding:.35rem 0' }, h('span', {}, w.name), h('small', { style: 'color:var(--mut);font-weight:600' }, ({ tuition: 'Tuition', coaching: 'Coaching Centre', exam: 'Exam Hub · you are here', school: 'School', family: 'School', admin: 'Super Admin' })[w.kind] || '' ))))) : null) : null,
    h('a', { class: 'bell', href: '#/profile/notifications', 'aria-label': d.unread ? 'Notifications, ' + d.unread + ' unread' : 'Notifications', html: svgIcon('bell') + (d.unread ? '<span class="dot"></span>' : '') }),
    h('div', { class: 'who' }, h('button', { type: 'button', id: 'who', 'aria-haspopup': 'menu', 'aria-expanded': String(S.menuOpen), onclick: () => { S.menuOpen = !S.menuOpen; draw(); if (S.menuOpen) document.querySelector('.menu a')?.focus(); } },
      h('span', { class: 'avatar', 'aria-hidden': 'true' }, initials(p.displayName)), h('span', {}, h('b', {}, p.displayName || ''), h('small', {}, 'Exam Aspirant'))),
    S.menuOpen ? h('div', { class: 'menu', role: 'menu', onkeydown: (e) => { if (e.key === 'Escape') { S.menuOpen = false; draw(); document.getElementById('who')?.focus(); } } },
      h('a', { role: 'menuitem', href: '#/profile/settings', onclick: () => { S.menuOpen = false; } }, 'My Profile'), h('a', { role: 'menuitem', href: '#/profile/notifications', onclick: () => { S.menuOpen = false; } }, 'Notifications'),
      h('button', { role: 'menuitem', type: 'button', onclick: doSignOut }, 'Sign out')) : null));
}

function body(r) {
  if (S.loading && !S.d) return h('div', { class: 'grid' }, h('div', { class: 'skel', style: 'min-height:200px', role: 'status', 'aria-label': 'Loading your dashboard' }), h('div', { class: 'grid metrics' }, [0, 1, 2, 3].map(() => h('div', { class: 'skel' }))));
  if (S.error && !S.d) return h('div', { class: 'card' }, h('h2', {}, 'We could not load your dashboard'), h('p', {}, 'Check your internet connection. ' + S.error), h('button', { class: 'btn primary', type: 'button', onclick: load }, 'Try again'));
  const tabs = ROUTES[r.view].tabs ? h('nav', { class: 'tabs', 'aria-label': ROUTES[r.view].title }, ROUTES[r.view].tabs.map(([k, t]) => h('a', { href: '#/' + r.view + '/' + k, ...(r.tab === k ? { 'aria-current': 'page' } : {}) }, t))) : null;
  const view = { dashboard: vDashboard, exams: vExams, mocks: vPractice, subjects: vPractice, daily: vPractice, results: vResults, performance: vPerformance, leaderboard: vLeaderboard, bookmarks: vBookmarks, revision: vRevision, profile: vProfile, help: vHelp }[r.view];
  return h('div', { class: 'grid' }, S.error ? h('p', { class: 'alert', role: 'alert' }, 'Could not refresh: ' + S.error + ' ', h('button', { class: 'btn', type: 'button', onclick: load }, 'Retry')) : null, tabs, view(r));
}

const comingSoon = (what) => h('div', { class: 'empty' }, h('b', {}, 'Practice sets coming soon'), h('p', { style: 'margin:.4rem 0 .8rem' }, what || 'No paper is published yet, so there is nothing to start or buy.'),
  h('div', { style: 'display:flex;gap:.6rem;justify-content:center;flex-wrap:wrap' }, h('a', { class: 'btn', href: '#/exams/syllabus' }, 'View syllabus'), h('a', { class: 'btn', href: '#/profile/settings' }, 'Alert settings')));

function vDashboard() {
  const d = S.d; const p = d.profile; const exam = (d.exams.find((x) => x.id === d.examId) || {}).name || 'your exam';
  const startBtn = d.active && !d.active.expired ? h('a', { class: 'btn primary', href: d.active.id ? '#/attempt?id=' + encodeURIComponent(d.active.id) : d.active.route || '#/mocks/full' }, 'Resume test →')
    : d.eligible.fullMock ? h('a', { class: 'btn primary', href: '#/mocks/full' }, 'Start mock test →')
      : [h('span', { class: 'soon' }, 'Practice sets coming soon'), h('a', { class: 'btn primary', href: '#/exams/syllabus' }, 'View syllabus →')];
  const banner = h('section', { class: 'banner', 'aria-labelledby': 'hello' },
    h('div', {}, h('span', { class: d.streakDays ? 'chip streak-home' : 'chip muted streak-home' }, d.streakDays ? '🔥 ' + d.streakDays + ' day streak' : 'No study streak yet'),
      h('h2', { id: 'hello' }, 'Welcome back, ', h('span', { style: 'text-decoration:underline;text-decoration-color:#E6AA3B;text-decoration-thickness:4px;text-underline-offset:6px' }, firstName(p.displayName)), '!'),
      h('p', {}, 'Keep up your momentum for ' + exam + ' ' + (p.examYear || '') + '.'), h('div', { class: 'acts' }, startBtn)),
    h('div', { html: ART }));
  const max = d.maxScore || 115;
  const metric = (icon, bg, stroke, label, value, sub) => h('div', { class: 'card metric' }, h('span', { class: 'ico', style: 'background:' + bg, html: svgIcon(icon, 'style="stroke:' + stroke + '"') }), h('div', {}, h('small', {}, label), h('b', {}, value), h('em', {}, sub)));
  // W031: every card is the learner's own number; a dash when there is nothing to show (never a sample value).
  const metrics = h('section', { class: 'grid metrics', 'aria-label': 'Your numbers' },
    metric('check', '#E4F8F1', '#087E71', 'Tests attempted', String(d.testsAttempted), d.testsAttempted ? 'Submitted tests, all kinds' : 'No test submitted yet'),
    metric('trophy', '#E6F0FF', '#2563EB', 'Average marks', d.averageScore === null ? dash : score(d.averageScore) + '/' + max, d.fullMocks ? 'Over ' + d.fullMocks + ' full mock' + (d.fullMocks > 1 ? 's' : '') : 'Full mocks only'),
    metric('medal', '#FFF4DC', '#B7791F', 'Highest marks', d.bestScore === null ? dash : score(d.bestScore) + '/' + max, 'Same ' + max + '-mark pattern'),
    metric('target', '#F3E8FF', '#7C3AED', 'Accuracy', pct(d.accuracy), d.answersAttempted ? d.fullyCorrect + ' fully correct of ' + d.answersAttempted + (d.partialAnswers ? ' · ' + d.partialAnswers + ' partly correct' : '') : 'No answers yet'),
    metric('book', '#E4F8F1', '#087E71', 'Practice questions', String(d.answersAttempted), 'Answered, retries included'),
    metric('trophy', '#FFF4DC', '#B7791F', 'Current rank', d.rank ? d.rank.position + '/' + d.rank.cohort : dash, d.rank ? 'in ' + d.rank.event : 'Not ranked yet'),
    metric('target', '#FDECEC', '#C2410C', 'Study streak', d.streakDays ? d.streakDays + ' day' + (d.streakDays > 1 ? 's' : '') : dash, 'Days studied in a row (India time)'),
    metric('mark', '#E6F0FF', '#2563EB', 'Bookmarked questions', d.bookmarks === null || d.bookmarks === undefined ? dash : String(d.bookmarks), 'Saved during tests'),
    metric('book', '#F3E8FF', '#7C3AED', 'Questions to revise', d.revision === null || d.revision === undefined ? dash : String(d.revision), 'Wrong, partly right or skipped'));
  const nextFor = h('section', { class: 'card', 'aria-labelledby': 'next-h' }, h('h2', { id: 'next-h' }, 'Next for you'), h('ul', { class: 'list' },
    h('li', {}, h('span', { class: 't' }, h('b', {}, 'Recommended topic: ', d.nextTopic ? d.nextTopic.name : dash), h('small', {}, d.nextTopic ? d.nextTopic.why : 'Tick subjects in your Syllabus Tracker or take a test to get a suggestion.')),
      d.nextTopic ? h('a', { class: 'btn', href: '#/subjects/subject?s=' + d.nextTopic.key }, 'Open') : null),
    h('li', {}, h('span', { class: 't' }, h('b', {}, 'Live examination: ', d.liveWindow ? d.liveWindow.title : 'none scheduled'),
      h('small', {}, d.liveWindow ? (d.liveWindow.open ? 'Open now, until ' + when(d.liveWindow.endAtMs) : 'Starts ' + when(d.liveWindow.startAtMs) + ', ends ' + when(d.liveWindow.endAtMs)) : 'Each live exam will show its start and end time here.')),
      h('a', { class: 'btn', href: '#/mocks/live' }, 'View')),
    h('li', {}, h('span', { class: 't' }, h('b', {}, 'Alerts: ', d.alerts && d.alerts.firstPaper ? 'on' : 'off'), h('small', {}, d.alerts && d.alerts.firstPaper ? 'We will email you when the first practice paper is published.' : 'Turn on an email when the first practice paper is published.')),
      h('a', { class: 'btn', href: '#/profile/settings' }, 'Alert settings'))));
  const grid = h('div', { class: 'grid split' }, trendPanel(), subjectPanel());
  const recentPanel = h('section', { class: 'card', 'aria-labelledby': 'recent-h' }, h('div', { class: 'panel-head' }, h('h2', { id: 'recent-h' }, 'Recent activity'), h('a', { href: '#/results', style: 'font-weight:800' }, 'View all →')),
    d.recent.length ? h('ul', { class: 'list' }, d.recent.map(activityRow)) : h('p', { class: 'empty' }, 'No activity yet. Your tests and practice will show here.'));
  const q = (icon, bg, title, line, ok, href) => ok ? h('a', { class: 'qcard', href, style: 'background:' + bg }, h('span', { html: svgIcon(icon, 'width="30" height="30" style="stroke:#087E71;fill:none;stroke-width:2"') }), h('b', {}, title), h('span', {}, line), h('span', { class: 'go', 'aria-hidden': 'true' }, '→'))
    : h('div', { class: 'qcard off', style: 'background:' + bg }, h('span', { html: svgIcon(icon, 'width="30" height="30" style="stroke:#087E71;fill:none;stroke-width:2"') }), h('b', {}, title), h('span', {}, line), h('span', { class: 'state' }, 'Coming soon · no paper published'));
  const quick = h('section', { class: 'card', 'aria-labelledby': 'quick-h' }, h('h2', { id: 'quick-h' }, 'Quick practice'), h('div', { class: 'grid quick' },
    q('layers', '#E4F8F1', 'Mock Test', 'Full-length exam with the real pattern', d.eligible.fullMock, '#/mocks/full'),
    q('book', '#FFF4DC', 'Subject Practice', 'Topic-wise question practice', d.eligible.subject, '#/subjects/subject'),
    q('target', '#E6F0FF', 'Daily Challenge', d.dailyCount + ' quick questions every day', d.eligible.daily, '#/daily')));
  return [banner, metrics, nextFor, grid, h('div', { class: 'grid split2' }, recentPanel, quick)];
}

function activityRow(a) {
  const line = a.pendingUntilMs ? 'Result at ' + when(a.pendingUntilMs) : a.status === 'in_progress' ? 'In progress' : (a.score !== null ? 'Score: ' + score(a.score) + (a.maxScore ? '/' + a.maxScore : '') : '') + (a.attempted ? ' · Accuracy: ' + pct(a.fullyCorrect / a.attempted) : '');
  return h('li', {}, h('span', { class: 'avatar', style: 'border-radius:12px', html: svgIcon(a.mode === 'daily' ? 'target' : a.mode === 'fullMock' ? 'check' : 'book', 'width="22" height="22" style="stroke:#087E71;fill:none;stroke-width:2"') }),
    h('span', { class: 't' }, h('b', {}, a.title || MODE_NAME[a.mode] || 'Practice'), h('small', {}, line)), h('small', {}, when(a.atMs)));
}

function trendPanel() {
  const t = S.d.trend; const max = S.d.maxScore || 115;
  const sel = h('select', { class: 'sel', id: 'trend-last', 'aria-label': 'How many tests to show', onchange: (e) => { S.last = Number(e.target.value); load(); } }, [3, 5, 8].map((n) => h('option', { value: n, selected: S.last === n }, 'Last ' + n + ' tests')));
  let chart;
  if (!t.length) chart = h('p', { class: 'empty' }, 'No full mock submitted yet. Your score trend appears after your first test.');
  else {
    const W = innerWidth < 600 ? 360 : 640, H = 240, L = 40, R = 16, T = 14, B = 32; const vals = t.map((x) => x.score);
    const mn = Math.min(...vals); let lo = mn < 0 ? Math.floor(mn / 10) * 10 : Math.max(0, Math.floor(mn / 10) * 10 - 10); let hi = Math.max(max, ...vals); if (hi === lo) hi = lo + 1; // negative scores stay visible
    const x = (i) => (t.length === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (t.length - 1)); const y = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);
    const pts = t.map((p, i) => x(i).toFixed(1) + ',' + y(p.score).toFixed(1)).join(' ');
    const ticks = [0, 1, 2, 3, 4].map((i) => lo + ((hi - lo) * i) / 4).map((v) => '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#E5EAF0"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" font-size="12" text-anchor="end" fill="#5B6B7C">' + Math.round(v) + '</text>').join('');
    const area = t.length > 1 ? '<polygon points="' + x(0) + ',' + y(lo) + ' ' + pts + ' ' + x(t.length - 1) + ',' + y(lo) + '" fill="#E4F8F1"/><polyline points="' + pts + '" fill="none" stroke="#087E71" stroke-width="3"/>' : '';
    const dots = t.map((p, i) => '<circle cx="' + x(i) + '" cy="' + y(p.score) + '" r="5" fill="#fff" stroke="#087E71" stroke-width="2.5"/>').join('');
    chart = h('div', {}, h('div', { html: '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + ticks + area + dots + '</svg>' }),
      h('div', { class: 'sr' }, h('table', {}, h('caption', {}, 'Score trend'), h('tr', {}, h('th', {}, 'Test'), h('th', {}, 'Score')), t.map((p) => h('tr', {}, h('td', {}, p.label), h('td', {}, score(p.score) + '/' + (p.maxScore || max)))))),
      h('div', { 'aria-hidden': 'true', style: 'position:relative;height:1.4em;color:var(--mut);font-size:.8rem' }, t.map((p, i) => h('span', { style: 'position:absolute;white-space:nowrap;transform:translateX(-50%);left:' + ((x(i) / W) * 100).toFixed(2) + '%' }, p.label))));
  }
  return h('section', { class: 'card trend', 'aria-labelledby': 'trend-h' }, h('div', { class: 'panel-head' }, h('h2', { id: 'trend-h' }, 'Score trend'), sel), chart);
}

const COLORS = { lifeScience: '#1FAF8B', physicalScience: '#4F8DF7', basicEnglish: '#A374F0', mathematics: '#F2B735', generalKnowledge: '#F06C6C', logicalReasoning: '#6E8FC2' };
function subjectPanel() {
  return h('section', { class: 'card subj', 'aria-labelledby': 'subj-h' }, h('h2', { id: 'subj-h' }, 'Subject accuracy'),
    S.d.subjects.map((s) => h('a', { href: '#/subjects/subject?s=' + s.key, 'aria-label': s.name + ': ' + (s.value === null ? 'no answers yet' : pct(s.value) + ' of ' + s.attempted + ' answers') },
      h('span', {}, s.name), h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: 'width:' + (s.value === null ? 0 : Math.round(s.value * 100)) + '%;background:' + COLORS[s.key] })), h('span', { class: 'pct' }, pct(s.value)),
      h('small', {}, s.attempted ? s.attempted + ' answers' : 'No answers yet'))));
}

function vExams(r) {
  const d = S.d; const bp = d.blueprint || {}; const p = d.profile;
  if (r.tab === 'materials') return h('div', { class: 'card' }, h('h2', {}, 'Study Materials'), h('p', { class: 'empty' }, 'No study material is published yet. Notes will be linked to each chapter here.'));
  if (r.tab === 'syllabus') {
    // The label and the count change at once after the server saves the tick (Mark 04 live check, 31 Dec 2026).
    const doneCount = () => d.subjects.filter((x) => (p.syllabus || {})[x.key]).length;
    const count = h('p', { id: 'syl-count', role: 'status' }, doneCount() + ' of ' + d.subjects.length + ' subjects done');
    return h('div', { class: 'card' }, h('h2', {}, 'Syllabus Tracker'), h('p', { class: 'note' }, 'Tick a subject when you have finished studying it. This is your own record of progress; it is separate from accuracy.'), count,
      h('ul', { class: 'list' }, d.subjects.map((s) => { const label = h('small', { id: 'syl-' + s.key }, 'Completed: ' + ((p.syllabus || {})[s.key] ? 'yes' : 'not yet'));
        return h('li', {}, h('label', { class: 'tick', style: 'display:flex;gap:.7rem;align-items:center;flex:1;min-height:44px' },
          h('input', { type: 'checkbox', checked: !!(p.syllabus || {})[s.key], style: 'width:22px;height:22px', onchange: async (e) => { const box = e.target; const done = box.checked; box.disabled = true; label.textContent = 'Saving…';
            try { await hub('syllabusSet', { subject: s.key, done }); p.syllabus = { ...(p.syllabus || {}), [s.key]: done }; refreshNextTopic(); } catch (err) { box.checked = !done; alert('Could not save. ' + (err.message || '')); }
            box.disabled = false; label.textContent = 'Completed: ' + ((p.syllabus || {})[s.key] ? 'yes' : 'not yet'); count.textContent = doneCount() + ' of ' + d.subjects.length + ' subjects done'; } }),
          h('span', { class: 't' }, h('b', {}, s.name), label))); })));
  }
  return h('div', { class: 'grid split2' },
    h('section', { class: 'card' }, h('h2', {}, (d.exams.find((x) => x.id === d.examId) || {}).name + ' ' + (p.examYear || '')),
      h('p', {}, (bp.questions || 100) + ' questions · ' + (bp.maxScore || 115) + ' marks · ' + (bp.minutes || 90) + ' minutes.'),
      h('ul', {}, h('li', {}, '85 single-answer questions: +1 right, −0.25 wrong, 0 blank.'), h('li', {}, '15 multiple-selection questions: 2 × (right options chosen ÷ all right options); any wrong option gives 0.'), h('li', {}, 'All questions are in English.')),
      h('p', { style: 'color:var(--mut);font-size:.85rem' }, 'This is the blueprint AZIZ uses for its practice papers. Always check the official notice for the real exam.')),
    h('section', { class: 'card' }, h('h2', {}, 'Published practice papers'), h('table', { class: 'data' }, Object.entries(MODE_NAME).map(([k, n]) => h('tr', {}, h('th', {}, n), h('td', {}, String(d.published[k] || 0))))),
      h('p', { style: 'margin-top:.8rem' }, h('a', { href: '/exams/wb-anm-gnm' }, 'Open the public catalogue'))));
}

// ---- Mark 05 (W033–W042): one setup form for the ten practice modes. The server picks the questions; this page only shows the
// pool, the real maximum and the time before starting, and offers a smaller count when the pool is short (never filler). ----
function modeOpts() {
  if (S.opts && S.opts.examId === S.d.examId) return S.opts;
  if (!S.optsBusy) { S.optsBusy = true; const uid = S.user && S.user.uid;
    hub('modeOptions', { examId: S.d.examId }).then((x) => { if (S.user && S.user.uid === uid) { S.opts = x; S.mf = {}; S.mfHash = {}; } }).catch(() => { S.opts = { examId: S.d.examId, error: true }; }).finally(() => { S.optsBusy = false; draw(); }); }
  return null;
}
const pickMode = (mode, f) => (mode === 'chapter' && f.topic ? 'topic' : mode);
function inputOf(mode, f) {
  if (mode === 'subject') return { subject: f.subject, count: f.count };
  if (mode === 'chapter') return { subject: f.subject, chapter: f.chapter, topic: f.topic || undefined, difficulty: f.topic ? f.difficulty : undefined, count: f.count };
  if (mode === 'previousYear') return { paperVersionId: f.paper };
  if (mode === 'fullMock') return f.paper ? { paperVersionId: f.paper } : {};
  if (mode === 'live') return { eventId: f.event };
  if (mode === 'custom') return { subjects: f.subjects, chapters: f.chapters, difficulty: f.difficulty, count: f.count, minutes: f.minutes || undefined };
  if (mode === 'weakness') return { count: f.count };
  if (mode === 'revision') return { sources: f.sources, subject: f.subject || undefined, count: f.count };
  return {};
}
function defaultsOf(mode, o) {
  const first = (o.subjects.find((x) => x.count) || o.subjects[0] || {}).key || 'lifeScience';
  const ch = (k) => ((o.subjects.find((x) => x.key === k) || {}).chapters || [])[0];
  return { subject: mode === 'revision' ? '' : first, chapter: (ch(first) || {}).name || '', topic: '', difficulty: '', count: mode === 'chapter' ? 15 : mode === 'custom' ? 25 : 20,
    paper: (o.previous[0] || {}).id || '', event: (o.live[0] || {}).id || '', subjects: [first], chapters: [], minutes: '', sources: ['wrong', 'partial', 'bookmark'] };
}
const newKey = () => (crypto.randomUUID ? crypto.randomUUID().replace(/-/g, '') : String(Date.now()) + Math.random().toString(36).slice(2));
const clockNow = () => (S.clock ? S.clock.serverNowMs + (performance.now() - S.clock.at) : Date.now());
const mmss = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); const hh = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const x = t % 60; return (hh ? hh + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(x).padStart(2, '0'); };

// W049/W050: the instructions and a readiness check; nothing about the questions themselves is shown or fetched.
async function deviceChecks() {
  const out = [{ key: 'online', ok: navigator.onLine !== false, text: navigator.onLine !== false ? 'You are online.' : 'You are offline. Connect to the internet to start.' }];
  let idb = false; try { idb = await new Promise((res) => { const q = indexedDB.open('aziz-exam-check'); q.onsuccess = () => { q.result.close(); res(true); }; q.onerror = () => res(false); }); } catch { idb = false; }
  let free = null; try { const e = await navigator.storage.estimate(); free = (e.quota || 0) - (e.usage || 0); } catch { free = null; }
  out.push({ key: 'storage', ok: idb && (free === null || free > 5 * 1024 * 1024), text: !idb ? 'This browser cannot save answers on the device (private mode may block it). Use a normal window.' : free !== null && free <= 5 * 1024 * 1024 ? 'Your device is almost out of storage. Free some space first.' : 'Your device can keep your answers safe while you are offline.' });
  return out;
}
function instructionsPanel() {
  const I = S.ins;
  if (!I.info) { if (!I.busy) { I.busy = true; Promise.all([hub('startInfo', { examId: S.d.examId, mode: I.mode, input: I.input }), deviceChecks()])
    .then(([x, dev]) => { if (S.ins === I) { I.info = x; I.dev = dev; } }).catch((e) => { if (S.ins === I) I.info = { error: e.message || 'Could not load the instructions.' }; }).finally(() => { I.busy = false; draw(); }); }
    return h('section', { class: 'card' }, h('h2', {}, 'Instructions'), h('div', { class: 'skel', role: 'status', 'aria-label': 'Loading instructions' })); }
  if (I.info.error) return h('section', { class: 'card' }, h('h2', {}, 'Instructions'), h('p', { class: 'empty' }, I.info.error), h('button', { class: 'btn', type: 'button', onclick: () => { S.ins = null; draw(); } }, '← Change choices'));
  const x = I.info.instructions; const checks = I.info.checks.concat(I.dev || []); const ready = checks.every((c) => c.ok);
  const startBtn = h('button', { type: 'button', class: 'btn primary', id: 'start-exam', disabled: !(ready && I.ack) || I.starting,
    onclick: async (e) => { if (I.starting) return; I.starting = true; e.target.disabled = true; e.target.textContent = 'Starting…'; // W051: one attempt even on a double click (same startKey)
      try { const a = await hub('startAttempt', { examId: S.d.examId, mode: I.mode, input: I.input, confirmed: true, startKey: I.key }); S.ins = null; S.clock = { serverNowMs: a.serverNowMs, at: performance.now() }; S.opts = null; S.ex = null; await load(); location.hash = '#/attempt?id=' + encodeURIComponent(a.attemptId); }
      catch (err) { I.starting = false; I.info = null; I.err = err.message || 'Could not start.'; draw(); } } }, I.starting ? 'Starting…' : 'Start Examination');
  return h('section', { class: 'card', 'aria-labelledby': 'ins-h' }, h('h2', { id: 'ins-h' }, 'Instructions · ' + (x ? x.title : '')),
    I.err ? h('p', { class: 'note', role: 'alert' }, I.err) : null,
    x && x.reattempt ? h('p', { class: 'note', id: 'ins-re' }, 'This is reattempt ' + x.reattempt + ' of this set. Your first score stays on your record; this score is shown separately.') : null,
    x ? h('ul', { class: 'list' },
      h('li', {}, h('span', { class: 't' }, h('b', {}, x.count + ' questions · ' + x.maxScore + ' marks · ' + x.minutes + ' minutes'), h('small', {}, x.ranked ? 'Ranked: your first attempt counts on the leaderboard.' : 'Practice: not ranked.'))),
      x.sections ? h('li', {}, h('span', { class: 't' }, h('b', {}, 'Paper pattern'), x.sections.map((s2) => h('small', { style: 'display:block' }, s2.name + ' ' + s2.range + ': ' + s2.questions + ' questions, ' + s2.marks + ' marks' + (s2.catII ? ' (' + s2.catII + ' have more than one answer)' : ''))))) : null,
      h('li', {}, h('span', { class: 't' }, h('b', {}, 'Marking'), h('small', { style: 'display:block' }, x.marking.single), h('small', { style: 'display:block' }, x.marking.multiple))),
      h('li', {}, h('span', { class: 't' }, h('b', {}, 'Language'), h('small', {}, x.language))),
      ...((x.notes || []).map((t) => h('li', { class: 'ins-note' }, h('span', { class: 't' }, h('b', {}, 'Please note'), h('small', {}, t))))),
      h('li', {}, h('span', { class: 't' }, h('b', {}, 'Results'), h('small', {}, x.resultRelease + (x.resultReleaseAtMs ? ' ' + when(x.resultReleaseAtMs) : '')))),
      x.liveCloseAtMs ? h('li', {}, h('span', { class: 't' }, h('b', {}, 'Closes'), h('small', {}, 'The test ends at ' + when(x.liveCloseAtMs) + ' even if your time is not used up.'))) : null,
      h('li', {}, h('span', { class: 't' }, h('b', {}, 'Online'), h('small', {}, x.online)))) : null,
    h('h3', {}, 'Readiness check'), h('ul', { class: 'list', id: 'ready-list' }, checks.map((c) => h('li', { 'data-ok': String(c.ok) }, h('span', { class: 't' }, h('b', {}, (c.ok ? '✓ ' : '✗ ') + c.text))))),
    h('div', { class: 'form' }, h('label', { class: 'tick', for: 'ins-ack' }, h('input', { id: 'ins-ack', type: 'checkbox', checked: I.ack, disabled: !ready, onchange: (e) => { I.ack = e.target.checked; startBtn.disabled = !(ready && I.ack); } }), 'I have read the instructions.')),
    h('div', { class: 'actions' }, startBtn, h('button', { class: 'btn', type: 'button', onclick: () => { S.ins = null; draw(); } }, '← Change choices')),
    !ready ? h('p', { style: 'color:var(--mut)' }, 'Start Examination stays off until every check above is ticked.') : null);
}
// A running test: the time left comes from the server deadline and the server time, so a refresh shows the true time left.
function runningPanel(a) {
  if (a.paused) return h('section', { class: 'card', 'aria-labelledby': 'run-h' }, h('h2', { id: 'run-h' }, 'Test paused · ' + (a.title || MODE_NAME[a.mode] || 'Test')),
    h('p', {}, 'Time left: ', h('b', { id: 'run-left' }, mmss(a.remainingMs || 0)), ' — the clock is stopped until you resume.'),
    h('p', { class: 'note' }, 'Pauses used: ' + (a.pausesUsed || 0) + ' of 7.'),
    h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: '#/attempt?id=' + encodeURIComponent(a.id) }, 'Resume test')));
  const left = h('b', { id: 'run-left', role: 'timer', 'aria-live': 'off' }, mmss(a.deadlineAtMs - clockNow()));
  clearInterval(S.tick); S.tick = setInterval(() => { const el = document.getElementById('run-left'); if (!el) { clearInterval(S.tick); return; } el.textContent = mmss(a.deadlineAtMs - clockNow()); }, 1000);
  return h('section', { class: 'card', 'aria-labelledby': 'run-h' }, h('h2', { id: 'run-h' }, 'Test running · ' + (a.title || MODE_NAME[a.mode] || 'Test')),
    h('p', {}, 'Time left: ', left), h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: '#/attempt?id=' + encodeURIComponent(a.id) }, 'Return to test')));
}

function setupPanel(mode, title, intro) {
  if (S.ins && S.ins.panel === mode) return instructionsPanel();
  if (S.d.active && !S.d.active.expired) return runningPanel(S.d.active);
  const o = modeOpts();
  if (!o) return h('section', { class: 'card' }, h('h2', {}, title), h('div', { class: 'skel', role: 'status', 'aria-label': 'Loading choices' }));
  if (o.error) return h('section', { class: 'card' }, h('h2', {}, title), h('p', { class: 'empty' }, 'Could not load the choices. Refresh the page to try again.'));
  S.mf = S.mf || {}; const f = (S.mf[mode] = S.mf[mode] || defaultsOf(mode, o));
  const box = h('div', { class: 'form' }); const out = h('div', { class: 'note', role: 'status', 'aria-live': 'polite', id: 'pv-' + mode });
  let timer; let seq = 0; let lastOk = false;
  const goBtn = () => { const b = document.getElementById('go-' + mode); if (b) b.disabled = !lastOk; const t = document.getElementById('st-' + mode); if (t) t.textContent = lastOk ? 'Next you will see the instructions and a readiness check. Nothing starts until you press Start Examination.' : 'Choose a selection that has questions to continue.'; };
  const show = (r) => {
    lastOk = !!r.ok; goBtn();
    if (r.ok) { out.replaceChildren(...[h('b', {}, r.count + ' question' + (r.count > 1 ? 's' : '') + ' · ' + r.maxScore + ' marks · ' + r.minutes + ' minutes'), r.ranked ? ' · ranked' : ' · practice (not ranked)',
      ...((r.reasons || []).length ? [h('ul', { style: 'margin:.5rem 0 0' }, r.reasons.map((x) => h('li', {}, x)))] : [])]); return; }
    out.replaceChildren(...[r.message || 'Not available.', ...(r.code === 'shortfall' && r.offer ? [' ', h('button', { type: 'button', class: 'btn', onclick: () => { f.count = r.offer; paint(); preview(); } }, 'Use ' + r.offer)] : [])]);
  };
  const preview = () => { clearTimeout(timer); const mine = (seq += 1);
    lastOk = false; goBtn();
    if (mode === 'chapter' && !subjOf(f.subject).chapters.length) { out.textContent = 'No chapter of ' + subjOf(f.subject).name + ' has published questions yet. Try another subject.'; return; }
    out.textContent = 'Checking…';
    timer = setTimeout(async () => { try { const r = await hub('modePreview', { examId: S.d.examId, mode: pickMode(mode, f), input: inputOf(mode, f) }); if (mine === seq) show(r); } catch (e) { if (mine === seq) out.textContent = 'Could not check: ' + (e.message || ''); } }, 250); };
  const changed = () => { paint(); preview(); };
  const sel = (k, label, opts, onpick) => h('label', { for: 'mf-' + mode + '-' + k }, label, h('select', { id: 'mf-' + mode + '-' + k, onchange: (e) => { f[k] = e.target.value; if (onpick) onpick(); changed(); } },
    opts.map(([v, t]) => h('option', { value: v, selected: String(f[k]) === String(v) }, t))));
  const numF = (k, label, min, max, hint) => h('label', { for: 'mf-' + mode + '-' + k }, label, h('input', { id: 'mf-' + mode + '-' + k, type: 'number', inputmode: 'numeric', min: String(min), max: String(max), value: f[k] === '' ? '' : String(f[k]), placeholder: hint || '',
    oninput: (e) => { f[k] = e.target.value === '' ? '' : Math.floor(Number(e.target.value)); preview(); } }));
  const checks = (k, label, opts) => h('fieldset', { style: 'border:0;padding:0;margin:0 0 .9rem' }, h('legend', { style: 'font-weight:700;margin-bottom:.35rem' }, label),
    opts.length ? opts.map(([v, t]) => h('label', { class: 'tick', for: 'mf-' + mode + '-' + k + '-' + v }, h('input', { id: 'mf-' + mode + '-' + k + '-' + v, type: 'checkbox', checked: f[k].includes(v),
      onchange: (e) => { f[k] = e.target.checked ? [...f[k], v] : f[k].filter((x) => x !== v); changed(); } }), t)) : h('p', { style: 'color:var(--mut)' }, 'None yet.'));
  const subjOpts = o.subjects.map((x) => [x.key, x.name]);
  const subjOf = (k) => o.subjects.find((x) => x.key === k) || { chapters: [] };
  function fields() {
    if (mode === 'fullMock') return fullMockSets(o);
    if (mode === 'previousYear') return pyqCards(o);
    if (mode === 'subject') return [sel('subject', 'Subject', subjOpts), numF('count', 'Number of questions', 1, o.maxCount)];
    if (mode === 'chapter') { const chs = subjOf(f.subject).chapters; const c = chs.find((x) => x.name === f.chapter) || { topics: [] };
      return [sel('subject', 'Subject', subjOpts, () => { f.chapter = (subjOf(f.subject).chapters[0] || {}).name || ''; f.topic = ''; }),
        chs.length ? sel('chapter', 'Chapter', chs.map((x) => [x.name, x.name]), () => { f.topic = ''; }) : h('p', { style: 'color:var(--mut)' }, 'No chapter tests for this subject yet.'),
        c.topics.length ? sel('topic', 'Subtopic (optional)', [['', 'Whole chapter']].concat(c.topics.map((x) => [x.name, x.name]))) : null,
        f.topic ? sel('difficulty', 'Difficulty', [['', 'Any'], ['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]) : null, numF('count', 'Number of questions', 1, o.maxCount)]; }
    if (mode === 'previousYear') return o.previous.length ? [sel('paper', 'Paper', o.previous.map((x) => [x.id, x.year + (x.shift ? ' · ' + x.shift : '') + (x.version ? ' · ' + x.version : '') + ' (' + x.questions + ' questions)']))] : [];
    if (mode === 'daily') return [h('p', {}, 'Today (' + o.today + '): ' + o.dailyCount + ' questions, the same set for everyone. A new set starts at midnight India time; one completed set counts once towards your streak.')];
    if (mode === 'live') { if (!o.live.length) return []; const ev = o.live.find((x) => x.id === f.event) || o.live[0];
      return [sel('event', 'Live examination', o.live.map((x) => [x.id, x.title])), h('ul', { class: 'list' }, h('li', {}, 'Joining opens: ' + when(ev.startAtMs)), h('li', {}, 'Final joining time: ' + when(ev.cutoffAtMs)),
        h('li', {}, 'Last submission: ' + when(ev.endAtMs)), h('li', {}, 'Results released: ' + when(ev.resultReleaseAtMs))), h('p', { style: 'color:var(--mut)' }, 'One ranked attempt per person.')]; }
    if (mode === 'custom') { const chs = [].concat(...f.subjects.map((k) => subjOf(k).chapters.map((c) => [c.name, c.name])));
      return [checks('subjects', 'Subjects', o.subjects.map((x) => [x.key, x.name])), checks('chapters', 'Chapters (none ticked = all)', chs),
        checks('difficulty', 'Difficulty (none ticked = any)', [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']]),
        h('div', { class: 'grid split2' }, numF('count', 'Number of questions', 1, o.maxCount), numF('minutes', 'Duration in minutes (optional)', 5, 180, 'Exam pace'))]; }
    if (mode === 'weakness') return [h('p', {}, o.weakness.diagnostic ? 'You have ' + o.weakness.answered + ' answers so far, which is not enough to find weak topics. You will get a short diagnostic across all six subjects first.' : 'Built from the topics where you have made the most mistakes. The reasons are shown below.'), numF('count', 'Number of questions', 1, o.maxCount)];
    if (mode === 'revision') return [checks('sources', 'Include', [['wrong', 'Wrong answers (' + o.revision.wrong + ')'], ['partial', 'Partly right (' + o.revision.partial + ')'], ['bookmark', 'Bookmarked (' + o.revision.bookmark + ')']]),
      sel('subject', 'Subject', [['', 'All subjects']].concat(o.subjects.map((x) => [x.key, x.name]))), numF('count', 'Number of questions', 1, o.maxCount),
      h('p', { style: 'color:var(--mut)' }, 'Marking a question as mastered takes it out of revision. Your past scores never change.')];
    return [];
  }
  function paint() { const keep = document.activeElement && document.activeElement.id;
    if (mode === 'fullMock' || mode === 'previousYear') { box.replaceChildren(...fields()); if (keep) document.getElementById(keep)?.focus(); return; }
    box.replaceChildren(...fields().filter(Boolean), out, h('div', { class: 'actions', style: 'margin-top:1rem' }, h('button', { type: 'button', class: 'btn primary', id: 'go-' + mode, disabled: !lastOk, 'aria-describedby': 'st-' + mode,
      onclick: () => { S.ins = { mode: pickMode(mode, f), panel: mode, input: inputOf(mode, f), key: newKey(), ack: false, info: null }; draw(); } }, 'Continue to instructions')),
      h('p', { id: 'st-' + mode, style: 'color:var(--mut);font-size:.85rem' }, lastOk ? 'Next you will see the instructions and a readiness check. Nothing starts until you press Start Examination.' : 'Choose a selection that has questions to continue.'));
    if (keep) { const el = document.getElementById(keep); if (el) el.focus(); } }
  paint();
  if (mode === 'live' && !o.live.length) out.textContent = 'No live examination is scheduled. Each one will show its joining window, final joining time and result release here.';
  else if (mode !== 'fullMock' && mode !== 'previousYear') preview();
  return h('section', { class: 'card' }, h('h2', {}, title), intro ? h('p', { style: 'color:var(--mut)' }, intro) : null, box);
}

// Full mocks (owner 2 Jan 2027): two tabs. A submitted set moves from New tests to Attempted, where it shows the first score,
// the answer sheet and Reattempt. A reattempt is scored on its own; the first score stays the one that counts.
const WEEK = 7 * 86400000;
function startSet(x) { const n = x.attempts || 0; S.ins = { mode: 'fullMock', panel: 'fullMock', input: { paperVersionId: x.id }, key: newKey(), ack: false, info: null, reattempt: n }; draw(); }
function fullMockSets(o) {
  const sets = o.fullMock.sets || []; const fresh = sets.filter((x) => !x.attempts); const done = sets.filter((x) => x.attempts).sort((a, b) => ((b.last || b.first).atMs - (a.last || a.first).atMs));
  if (!S.fmTab) S.fmTab = fresh.length || !done.length ? 'new' : 'done';
  const tab = (k, t) => h('button', { type: 'button', role: 'tab', class: 'chip', id: 'fm-tab-' + k, 'aria-selected': String(S.fmTab === k), onclick: () => { S.fmTab = k; draw(); } }, t);
  const meta = o.fullMock.questions + ' questions · ' + o.fullMock.maxScore + ' marks · ' + o.fullMock.minutes + ' minutes';
  const card = (x) => { const recent = x.attempts && Date.now() - (x.last || x.first).atMs < WEEK;
    return h('article', { class: 'set-card', id: 'set-' + x.id }, h('div', {}, h('h3', {}, x.title), h('p', { class: 'set-meta' }, meta),
      x.attempts ? h('p', {}, 'Your score: ', h('b', {}, score(x.first.score) + '/' + o.fullMock.maxScore), ' · ' + when(x.first.atMs)) : null,
      x.last ? h('p', { class: 'set-meta' }, 'Reattempts: ' + (x.attempts - 1) + ' · latest ' + score(x.last.score) + '/' + o.fullMock.maxScore + ' · ' + when(x.last.atMs)) : null,
      recent ? h('p', { class: 'set-tip' }, 'Tip: a reattempt works best after 7 days — you may still remember the answers.') : null),
      h('div', { class: 'actions' }, x.attempts ? [h('a', { class: 'btn', href: '#/answers?id=' + encodeURIComponent((x.last || x.first).id) }, 'Answer sheet'),
        h('button', { type: 'button', class: 'btn primary', id: 're-' + x.id, onclick: () => startSet(x) }, 'Reattempt')]
        : h('button', { type: 'button', class: 'btn primary', id: 'go-' + x.id, onclick: () => startSet(x) }, 'Start test'))); };
  const list = S.fmTab === 'new' ? fresh : done;
  return [h('div', { class: 'fm-tabs', role: 'tablist', 'aria-label': 'Full mock tests' }, tab('new', 'New tests (' + fresh.length + ')'), tab('done', 'Attempted (' + done.length + ')')),
    list.length ? h('div', { class: 'sets', role: 'tabpanel' }, list.map(card)) : h('p', { class: 'empty' }, S.fmTab === 'new' ? (sets.length ? 'You have taken every practice set. Reattempt one from the Attempted tab.' : 'No practice set yet.') : 'No practice set submitted yet. Your submitted sets appear here.')];
}
// Previous year papers (owner 2 Jan 2027): the original printed papers, newest first, one card per year and shift. Exam mode is
// timed and scored at the end; Practice mode checks each answer as you go; Solutions opens the answer sheet of your last attempt.
const KEY_STATUS = { official: ['WBJEEB final answer key', 'ok'], aziz: ['AZIZ answer key (WBJEEB published no final key)', 'part'], 'aziz-hold': ['AZIZ answer key · one question on hold', 'part'], 'partial-hold': ['WBJEEB final key · some questions on hold', 'part'], provisional: ['Provisional answers (worked by AZIZ, no official key found)', 'prov'] };
function startPyq(x, practice) { S.ins = { mode: 'previousYear', panel: 'previousYear', input: x.draft ? { previewPaperId: x.id, practice } : { paperVersionId: x.id, practice }, key: newKey(), ack: false, info: null, reattempt: practice ? 0 : x.attempts || 0 }; draw(); }
function pyqCards(o) {
  const list = (o.previous || []).concat(o.pyqPreviews || []); const years = [...new Set(list.map((x) => x.year))].sort((a, b) => b - a);
  if (!list.length) return [h('p', { class: 'empty', id: 'pyq-empty' }, 'No previous year paper is published yet. When a paper is checked and released, it appears here.')];
  if (S.pyqYear && !years.includes(S.pyqYear)) S.pyqYear = 0;
  const chip = (y, t) => h('button', { type: 'button', class: 'chip', id: 'pyq-y-' + (y || 'all'), 'aria-pressed': String((S.pyqYear || 0) === y), onclick: () => { S.pyqYear = y; draw(); } }, t);
  const shown = list.filter((x) => !S.pyqYear || x.year === S.pyqYear).sort((a, b) => b.year - a.year || (a.shift || 0) - (b.shift || 0) || Number(!!a.draft) - Number(!!b.draft));
  const card = (x) => { const [ks, cls] = KEY_STATUS[x.keyStatus] || KEY_STATUS.official; const last = x.last || x.first; const mx = x.maxScore;
    const sc = (a) => (x.keyStatus === 'provisional' ? 'not scored (provisional key)' : score(a.score) + '/' + (a.held ? mx - a.held + ' scored' : mx));
    return h('article', { class: 'set-card', id: 'pyq-' + x.id }, h('div', {},
      h('h3', {}, x.year + (x.shift ? ' · Shift ' + x.shift : ''), x.draft ? h('span', { class: 'pill' }, 'Draft preview') : null),
      h('p', { class: 'set-meta' }, 'Booklet ' + (x.bookletSeries || '—') + ' · ' + x.questions + ' questions · ' + mx + ' marks · ' + x.minutes + ' minutes'),
      h('p', { class: 'ks', 'data-k': cls }, ks), x.withdrawn ? h('p', { class: 'set-meta' }, x.withdrawn + ' question' + (x.withdrawn > 1 ? 's' : '') + ' withdrawn by WBJEEB') : null,
      x.attempts ? h('p', {}, 'First attempt: ', h('b', {}, sc(x.first)), ' · ' + when(x.first.atMs), x.attempts > 1 ? h('span', { class: 'set-meta', style: 'display:block' }, 'Attempts: ' + x.attempts + ' · best ' + sc(x.best)) : null) : h('p', { class: 'set-meta' }, 'Not attempted yet'),
      x.practices ? h('p', { class: 'set-meta' }, 'Practice runs: ' + x.practices) : null),
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary', id: 'pyq-exam-' + x.id, onclick: () => startPyq(x, false) }, x.attempts ? 'Reattempt (Exam mode)' : 'Exam mode'),
        h('button', { type: 'button', class: 'btn', id: 'pyq-prac-' + x.id, onclick: () => startPyq(x, true) }, 'Practice mode'),
        h('a', { class: 'btn', id: 'pyq-dlq-' + x.id, href: '#/pyqdl?id=' + encodeURIComponent(x.id) + '&part=paper' }, 'Question paper (PDF)'),
        h('a', { class: 'btn', id: 'pyq-dlk-' + x.id, href: '#/pyqdl?id=' + encodeURIComponent(x.id) + '&part=key' }, 'Answer key & explanations (PDF)'),
        last || x.lastPractice ? h('a', { class: 'btn', id: 'pyq-sol-' + x.id, href: '#/answers?id=' + encodeURIComponent((last || x.lastPractice).id) }, 'Solutions') : h('button', { type: 'button', class: 'btn', disabled: true, title: 'Solutions open after your first attempt' }, 'Solutions'))); };
  return [h('p', { class: 'set-meta' }, 'The original WBJEEB papers, as printed. Exam mode is timed and scored at the end. Practice mode shows the answer to each question when you check it. You can download the question paper, and the answer key with explanations, at any time — before or after a test. Your own answer sheet (Solutions) opens after you attempt a paper.'),
    h('div', { class: 'fm-tabs', role: 'group', 'aria-label': 'Year' }, chip(0, 'All years'), ...years.map((y) => chip(y, String(y)))),
    shown.length ? h('div', { class: 'sets' }, shown.map(card)) : h('p', { class: 'empty' }, 'No paper for this year.')];
}
function vPractice(r) {
  const key = r.view === 'daily' ? 'daily' : r.view + '/' + r.tab; const mode = MODE_OF[key];
  const title = r.view === 'daily' ? 'Daily Practice' : (ROUTES[r.view].tabs.find(([k]) => k === r.tab) || [])[1];
  // A link like #/subjects/subject?s=mathematics (the dashboard's "Open") picks that subject once; your own later choice is kept.
  const s = r.view === 'subjects' ? r.q.get('s') : null; S.mfHash = S.mfHash || {};
  if (s && S.opts && S.mfHash[mode] !== location.hash) { S.mfHash[mode] = location.hash; S.mf = S.mf || {}; const f = (S.mf[mode] = defaultsOf(mode, S.opts)); f.subject = s; f.subjects = [s];
    f.chapter = (((S.opts.subjects.find((x) => x.key === s) || {}).chapters || [])[0] || {}).name || ''; }
  const intro = { fullMock: 'The full exam, timed like the real one.', subject: 'Practise one subject.', chapter: 'One chapter, or one subtopic of it at a chosen difficulty. The result links to your Syllabus Tracker.',
    previousYear: '', daily: 'A short set each day.', live: 'Scheduled ranked examinations.', custom: 'Choose subjects, chapters, difficulty, length and time.' }[mode];
  if (mode === 'fullMock' && S.ins && S.ins.panel === 'preview') return instructionsPanel();
  const o = S.opts && S.opts.examId === S.d.examId ? S.opts : null;
  const prev = mode === 'fullMock' && o && (o.previews || []).length && !(S.d.active && !S.d.active.expired) ? previewPanel(o.previews) : null;
  return prev ? [setupPanel(mode, title, intro), prev] : setupPanel(mode, title, intro);
}
// Owner decision 31 Dec 2026: a login the owner chose can take a draft paper. It is labelled, never ranked and never counted.
function previewPanel(list) {
  S.pv = S.pv && list.some((x) => x.id === S.pv) ? S.pv : list[0].id;
  return h('section', { class: 'card', 'aria-labelledby': 'pv-h' }, h('h2', { id: 'pv-h' }, 'Draft preview (only you can see this)'),
    h('p', { style: 'color:var(--mut)' }, 'These papers are drafts waiting for review. A preview never counts in your results, streak or rank.'),
    h('div', { class: 'form' }, h('label', { for: 'pv-paper' }, 'Draft paper', h('select', { id: 'pv-paper', onchange: (e) => { S.pv = e.target.value; } }, list.map((x) => h('option', { value: x.id, selected: x.id === S.pv }, x.title))))),
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', id: 'pv-go', onclick: () => { S.ins = { mode: 'fullMock', panel: 'preview', input: { previewPaperId: S.pv }, key: newKey(), ack: false, info: null }; draw(); } }, 'Continue to instructions')));
}

// ---- Mark 07 (W052–W057): the question screen ----
const LANG_KEY = 'aziz-exam-lang'; const FONT_KEY = 'aziz-exam-font';
const pref = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const setPref = (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage off: keep for this visit */ } };
// W055: exactly one of five states per question.
function stateOf(E, q) {
  const r = E.resp[q.id]; const ans = !!(r && r.s && r.s.length); const m = !!(r && r.m);
  if (ans && m) return 'am'; if (m) return 'm'; if (ans) return 'a'; if (E.visited.has(q.id)) return 'v'; return 'n';
}
const STATE = { a: ['Answered', '✓'], v: ['Not answered', '✗'], n: ['Not visited', '·'], m: ['Marked for review', '⚑'], am: ['Answered and marked', '✓⚑'] };
// ---- Mark 08 (W058–W065): answers are kept on this device (IndexedDB, per login and attempt) until the server confirms them ----
const IDB = (() => { let p = null;
  const open = () => p || (p = new Promise((res, rej) => { if (!self.indexedDB) { rej(new Error('no storage')); return; } const r = indexedDB.open('aziz-exam', 2);
    r.onupgradeneeded = () => { const d = r.result; for (const st of ['ops', 'papers', 'scans']) if (!d.objectStoreNames.contains(st)) d.createObjectStore(st, { keyPath: 'k' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error || new Error('storage')); }).catch((e) => { p = null; throw e; }));
  const run = async (store, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(store, mode); const q = fn(t.objectStore(store));
    t.oncomplete = () => res(q && 'result' in q ? q.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('storage')); }); };
  const range = (pre) => IDBKeyRange.bound(pre, pre + '\uffff');
  return { put: (st, v) => run(st, 'readwrite', (o) => o.put(v)), del: (st, k) => run(st, 'readwrite', (o) => o.delete(k)), get: (st, k) => run(st, 'readonly', (o) => o.get(k)),
    all: (st, pre) => run(st, 'readonly', (o) => o.getAll(range(pre))), clear: (st, pre) => run(st, 'readwrite', (o) => o.delete(range(pre))) };
})();
// W060: keep this page and its code on the device, so an open test can be continued after a restart without a connection.
// Only public page code is kept here; answers and the paper are in IndexedDB and are cleared on submission and sign-out.
const SHELL = ['/exam-hub', import.meta.url, new URL('./firebase-client.mjs', import.meta.url).href, new URL('./session-core.mjs?v=ws4', import.meta.url).href, new URL('./session-logic.mjs?v=ws4', import.meta.url).href,
  ...['app', 'auth', 'functions'].map((x) => 'https://www.gstatic.com/firebasejs/12.19.0/firebase-' + x + '.js')];
function keepShell() { try { if (!self.caches) return; caches.open('aziz-exam-shell').then((c) => Promise.allSettled(SHELL.map((u) => c.add(u)))).catch(() => {}); } catch { /* no cache: online only */ } }
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
const DEVICE = (() => { let x = pref('aziz-exam-device', ''); if (!/^[A-Za-z0-9_-]{8,64}$/.test(x)) { x = newKey().slice(0, 32); setPref('aziz-exam-device', x); } return x; })();
const opKey = (uid, id, q) => uid + '|' + id + '|' + q;
const curKey = (id) => 'aziz-exam-cur:' + id;
// A lost connection (retry) versus an answer from the server (act on it).
function netErr(e) { if (e && e.details && e.details.code) return false; const c = String((e && e.code) || ''); return !navigator.onLine || /unavailable|deadline-exceeded|internal|unknown|network/.test(c); }
function reasonOf(e) { return (e && e.details && e.details.code) || (/finished/i.test((e && e.message) || '') ? 'finished' : /Time is up/i.test((e && e.message) || '') ? 'time' : ''); }
async function forgetAttempt(uid, id) { await IDB.clear('ops', uid + '|' + id + '|').catch(() => {}); await IDB.clear('scans', uid + '|' + id + '|').catch(() => {}); await IDB.del('papers', uid + '|' + id).catch(() => {}); try { localStorage.removeItem(curKey(id)); } catch { /* fine */ } }
async function exLoad(id) {
  const uid = S.user && S.user.uid; S.ex = { id, loading: true };
  let x = null; let offline = false;
  try { x = await hub('attemptPaper', { attemptId: id, deviceId: DEVICE }); }
  catch (e) { if (!netErr(e)) { if (S.ex && S.ex.id === id) S.ex = { id, error: e.message || 'Could not open the test.' }; draw(); return; } offline = true; }
  if (!S.user || S.user.uid !== uid || !S.ex || S.ex.id !== id) return;
  if (offline) { // W060: after a restart without a connection, continue with the copy on this device; the time is provisional
    const c = await IDB.get('papers', uid + '|' + id).catch(() => null);
    if (!c) { S.ex = { id, error: 'You are offline and this test is not stored on this device yet. Connect to the internet and open it again.' }; draw(); return; }
    x = c.data; S.clock = { serverNowMs: Date.now() + (c.offsetMs || 0), at: performance.now() };
  } else S.clock = { serverNowMs: x.serverNowMs, at: performance.now() };
  if (x.status !== 'in_progress') { await forgetAttempt(uid, id); S.ex = { id, done: x }; draw(); return; }
  if (x.paused) { S.ex = { id, paused: x }; draw(); return; }
  if (!offline) keepShell();
  if (!offline) IDB.put('papers', { k: uid + '|' + id, data: { ...x, leaseHeld: true }, offsetMs: x.serverNowMs - Date.now() }).catch(() => {});
  const resp = {}; for (const [k, v] of Object.entries(x.responses || {})) resp[k] = { s: v.s || [], m: !!v.m, v: v.v || 0 };
  const visited = new Set(x.visited || []); const pending = new Map(); let seq = 0;
  // W061/W062: answers from this device that the server has not confirmed go back into the queue; confirmed ones are removed.
  const ops = await IDB.all('ops', uid + '|' + id + '|').catch(() => []);
  for (const op of ops.sort((p1, p2) => (p1.seq || 0) - (p2.seq || 0))) { if (op.uid !== uid) continue; seq = Math.max(seq, op.seq || 0);
    const srv = resp[op.q]; const newer = op.v !== undefined && (!srv || op.v > srv.v); const unseen = op.visit && !visited.has(op.q);
    if (newer) resp[op.q] = { s: op.s || [], m: !!op.m, v: op.v }; if (op.visit) visited.add(op.q);
    // a confirmed answer stays on the device (marked acked), so an offline reopen still shows it and numbers the next change right
    if (op.acked) { if (!offline && !newer) IDB.del('ops', op.k).catch(() => {}); } else if (newer || unseen) pending.set(op.q, op); else IDB.del('ops', op.k).catch(() => {}); }
  const hashQ = Number(new URLSearchParams(location.hash.split('?')[1] || '').get('q')) || Number(pref(curKey(id), '1')) || 1;
  const q0 = Math.max(0, Math.min(x.questions.length - 1, hashQ - 1));
  S.ex = { id, uid, data: x, qs: x.questions, cur: q0, resp, visited, pending, seq, sync: pending.size ? 'saving' : 'saved', summary: false, zoom: false, provisional: offline,
    lang: pref(LANG_KEY, 'en'), font: Number(pref(FONT_KEY, '1')) || 1, leaseWarn: !offline && x.leaseHeld === false ? { atMs: x.otherDeviceAtMs } : null };
  if (S.ex.leaseWarn) S.ex.locked = true; else { visit(S.ex.qs[q0]); if (pending.size) flushSoon(); }
  if (!offline) { const E0 = S.ex; hub('bookmarks', {}).then((b) => { E0.bm = new Set(b.items.map((x) => x.itemId)); if (S.ex === E0) draw(); }).catch(() => {}); }
  draw();
}
function visit(q) { const E = S.ex; if (!q || E.visited.has(q.id)) return; E.visited.add(q.id); queue({ q: q.id, visit: true }); }
// W059: every change goes to this device's store first, then to the server. If the device cannot store it, say so loudly.
function queue(c) { const E = S.ex; const prev = E.pending.get(c.q) || {}; E.seq = (E.seq || 0) + 1;
  const op = { ...prev, ...c, k: opKey(E.uid, E.id, c.q), uid: E.uid, attemptId: E.id, seq: E.seq, opId: newKey().slice(0, 16), version: 1 }; E.pending.set(c.q, op);
  IDB.put('ops', op).then(() => { if (E.storeFail) { E.storeFail = false; draw(); } }).catch(() => { if (!E.storeFail) { E.storeFail = true; draw(); } });
  flushSoon(); }
function flushSoon() { clearTimeout(S.exT); S.exT = setTimeout(flush, 120); }
function onLost(E, e) { const why = reasonOf(e);
  if (why === 'lease') { E.leaseLost = true; E.locked = true; draw(); return true; }
  if (why === 'finished' || why === 'time' || why === 'paused') { E.locked = true; E.excluded = why === 'time' ? unsynced(E) : 0; exLoad(E.id).then(() => { if (S.ex && S.ex.done && E.excluded) { S.ex.excluded = E.excluded; draw(); } }); return true; }
  return false; }
async function flush(force) {
  const E = S.ex; if (!E || !E.pending || !E.pending.size || E.flushing || (E.locked && force !== true)) return; E.flushing = true; E.sync = 'saving'; syncLabel();
  const batch = [...E.pending.values()].sort((p1, p2) => p1.seq - p2.seq); // W062: in order
  try { await hub('saveResponses', { attemptId: E.id, deviceId: DEVICE, changes: batch.map(({ q, s, m, v, visit: vi }) => ({ q, s, m, v, visit: vi })) });
    for (const c of batch) if (E.pending.get(c.q) === c) { E.pending.delete(c.q); IDB.put('ops', { ...c, acked: true }).catch(() => {}); } // a newer change made meanwhile stays queued
    E.sync = E.pending.size ? 'saving' : 'saved'; if (E.provisional) resync(E);
  } catch (e) { E.sync = 'failed'; E.flushing = false; if (onLost(E, e)) return; }
  E.flushing = false; syncLabel(); paintWaiting(E);
  if (E.pending.size && E.sync !== 'failed') flushSoon(); else if (E.sync === 'failed') { clearTimeout(S.exT); S.exT = setTimeout(flush, 4000); }
}
// W060: the clock comes from the server deadline plus a monotonic interval; it is checked again when the page comes back.
async function resync(E) { if (!E || !E.data || E.resyncing) return; E.resyncing = true;
  try { const st = await hub('attemptStatus', { attemptId: E.id }); if (S.ex !== E) return; S.clock = { serverNowMs: st.serverNowMs, at: performance.now() };
    if (st.status !== 'in_progress' || st.paused) { exLoad(E.id); return; } E.data.deadlineAtMs = st.deadlineAtMs; if (E.provisional) { E.provisional = false; draw(); } }
  catch { /* still offline: keep the provisional time */ } finally { E.resyncing = false; } }
// W061: a heartbeat keeps this device the writer; another device opening the test sees a warning first.
setInterval(() => { const E = S.ex; if (!E || !E.data || E.locked || E.flushing || !navigator.onLine || parseRoute(location.hash).view !== 'attempt') return;
  if (E.pending.size) { flush(); return; }
  hub('saveResponses', { attemptId: E.id, deviceId: DEVICE, changes: [] }).then(() => { if (E.sync === 'failed') { E.sync = 'saved'; syncLabel(); } }).catch((e) => { onLost(E, e); }); }, 30000);
addEventListener('online', () => { const E = S.ex; if (!E) return; if (E.submitPending) { exFinish(true); return; } if (E.timeUp && E.pending && E.locked) { exFinish(false); return; }
  if (E.pending && E.pending.size) flush(); resync(E); draw(); });
addEventListener('offline', () => { if (S.ex && S.ex.data) draw(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.ex && S.ex.data && navigator.onLine) { resync(S.ex); if (S.ex.pending && S.ex.pending.size) flush(); } });
function unsynced(E) { let n = 0; for (const c of (E.pending || new Map()).values()) if (c.v !== undefined) n += 1; return n; }
function paintWaiting(E) { for (const q of E.qs || []) { const b = document.getElementById('pal-' + q.n); if (b) b.dataset.wait = String(!!(E.pending.get(q.id) && E.pending.get(q.id).v !== undefined)); }
  const off = document.getElementById('ex-off-n'); if (off) off.textContent = String(unsynced(E)); }
function syncLabel() { const el = document.getElementById('ex-sync'); const E = S.ex; if (!el || !E || !E.pending) return; const n = unsynced(E);
  const offline = !navigator.onLine || E.sync === 'failed';
  el.textContent = offline ? (n ? n + ' answer' + (n > 1 ? 's' : '') + ' waiting to sync' : 'Offline — nothing waiting') : n ? 'Saving…' : 'All answers saved'; el.dataset.state = offline ? 'failed' : E.sync; }
function setAnswer(q, sel, mark) { const E = S.ex; if (E.locked || (E.checked || {})[q.id] || (E.data.checked || {})[q.id]) return; const r = E.resp[q.id] || { s: [], m: false, v: 0 };
  const n = { s: sel === undefined ? r.s : [...sel].sort(), m: mark === undefined ? r.m : mark, v: r.v + 1 }; E.resp[q.id] = n; queue({ q: q.id, s: n.s, m: n.m, v: n.v }); }
function go(i) { const E = S.ex; if (i < 0) return; if (i >= E.qs.length) { E.summary = true; draw(); return; } E.cur = i; E.summary = false; E.zoom = false; visit(E.qs[i]);
  history.replaceState(null, '', '#/attempt?id=' + encodeURIComponent(E.id) + '&q=' + (i + 1)); setPref(curKey(E.id), String(i + 1)); draw(); document.getElementById('ex-q')?.focus({ preventScroll: false }); }
// Original question wording keeps its printed emphasis: **bold** and *italic* marks become real bold/italic, line breaks stay.
function rich(t) { const out = []; const re = /\*\*([^*]+)\*\*|\*([^*]+)\*/g; let i = 0; let m; const s = String(t || '');
  while ((m = re.exec(s))) { if (m.index > i) out.push(s.slice(i, m.index)); out.push(m[1] ? h('b', {}, m[1]) : h('i', {}, m[2])); i = re.lastIndex; }
  if (i < s.length) out.push(s.slice(i)); return out; }
const picQ = (q) => q.delivery === 'scan' || !!(q.figure && q.figure.type === 'scan');
function figure(f, zoom) {
  if (!f || f.type !== 'squareGrid') return null; const c = 26; const w = f.columns * c; const hh = f.rows * c; const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 ' + (w + 2) + ' ' + (hh + 2)); svg.setAttribute('width', String((w + 2) * (zoom ? 2 : 1))); svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'A grid of ' + f.rows + ' rows and ' + f.columns + ' columns of equal squares');
  for (let r = 0; r < f.rows; r += 1) for (let k = 0; k < f.columns; k += 1) { const e = document.createElementNS(NS, 'rect'); e.setAttribute('x', String(1 + k * c)); e.setAttribute('y', String(1 + r * c)); e.setAttribute('width', String(c)); e.setAttribute('height', String(c)); e.setAttribute('fill', '#fff'); e.setAttribute('stroke', '#18283A'); e.setAttribute('stroke-width', '1.5'); svg.append(e); }
  return svg;
}
// W063: Submit sends every answer still waiting in the same final request. Offline it waits and retries; success is shown only
// when the server returns a receipt. W065: after a lost reply the attempt is looked up by its ID before trying again.
async function exFinish(confirmSubmit) {
  const E = S.ex; if (!E || E.submitting) return; E.locked = true; E.submitting = true; E.err = ''; draw();
  const finish = async (r, excluded) => { await forgetAttempt(E.uid, E.id); clearTimeout(S.subT); S.ex = { id: E.id, done: r, excluded: excluded || 0 }; S.opts = null; load(); draw(); };
  const waiting = () => [...E.pending.values()].filter((c) => c.v !== undefined).map(({ q, s, m, v }) => ({ q, s, m, v }));
  try {
    if (confirmSubmit) { E.submitReq = E.submitReq || newKey(); const r = await hub('submitAttempt', { attemptId: E.id, confirm: true, changes: waiting(), deviceId: DEVICE, requestId: E.submitReq }); await finish(r, r.lateExcluded); return; }
    // time is up: send what is waiting (the server still accepts it within the grace moment), then ask for the result
    let left = unsynced(E); if (left) { try { await hub('saveResponses', { attemptId: E.id, deviceId: DEVICE, changes: waiting() }); left = 0; } catch (e2) { if (netErr(e2)) throw e2; } }
    const r = await hub('attemptPaper', { attemptId: E.id, deviceId: DEVICE }); if (r.status === 'in_progress') throw Object.assign(new Error('not yet'), { code: 'functions/unavailable' });
    await finish(r, left);
  } catch (e) {
    E.submitting = false;
    if (netErr(e)) { try { const st = await hub('attemptPaper', { attemptId: E.id, deviceId: DEVICE }); if (st.status !== 'in_progress') { await finish(st, confirmSubmit ? 0 : unsynced(E)); return; } } catch { /* still offline */ }
      if (confirmSubmit) E.submitPending = true; draw(); clearTimeout(S.subT); S.subT = setTimeout(() => { if (S.ex === E && (E.submitPending || E.timeUp)) exFinish(confirmSubmit); }, 5000); return; }
    if (reasonOf(e) === 'lease') { E.leaseLost = true; draw(); return; }
    E.locked = false; E.submitPending = false; E.err = e.message || 'Could not submit. Check your connection and try again.'; draw();
  }
}
async function exClaim() { const E = S.ex; E.busy = true; draw();
  try { await hub('claimAttempt', { attemptId: E.id, deviceId: DEVICE }); S.ex = null; draw(); } catch (e) { E.busy = false; E.err = e.message || 'Could not switch to this device.'; draw(); } }
function leaseScreen(E) { const lost = E.leaseLost; const ago = E.leaseWarn && E.leaseWarn.atMs ? Math.max(1, Math.round((clockNow() - E.leaseWarn.atMs) / 1000)) : null;
  return h('div', { class: 'center card', role: 'alertdialog', 'aria-labelledby': 'ls-h' }, h('h1', { id: 'ls-h' }, lost ? 'This test moved to another device' : 'This test is open on another device'),
    h('p', {}, lost ? 'Your test was opened on another device, so answers made here are no longer saved. Answers saved before that are kept.' : 'It was active there ' + (ago ? ago + ' seconds ago' : 'a moment ago') + '. Only one device can write answers.'),
    h('p', { class: 'note' }, 'If you continue here, the other device stops saving. Your timer keeps running either way.'),
    E.err ? h('p', { class: 'alert', role: 'alert' }, E.err) : null,
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', id: 'ls-claim', disabled: !!E.busy, onclick: exClaim }, E.busy ? 'Please wait…' : 'Continue on this device'),
      h('a', { class: 'btn', href: '#/dashboard' }, 'Back to dashboard'))); }
// Pause: practice tests only, up to 7 times per paper. Answers are saved first; the server stops the clock and keeps the time left.
async function exPause() {
  const E = S.ex; const left = E.data.pausesLeft;
  if (!confirm('Pause this test?\n\nThe clock stops and your answers are kept. You can resume later from the dashboard.\nPauses left for this paper after this one: ' + (left - 1) + ' of 7.')) return;
  E.locked = true; draw(); await flush(true);
  try { const x = await hub('pauseAttempt', { attemptId: E.id }); clearInterval(S.exTick); S.ex = { id: E.id, paused: { ...x, title: E.data.title, mode: E.data.mode } }; load(); }
  catch (e) { E.locked = false; alert(e.message || 'Could not pause. Check your connection and try again.'); if (/Time is up/.test(e.message || '')) exLoad(E.id); }
  draw();
}
// Exit: leave the test without submitting. Practice tests with a pause left: the clock stops (it uses one pause). Otherwise the
// clock keeps running and the learner is told so. Nothing is submitted; the result appears only after Confirm submission.
async function exExit() {
  const E = S.ex; const canPause = E.data.pausable && E.data.pausesLeft > 0;
  const msg = canPause ? 'Exit the test without submitting?\n\nYour answers are saved and the clock stops. Resume later from the dashboard.\nThis uses 1 pause (' + (E.data.pausesLeft - 1) + ' of 7 left after this).'
    : 'Exit the test without submitting?\n\nYour answers are saved, but the clock keeps running' + (E.data.pausable ? ' (all 7 pauses are used)' : ' (this test cannot be paused)') + '. Come back from the dashboard before the time runs out.';
  if (!confirm(msg)) return;
  E.locked = true; draw(); await flush(true);
  if (canPause) { try { await hub('pauseAttempt', { attemptId: E.id }); } catch (e) { E.locked = false; alert(e.message || 'Could not exit. Check your connection and try again.'); draw(); return; } }
  clearInterval(S.exTick); S.ex = null; S.opts = null; location.hash = '#/dashboard'; load();
}
async function exResume() {
  const E = S.ex; E.busy = true; draw();
  try { await hub('resumeAttempt', { attemptId: E.id }); S.ex = null; load(); }
  catch (e) { E.busy = false; E.err = e.message || 'Could not resume. Check your connection and try again.'; }
  draw();
}
async function exSubmitPaused() {
  const E = S.ex; if (!confirm('Submit this test now? Questions you have not answered score 0. This cannot be undone.')) return;
  E.busy = true; draw();
  try { const r = await hub('submitAttempt', { attemptId: E.id, confirm: true }); S.ex = { id: E.id, done: r }; S.opts = null; load(); }
  catch (e) { E.busy = false; E.err = e.message || 'Could not submit. Check your connection and try again.'; }
  draw();
}
function pausedScreen(E) { const p = E.paused;
  return h('div', { class: 'center card', role: 'region', 'aria-labelledby': 'pz-h' }, h('h1', { id: 'pz-h' }, 'Test paused'), h('p', {}, p.title || ''),
    h('ul', { class: 'list' }, h('li', {}, 'Time left: ', h('b', { id: 'pz-left' }, mmss(p.remainingMs || 0)), ' — the clock is stopped.'),
      h('li', {}, 'Pauses used: ', h('b', {}, (p.pausesUsed || 0) + ' of ' + (p.maxPauses || 7)), p.pausesLeft ? '' : ' — this was the last pause. After you resume, finish the test in one go.'),
      h('li', {}, 'Your answers are saved. While paused the questions are hidden.')),
    E.err ? h('p', { class: 'alert', role: 'alert' }, E.err) : null,
    h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', id: 'pz-resume', disabled: !!E.busy, onclick: exResume }, E.busy ? 'Please wait…' : 'Resume test'),
      h('button', { class: 'btn', type: 'button', id: 'pz-submit', disabled: !!E.busy, onclick: exSubmitPaused }, 'Submit now'),
      h('a', { class: 'btn', href: '#/dashboard' }, 'Back to dashboard')));
}
// ---- Previous year papers on the question screen: the printed scan, Practice mode checks, bookmarks, error reports ----
// Scans come from the server for the current question and its neighbours, and are kept on the device so a reopened test works offline.
const scanKey = (E, n) => E.uid + '|' + E.id + '|' + n;
async function loadScans(E, around) {
  if (!E || !E.qs || !E.qs.some(picQ)) return; E.scans = E.scans || {}; E.scanErr = E.scanErr || {};
  const want = [around, around + 1, around - 1, around + 2].filter((n) => n >= 1 && n <= E.qs.length && picQ(E.qs[n - 1]) && !E.scans[n] && !E.scanErr[n] && !(E.scanBusy || {})[n]); // a failed picture waits for Retry
  if (!want.length) return; E.scanBusy = E.scanBusy || {}; for (const n of want) E.scanBusy[n] = true;
  const local = await Promise.all(want.map((n) => IDB.get('scans', scanKey(E, n)).catch(() => null)));
  const need = []; want.forEach((n, i) => { if (local[i] && local[i].url) E.scans[n] = local[i].url; else need.push(n); });
  if (need.length) { try { const r = await hub('attemptScans', { attemptId: E.id, ns: need });
      for (const x of r.scans) { if (x.missing) { E.scanErr[x.n] = 'missing'; continue; } const url = 'data:' + x.mime + ';base64,' + x.data; E.scans[x.n] = url; delete E.scanErr[x.n]; IDB.put('scans', { k: scanKey(E, x.n), url }).catch(() => {}); } }
    catch { for (const n of need) if (!E.scans[n]) E.scanErr[n] = 'failed'; } }
  for (const n of want) delete E.scanBusy[n];
  if (S.ex === E) draw();
}
function scanView(E, q) {
  const url = (E.scans || {})[q.n]; const bad = (E.scanErr || {})[q.n]; const z = E.zoomScan || 1;
  if (!url && !bad) { setTimeout(() => loadScans(E, q.n), 0); return h('div', { class: 'ex-scan wait', role: 'status' }, 'Loading question ' + q.n + '…'); }
  if (!url) return h('div', { class: 'ex-scan bad', role: 'alert' }, h('p', {}, h('b', {}, 'The picture of question ' + q.n + ' could not load.'), ' Your answers are kept.'),
    h('button', { class: 'btn', type: 'button', id: 'ex-scan-retry', onclick: () => { E.scanErr = {}; loadScans(E, q.n); draw(); } }, 'Retry'));
  setTimeout(() => loadScans(E, q.n), 0); // neighbours in the background
  return h('div', { class: 'ex-scanbox' }, h('div', { class: 'ex-scan', id: 'ex-scan' }, h('img', { src: url, alt: q.delivery === 'scan' ? 'Question ' + q.n + ' as printed in the original paper, in English and Bengali, with options A to D' : 'The diagram of question ' + q.n + ' as printed in the original paper', style: 'width:' + Math.round(z * 100) + '%' })),
    h('div', { class: 'actions ex-scantools' }, h('button', { class: 'btn', type: 'button', id: 'ex-zin', disabled: z >= 3, onclick: () => { E.zoomScan = Math.min(3, z + 0.5); draw(); } }, 'Zoom in'),
      h('button', { class: 'btn', type: 'button', id: 'ex-zout', disabled: z <= 1, onclick: () => { E.zoomScan = Math.max(1, z - 0.5); draw(); } }, 'Zoom out'),
      h('button', { class: 'btn', type: 'button', id: 'ex-full', onclick: () => { const el = document.getElementById('ex-scan'); if (el && el.requestFullscreen) el.requestFullscreen().catch(() => {}); } }, 'Full screen')));
}
async function exCheck(q) { const E = S.ex; const r0 = E.resp[q.id] || { s: [], v: 0 }; E.checking = q.n; draw();
  try { const r = await hub('checkAnswer', { attemptId: E.id, n: q.n, change: { s: r0.s, m: !!r0.m, v: (r0.v || 0) + 1 } }); E.checked = E.checked || {}; E.checked[q.id] = r; E.resp[q.id] = { ...r0, s: r.yours, v: (r0.v || 0) + 1 }; E.pending.delete(q.id); }
  catch (e) { alert(e.message || 'Could not check this answer. Check your connection.'); }
  E.checking = 0; draw(); }
function checkedBox(r) { const lab = OUTCOME2[r.outcome] || ['', '']; return h('div', { class: 'ex-check', 'data-o': lab[1], role: 'status', id: 'ex-checked' },
  h('p', {}, h('b', {}, lab[0]), r.outcome === 'held' && r.provisional ? ' · By the provisional answer: ' + (OUTCOME2[r.provisional.outcome] || [''])[0].toLowerCase() : ''),
  h('p', {}, keyLine(r)), r.explanationEn ? h('p', {}, h('b', {}, 'AZIZ teaching note: '), r.explanationEn) : null, r.explanationBn ? h('p', { class: 'bn', lang: 'bn' }, r.explanationBn) : null); }
const OUTCOME2 = { correct: ['Correct', 'ok'], partial: ['Partly correct', 'part'], wrong: ['Wrong', 'bad'], blank: ['Not answered', 'blank'], credit: ['Withdrawn by WBJEEB — marks to everyone', 'ok'], held: ['Not scored', 'held'] };
function keyLine(r) {
  if (r.authority === 'withdrawn') return r.scoring === 'credit_all' ? 'WBJEEB withdrew this question and gives the mark to every candidate.' : 'WBJEEB withdrew this question. The award has not been announced, so it is not scored.';
  if (r.authority === 'unresolved') return 'The answer to this question is not settled yet, so it is not scored.';
  const k = (r.correct || []).join(', ') || '—';
  return r.authority === 'editorial' ? 'Provisional answer: ' + k + ' (worked out by AZIZ; no official WBJEEB key was found).' : r.authority === 'aziz' ? 'AZIZ answer key: ' + k + ' (WBJEEB published no final key for this paper).' : 'WBJEEB final answer: ' + k + '.';
}
async function exBookmark(q) { const E = S.ex; E.bm = E.bm || new Set(); const on = !E.bm.has(q.id); if (on) E.bm.add(q.id); else E.bm.delete(q.id); draw();
  try { await hub('bookmark', { attemptId: E.id, n: q.n, on }); } catch { if (on) E.bm.delete(q.id); else E.bm.add(q.id); draw(); } }
async function exReport(q) { const E = S.ex; const paper = E.data.paperRef || E.data.title;
  const text = prompt('Report an error in question ' + q.n + ' (' + paper + ').\n\nWhat is wrong? For example: the picture is unclear, an option is cut off, or the answer looks wrong.');
  if (!text || text.trim().length < 5) return;
  try { await hub('reportQuestion', { attemptId: E.id, n: q.n, text: text.trim() }); alert('Thank you. Your report for question ' + q.n + ' was sent to AZIZ.'); } catch (e) { alert(e.message || 'Could not send the report.'); } }
// W058: tell the learner what reached AZIZ, what is still on this device and that the timer keeps running.
function offBanner(E) { const off = !navigator.onLine || E.sync === 'failed'; const n = unsynced(E); const out = [];
  if (E.storeFail) out.push(h('p', { class: 'ex-alert', role: 'alert', id: 'ex-store' }, h('b', {}, 'Warning: this device cannot store your answers. '), 'Stay online and wait for "All answers saved" before you leave this page.'));
  if (off) out.push(h('p', { class: 'ex-off', role: 'status', id: 'ex-off' }, h('b', {}, 'Offline'), ' • ', h('span', { id: 'ex-off-n' }, String(n)), ' answer' + (n === 1 ? '' : 's') + ' waiting to sync. Your timer is running. ',
    h('button', { class: 'btn', type: 'button', id: 'ex-retry', onclick: () => { E.sync = 'saving'; flush(); resync(E); } }, 'Try now')));
  if (E.provisional) out.push(h('p', { class: 'ex-off', role: 'status', id: 'ex-prov' }, 'The time shown is provisional: this device has not reached AZIZ since the page was reopened.'));
  return out; }
function examScreen(r) {
  const id = r.q.get('id') || '';
  if (!S.ex || S.ex.id !== id) { exLoad(id); return h('div', { class: 'center' }, h('div', { class: 'skel', role: 'status', 'aria-label': 'Opening your test' })); }
  const E = S.ex;
  if (E.loading) return h('div', { class: 'center' }, h('div', { class: 'skel', role: 'status', 'aria-label': 'Opening your test' }));
  if (E.error) return h('div', { class: 'center card' }, h('h1', {}, 'This test could not be opened'), h('p', {}, E.error), h('a', { class: 'btn', href: '#/dashboard' }, 'Back to dashboard'));
  if (E.paused) return pausedScreen(E);
  if (E.leaseWarn || E.leaseLost) return leaseScreen(E);
  if (E.done) { const x = E.done.result || {}; return h('div', { class: 'center card', role: 'region', 'aria-labelledby': 'done-h' }, h('h1', { id: 'done-h' }, 'Test submitted'), h('p', {}, E.done.title || ''),
    E.done.receiptId ? h('p', { class: 'note', id: 'done-receipt' }, 'Receipt: ', h('b', {}, E.done.receiptId), E.done.submittedAtMs ? ' · received by AZIZ ' + when(E.done.submittedAtMs) : '') : null,
    E.excluded ? h('p', { class: 'alert', role: 'alert', id: 'done-excluded' }, E.excluded + ' answer' + (E.excluded > 1 ? 's' : '') + ' from this device reached AZIZ after the time ended and ' + (E.excluded > 1 ? 'were' : 'was') + ' not counted. ', h('a', { href: '#/help' }, 'Contact support')) : null,
    x.pendingUntilMs ? h('p', { class: 'note' }, 'Your answers are recorded. The result is released at ' + when(x.pendingUntilMs) + '.')
      : h('ul', { class: 'list' }, h('li', {}, h('b', {}, x.held && x.resolvedMax === 0 ? 'Official score: not available (no final WBJEEB key)' : 'Score: ' + x.display + ' of ' + (x.held ? x.resolvedMax + ' scored marks' : x.maxScore))),
        x.provisional !== null && x.provisional !== undefined ? h('li', { class: 'ks', 'data-k': 'prov' }, 'Provisional score: ' + x.provisional + ' of ' + x.maxScore + ' (AZIZ-worked answers, not official)') : null,
        x.held && x.provisional == null ? h('li', {}, x.held + ' question' + (x.held > 1 ? 's' : '') + ' on hold, not scored') : null, x.credited ? h('li', {}, x.credited + ' withdrawn question' + (x.credited > 1 ? 's' : '') + ': marks to all') : null, h('li', {}, x.fullyCorrect + ' fully correct · ' + x.partial + ' partly correct · ' + x.wrong + ' wrong · ' + x.blank + ' left blank'), h('li', {}, 'Negative marks: ' + Number(x.penalty || 0).toFixed(2))),
    h('div', { class: 'actions' }, x.pendingUntilMs ? null : h('a', { class: 'btn primary', id: 'done-sheet', href: '#/answers?id=' + encodeURIComponent(E.id) }, 'View answer sheet'),
      h('a', { class: x.pendingUntilMs ? 'btn primary' : 'btn', href: '#/results' }, 'My Results'), h('a', { class: 'btn', href: '#/dashboard' }, 'Dashboard'))); }
  const q = E.qs[E.cur]; const res = E.resp[q.id] || { s: [], m: false }; const bi = E.lang === 'enbn';
  const counts = { a: 0, v: 0, n: 0, m: 0, am: 0 }; for (const x of E.qs) counts[stateOf(E, x)] += 1;
  const left = E.data.deadlineAtMs - clockNow();
  clearInterval(S.exTick); S.exTick = setInterval(() => { const el = document.getElementById('ex-time'); if (!el || !S.ex || S.ex !== E) { clearInterval(S.exTick); return; }
    const ms = E.data.deadlineAtMs - clockNow(); el.textContent = mmss(ms); if (ms <= 0 && !E.locked) { clearInterval(S.exTick); E.timeUp = true; E.summary = true; exFinish(false); } }, 1000);
  const head = h('header', { class: 'ex-top' }, h('div', {}, h('b', {}, E.data.title), E.data.preview ? h('span', { class: 'pill' }, 'Draft preview') : null),
    h('div', { class: 'ex-tools' }, h('span', { 'aria-label': 'Time remaining' }, 'Time remaining ', h('b', { id: 'ex-time', role: 'timer' }, mmss(left)), E.provisional ? h('small', {}, ' (provisional)') : null),
      E.qs.every((x) => x.delivery === 'scan') ? h('span', { class: 'set-meta' }, 'As printed: English + বাংলা') :
      h('label', { for: 'ex-lang' }, 'Language ', h('select', { id: 'ex-lang', onchange: (e) => { E.lang = e.target.value; setPref(LANG_KEY, E.lang); draw(); } }, h('option', { value: 'en', selected: !bi }, 'English'), h('option', { value: 'enbn', selected: bi }, 'English + বাংলা'))),
      h('span', { role: 'group', 'aria-label': 'Text size' }, h('button', { class: 'btn', type: 'button', id: 'ex-fminus', 'aria-label': 'Smaller text', disabled: E.font <= 0, onclick: () => { E.font -= 1; setPref(FONT_KEY, String(E.font)); draw(); } }, 'A−'),
        h('button', { class: 'btn', type: 'button', id: 'ex-fplus', 'aria-label': 'Larger text', disabled: E.font >= 3, onclick: () => { E.font += 1; setPref(FONT_KEY, String(E.font)); draw(); } }, 'A+')),
      E.data.pausable ? h('button', { class: 'btn', type: 'button', id: 'ex-pause', disabled: E.locked || !E.data.pausesLeft, title: E.data.pausesLeft ? 'Stop the clock and leave; resume later' : 'All 7 pauses used for this paper',
        onclick: exPause }, E.data.pausesLeft ? 'Pause (' + E.data.pausesLeft + ' left)' : 'No pauses left') : null,
      h('button', { class: 'btn', type: 'button', id: 'ex-exit', disabled: E.locked, title: 'Leave without submitting', onclick: exExit }, 'Exit'),
      h('button', { class: 'btn primary', type: 'button', id: 'ex-submit', disabled: E.locked, onclick: () => { E.summary = true; draw(); } }, 'Submit')));
  const palette = h('nav', { class: 'ex-pal', 'aria-label': 'Question palette' },
    h('ul', { class: 'ex-legend' }, Object.entries(STATE).map(([k, [t, ic]]) => h('li', { 'data-s': k }, h('span', { class: 'sw', 'aria-hidden': 'true' }, ic), t + ' ' + counts[k]))),
    [...new Set(E.qs.map((x) => x.subject))].map((sub) => { const list = E.qs.filter((x) => x.subject === sub);
      return h('div', {}, h('h3', {}, h('button', { class: 'linkish', type: 'button', onclick: () => go(E.qs.indexOf(list[0])) }, list[0].subjectName)),
        h('div', { class: 'ex-nums' }, list.map((x) => { const st = stateOf(E, x); const i = E.qs.indexOf(x);
          return h('button', { type: 'button', id: 'pal-' + x.n, 'data-s': st, 'data-wait': String(!!(E.pending.get(x.id) && E.pending.get(x.id).v !== undefined)), 'aria-current': i === E.cur && !E.summary ? 'true' : null, 'aria-label': 'Question ' + x.n + ': ' + STATE[st][0], onclick: () => go(i) }, String(x.n)); }))); }));
  if (E.summary) {
    const marked = counts.m + counts.am; const answered = counts.a + counts.am; const n = unsynced(E);
    setTimeout(syncLabel, 0);
    return h('div', { class: 'ex', 'data-font': String(E.font) }, head, ...offBanner(E), h('div', { class: 'ex-body' }, h('section', { class: 'card ex-q', id: 'ex-q', tabindex: '-1', 'aria-labelledby': 'sum-h' }, h('h2', { id: 'sum-h' }, E.timeUp ? 'Time is up' : 'Before you submit'),
      E.submitPending ? h('p', { class: 'ex-alert', role: 'alert', id: 'ex-subpend' }, h('b', {}, 'Submission pending. '), 'You are offline. Your answers are kept on this device and the test is submitted as soon as the connection returns. Keep this page open.') : null,
      E.timeUp && E.locked && !E.submitting && unsynced(E) ? h('p', { class: 'ex-alert', role: 'alert' }, 'Time is up and you are offline. ' + unsynced(E) + ' answer(s) on this device have not reached AZIZ yet. They are sent when you reconnect; answers that arrive after the time ended are not counted.') : null,
      h('ul', { class: 'list' }, h('li', {}, 'Attempted: ', h('b', {}, String(answered)), ' (marked answers count)'), h('li', {}, 'Left blank: ', h('b', {}, String(E.qs.length - answered))), h('li', {}, 'Marked for review: ', h('b', {}, String(marked))),
        h('li', {}, 'Not yet saved: ', h('b', {}, String(n)), n ? ' — wait for "All answers saved" or check your connection.' : '')),
      E.err ? h('p', { class: 'alert', role: 'alert' }, E.err) : null,
      E.timeUp ? null : h('p', { class: 'note' }, 'Confirm submission ends the test and shows your score. To leave and come back later, use Exit without submitting.'),
      h('div', { class: 'actions' }, h('button', { class: 'btn', type: 'button', disabled: E.locked, onclick: () => { E.summary = false; E.err = ''; draw(); } }, 'Return to test'),
        E.timeUp ? null : h('button', { class: 'btn', type: 'button', id: 'ex-exit2', disabled: E.locked, onclick: exExit }, 'Exit without submitting'),
        h('button', { class: 'btn primary', type: 'button', id: 'ex-confirm', disabled: E.locked, onclick: () => exFinish(true) }, E.submitPending ? 'Waiting for connection…' : E.locked ? 'Submitting…' : 'Confirm submission'))), palette),
      h('p', { id: 'ex-sync', class: 'ex-sync', role: 'status' }, ''));
  }
  const multi = q.selection === 'multiple'; const scan = q.delivery === 'scan'; const chk = (E.checked || {})[q.id] || null; const lockedQ = E.locked || !!chk || !!(E.data.checked || {})[q.id];
  if (!chk && (E.data.checked || {})[q.id] && E.checking !== q.n && !(E.rechk || {})[q.id]) { E.rechk = E.rechk || {}; E.rechk[q.id] = true; setTimeout(() => exCheck(q), 0); } // reopened: show the checked result again
  const opts = h('fieldset', { class: 'ex-opts' + (scan ? ' ex-opts-scan' : '') }, h('legend', { class: 'sr' }, (multi ? 'Choose one or more options' : 'Choose one option') + (scan ? ' for the printed question above' : '')),
    q.options.map((o) => h('label', { for: 'opt-' + o.id, class: 'ex-opt' + (res.s.includes(o.id) ? ' on' : '') + (chk && chk.correct.includes(o.id) ? ' right' : '') },
      h('input', { id: 'opt-' + o.id, type: multi ? 'checkbox' : 'radio', name: 'ans-' + q.id, value: o.id, checked: res.s.includes(o.id), disabled: lockedQ, 'aria-label': scan ? 'Option ' + o.id : null,
        onchange: (e) => { const cur = (E.resp[q.id] || { s: [] }).s; setAnswer(q, multi ? (e.target.checked ? cur.concat(o.id) : cur.filter((x) => x !== o.id)) : [o.id]); draw(); } }),
      h('span', {}, h('b', {}, o.id + '. '), rich(o.en), bi && o.bn && o.bn !== o.en ? h('span', { class: 'bn', lang: 'bn' }, rich(o.bn)) : null))));
  const card = h('section', { class: 'card ex-q', id: 'ex-q', tabindex: '-1', 'aria-labelledby': 'q-h' },
    h('p', { class: 'ex-meta', id: 'q-h' }, q.subjectName + ' | Question ' + String(q.n).padStart(2, '0') + '/' + E.qs.length + ' | ' + (multi ? '+2 (partial credit) · any wrong choice 0' : '+1 | −0.25')),
    scan ? scanView(E, q) : h('p', { class: 'ex-stem' }, rich(q.en)), !scan && bi && q.bn ? h('p', { class: 'ex-stem bn', lang: 'bn' }, rich(q.bn)) : null,
    !scan && picQ(q) ? scanView(E, q) : null,
    q.figure && q.figure.type !== 'scan' ? h('div', { class: 'ex-fig' }, figure(q.figure, E.zoom), h('button', { class: 'btn', type: 'button', id: 'ex-zoom', onclick: () => { E.zoom = !E.zoom; draw(); } }, E.zoom ? 'Zoom out' : 'Zoom in')) : null,
    multi ? h('p', { class: 'ex-hint' }, 'Choose one or more options.') : null, opts,
    E.data.practice ? (chk ? checkedBox(chk) : h('div', { class: 'actions' }, h('button', { class: 'btn primary', type: 'button', id: 'ex-check', disabled: E.locked || E.checking === q.n, onclick: () => exCheck(q) }, E.checking === q.n ? 'Checking…' : 'Check answer'),
      h('small', { class: 'set-meta' }, 'After checking, this answer cannot be changed.'))) : null,
    h('div', { class: 'actions ex-nav' }, h('button', { class: 'btn', type: 'button', id: 'ex-prev', disabled: E.cur === 0, onclick: () => go(E.cur - 1) }, '← Previous'),
      h('button', { class: 'btn', type: 'button', id: 'ex-clear', disabled: lockedQ || !res.s.length, onclick: () => { setAnswer(q, []); draw(); } }, 'Clear Response'),
      h('button', { class: 'btn', type: 'button', id: 'ex-mark', 'aria-pressed': String(!!res.m), disabled: E.locked, onclick: () => { setAnswer(q, undefined, !res.m); draw(); } }, res.m ? 'Unmark review' : 'Mark for Review'),
      h('button', { class: 'btn primary', type: 'button', id: 'ex-next', onclick: () => go(E.cur + 1) }, E.cur === E.qs.length - 1 ? 'Save & Finish' : 'Save & Next →')),
    h('div', { class: 'actions ex-extra' }, h('button', { class: 'btn', type: 'button', id: 'ex-bm', 'aria-pressed': String(!!(E.bm && E.bm.has(q.id))), onclick: () => exBookmark(q) }, E.bm && E.bm.has(q.id) ? '★ Bookmarked' : '☆ Bookmark'),
      h('button', { class: 'btn linkish', type: 'button', id: 'ex-report', onclick: () => exReport(q) }, 'Report an error')),
    h('p', { class: 'ex-keys' }, 'Keys: Alt+N next · Alt+P previous · Alt+M mark · Alt+C clear'));
  setTimeout(syncLabel, 0);
  return h('div', { class: 'ex', 'data-font': String(E.font) }, head, ...offBanner(E), h('div', { class: 'ex-body' }, card, palette), h('p', { id: 'ex-sync', class: 'ex-sync', role: 'status' }, ''));
}
// Owner 2 Jan 2027: a previous year paper to download (the browser's Save as PDF), before or after a test. part=paper gives
// the questions only, part=key the answer key with the explanations. Built from the server per request.
function pyqDownloadScreen(r) {
  const id = r.q.get('id') || ''; const part = r.q.get('part') === 'key' ? 'key' : 'paper'; const tag = id + '|' + part;
  if (!S.dl || S.dl.tag !== tag) { const uid = S.user && S.user.uid; S.dl = { tag, id, part, loading: true, lang: pref(LANG_KEY, 'en'), pics: {} };
    hub('pyqDownload', { paperVersionId: id, part }).then((x) => { if (S.user && S.user.uid === uid && S.dl && S.dl.tag === tag) { S.dl.data = x; S.dl.loading = false; } })
      .catch((e) => { if (S.dl && S.dl.tag === tag) { S.dl.loading = false; S.dl.error = e.message || 'Could not open this paper.'; } }).finally(() => draw()); }
  const D = S.dl; const back = h('a', { class: 'btn', href: '#/mocks/previous' }, 'Previous Year Papers');
  if (D.loading) return h('div', { class: 'center' }, h('div', { class: 'skel', role: 'status', 'aria-label': 'Opening the paper' }));
  if (D.error) return h('div', { class: 'center card' }, h('h1', {}, 'Paper not available'), h('p', {}, D.error), back);
  const x = D.data; const bi = D.lang === 'enbn'; const key = part === 'key'; const need = x.questions.filter((q) => q.picture).map((q) => q.n);
  if (need.length && !D.picRun) { D.picRun = true; (async () => { for (let i = 0; i < need.length; i += 6) { if (S.dl !== D) return;
    try { const res = await hub('pyqPictures', { paperVersionId: D.id, ns: need.slice(i, i + 6) });
      for (const y of res.scans) if (!y.missing) { D.pics[y.n] = 'data:' + y.mime + ';base64,' + y.data; const el = document.getElementById('dl-img-' + y.n); if (el) { el.src = D.pics[y.n]; el.hidden = false; const w = el.parentNode && el.parentNode.querySelector('.as-wait'); if (w) w.remove(); } } }
    catch { D.picFail = true; } } })(); }
  const name = x.title + (key ? ' - Answer key and explanations' : ' - Question paper');
  const download = () => { const got = Object.keys(D.pics).length;
    if (got < need.length && !D.picFail) { alert('Please wait a moment: the diagrams are still loading (' + got + ' of ' + need.length + '). Then press Download again.'); return; }
    const old = document.title; document.title = name; setTimeout(() => { window.print(); document.title = old; }, 50); };
  const [ks] = KEY_STATUS[x.keyStatus] || KEY_STATUS.official;
  const head = h('header', { class: 'as-head' },
    h('div', {}, h('h1', {}, key ? 'Answer key & explanations' : 'Question paper'), h('p', {}, h('b', {}, x.title), x.draft ? h('span', { class: 'pill no-print' }, 'Draft preview') : null),
      h('p', { class: 'as-sub' }, [x.bookletSeries ? 'Booklet ' + x.bookletSeries : '', x.questions.length + ' questions', x.maxScore ? x.maxScore + ' marks' : '', x.minutes ? x.minutes + ' minutes' : ''].filter(Boolean).join(' · ')),
      key ? h('p', { class: 'ks', 'data-k': (KEY_STATUS[x.keyStatus] || KEY_STATUS.official)[1] }, ks) : h('p', { class: 'set-meta' }, 'Choose one answer for each question unless it says more than one may be correct. Basic English and Logical Reasoning were printed in English only.')),
    h('div', { class: 'as-tools no-print' }, h('button', { class: 'btn primary', type: 'button', id: 'dl-pdf', onclick: download }, 'Download (PDF)'),
      h('label', { for: 'dl-lang' }, 'Language ', h('select', { id: 'dl-lang', onchange: (e) => { D.lang = e.target.value; setPref(LANG_KEY, D.lang); draw(); } }, h('option', { value: 'en', selected: !bi }, 'English'), h('option', { value: 'enbn', selected: bi }, 'English + বাংলা'))),
      h('a', { class: 'btn', href: '#/pyqdl?id=' + encodeURIComponent(x.paperVersionId) + '&part=' + (key ? 'paper' : 'key') }, key ? 'Question paper' : 'Answer key & explanations'), back),
    h('p', { class: 'set-meta no-print' }, 'Download opens your browser\u2019s print window: choose \u201cSave as PDF\u201d as the printer.'));
  if (key) { const grid = h('div', { class: 'dl-grid' }, x.questions.map((q) => h('span', {}, h('b', {}, q.n + '.'), ' ', q.authority === 'withdrawn' ? 'W' : q.authority === 'unresolved' ? '—' : (q.correct || []).join(', ') || '—')));
    const items = x.questions.map((q) => h('article', { class: 'as-q', id: 'dl-q' + q.n },
      h('p', { class: 'as-meta' }, h('b', {}, 'Q' + q.n), ' · ' + q.subjectName),
      q.delivery === 'scan' ? null : h('p', { class: 'ex-stem' }, rich(q.en)), q.delivery !== 'scan' && bi && q.bn ? h('p', { class: 'ex-stem bn', lang: 'bn' }, rich(q.bn)) : null,
      q.picture ? h('div', { class: 'as-scan' }, D.pics[q.n] ? null : h('p', { class: 'as-wait set-meta' }, D.picFail ? 'The diagram could not load. Open this page again to retry.' : 'Loading the diagram…'),
        h('img', { id: 'dl-img-' + q.n, alt: 'The diagram of question ' + q.n + ' as printed', src: D.pics[q.n] || '', hidden: !D.pics[q.n] })) : null,
      q.delivery === 'scan' ? null : h('ul', { class: 'as-opts' }, q.options.map((o) => { const right = (q.correct || []).includes(o.id);
        return h('li', { 'data-right': String(right), 'data-mine': 'false' }, h('span', { class: 'as-tag' }, right ? '✓' : ''), h('span', {}, h('b', {}, o.id + '. '), rich(o.en), bi && o.bn && o.bn !== o.en ? h('span', { class: 'bn', lang: 'bn' }, rich(o.bn)) : null), h('span', { class: 'as-note' }, right ? 'Answer' : '')); })),
      h('p', { class: 'as-line' }, keyLine(q)),
      q.explanationEn || q.explanationBn ? h('div', { class: 'as-exp' }, h('b', {}, 'Explanation'), q.explanationEn ? h('p', {}, q.explanationEn) : null, bi && q.explanationBn ? h('p', { class: 'bn', lang: 'bn' }, q.explanationBn) : null) : null));
    return h('div', { class: 'as' }, head, h('section', { class: 'as-head' }, h('h2', {}, 'Answer key'), h('p', { class: 'set-meta' }, 'W = withdrawn by WBJEEB (marks to every candidate).'), grid), ...items); }
  const items = x.questions.map((q) => h('article', { class: 'as-q', id: 'dl-q' + q.n },
    h('p', { class: 'as-meta' }, h('b', {}, 'Q' + q.n), ' · ' + q.subjectName + ' · ' + (q.selection === 'multiple' ? 'more than one answer may be correct · ' + q.marks + ' marks' : q.marks + ' mark' + (q.marks > 1 ? 's' : ''))),
    q.delivery === 'scan' ? null : h('p', { class: 'ex-stem' }, rich(q.en)), q.delivery !== 'scan' && bi && q.bn ? h('p', { class: 'ex-stem bn', lang: 'bn' }, rich(q.bn)) : null,
    q.picture ? h('div', { class: 'as-scan' }, D.pics[q.n] ? null : h('p', { class: 'as-wait set-meta' }, D.picFail ? 'The diagram could not load. Open this page again to retry.' : 'Loading the diagram…'),
      h('img', { id: 'dl-img-' + q.n, alt: q.delivery === 'scan' ? 'Question ' + q.n + ' as printed' : 'The diagram of question ' + q.n + ' as printed', src: D.pics[q.n] || '', hidden: !D.pics[q.n] })) : null,
    q.figure && q.figure.type !== 'scan' ? h('div', { class: 'ex-fig' }, figure(q.figure, false)) : null,
    q.delivery === 'scan' ? null : h('ol', { class: 'dl-opts', type: 'A' }, q.options.map((o) => h('li', {}, h('b', {}, o.id + '. '), rich(o.en), bi && o.bn && o.bn !== o.en ? h('span', { class: 'bn', lang: 'bn' }, rich(o.bn)) : null)))));
  return h('div', { class: 'as' }, head, ...items);
}
// Answer sheet: every question with the learner's answer, the correct answer, the marks and the explanation. Download = the
// browser's Save as PDF (print), so nothing is stored on another server.
const OUTCOME = { correct: ['Correct', 'ok'], partial: ['Partly correct', 'part'], wrong: ['Wrong', 'bad'], blank: ['Not answered', 'blank'], credit: ['Withdrawn · marks to all', 'ok'], held: ['Not scored', 'held'] };
const signed = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(Math.round(x * 100) / 100).toFixed(2);
function answerScreen(r) {
  const id = r.q.get('id') || '';
  if (!S.as || S.as.id !== id) { const uid = S.user && S.user.uid; S.as = { id, loading: true, filter: 'all', lang: pref(LANG_KEY, 'en') };
    hub('answerSheet', { attemptId: id }).then((x) => { if (S.user && S.user.uid === uid && S.as && S.as.id === id) { S.as.data = x; S.as.loading = false; } })
      .catch((e) => { if (S.as && S.as.id === id) { S.as.loading = false; S.as.error = e.message || 'Could not open the answer sheet.'; } }).finally(() => draw()); }
  const A = S.as;
  if (A.loading) return h('div', { class: 'center' }, h('div', { class: 'skel', role: 'status', 'aria-label': 'Opening your answer sheet' }));
  if (A.error) return h('div', { class: 'center card' }, h('h1', {}, 'Answer sheet not available'), h('p', {}, A.error), h('a', { class: 'btn', href: '#/results' }, 'Back to My Results'));
  const x = A.data; const res = x.result || {}; const bi = A.lang === 'enbn'; const p = (S.d && S.d.profile) || {};
  const counts = { all: x.questions.length, wrong: 0, partial: 0, blank: 0, correct: 0, credit: 0, held: 0 }; for (const q of x.questions) counts[q.outcome] += 1;
  if (x.questions.some(picQ) && !A.scanRun) { A.scanRun = true; A.scans = {}; const all = x.questions.filter(picQ).map((q) => q.n); (async () => { for (let i = 0; i < all.length; i += 6) { if (S.as !== A) return; // the printed questions, a few at a time
    try { const r = await hub('attemptScans', { attemptId: A.id, ns: all.slice(i, i + 6) });
      for (const y of r.scans) if (!y.missing) { A.scans[y.n] = 'data:' + y.mime + ';base64,' + y.data; const el = document.getElementById('as-img-' + y.n); if (el) { el.src = A.scans[y.n]; el.hidden = false; const w = el.parentNode && el.parentNode.querySelector('.as-wait'); if (w) w.remove(); } } }
    catch { A.scanFail = true; } } })(); }
  const list = x.questions.filter((q) => A.filter === 'all' || q.outcome === A.filter);
  const download = () => { const got = Object.keys(A.scans || {}).length;
    if (x.delivery === 'scan' && got < x.questions.length) { alert('Please wait a moment: the printed questions are still loading (' + got + ' of ' + x.questions.length + '). Then press Download again.'); return; }
    const old = document.title; const prevFilter = A.filter; A.filter = 'all'; draw(); document.title = 'Answer sheet - ' + x.title + ' - ' + (p.displayName || '');
    setTimeout(() => { window.print(); document.title = old; A.filter = prevFilter; draw(); }, 50); };
  const head = h('header', { class: 'as-head' },
    h('div', {}, h('h1', {}, 'Answer sheet'), h('p', {}, h('b', {}, x.title)), h('p', { class: 'as-sub' }, (p.displayName ? p.displayName + (p.aspirantId ? ' · ' + p.aspirantId : '') + ' · ' : '') + 'Submitted ' + when(x.submittedAtMs)),
      h('p', { class: 'as-score' }, 'Score: ', h('b', {}, res.held && res.resolvedMax === 0 ? 'not scored' : res.display + ' of ' + (res.held ? res.resolvedMax + ' scored marks' : res.maxScore)), ' · ' + res.fullyCorrect + ' correct · ' + res.partial + ' partly correct · ' + res.wrong + ' wrong · ' + res.blank + ' not answered · negative marks ' + Number(res.penalty || 0).toFixed(2)),
      res.provisional !== null && res.provisional !== undefined ? h('p', { class: 'ks', 'data-k': 'prov' }, 'Provisional score: ' + res.provisional + ' of ' + res.maxScore + ' — worked out by AZIZ because no final WBJEEB key was found. It is not an official score.') : null,
      res.held && res.provisional == null ? h('p', { class: 'set-meta' }, res.held + ' question' + (res.held > 1 ? 's are' : ' is') + ' on hold and not scored.') : null,
      res.credited ? h('p', { class: 'set-meta' }, res.credited + ' question' + (res.credited > 1 ? 's were' : ' was') + ' withdrawn by WBJEEB; everyone gets the marks.') : null),
    h('div', { class: 'as-tools no-print' }, h('button', { class: 'btn primary', type: 'button', id: 'as-dl', onclick: download }, 'Download (PDF)'),
      x.delivery === 'scan' ? null : h('label', { for: 'as-lang' }, 'Language ', h('select', { id: 'as-lang', onchange: (e) => { A.lang = e.target.value; setPref(LANG_KEY, A.lang); draw(); } }, h('option', { value: 'en', selected: !bi }, 'English'), h('option', { value: 'enbn', selected: bi }, 'English + বাংলা'))),
      h('a', { class: 'btn', href: '#/results' }, 'My Results')),
    h('div', { class: 'as-filter no-print', role: 'group', 'aria-label': 'Show' }, [['all', 'All'], ['wrong', 'Wrong'], ['partial', 'Partly correct'], ['blank', 'Not answered'], ['correct', 'Correct'], ...(counts.held ? [['held', 'Not scored']] : []), ...(counts.credit ? [['credit', 'Withdrawn']] : [])].map(([k, t]) =>
      h('button', { type: 'button', class: 'chip', id: 'as-f-' + k, 'aria-pressed': String(A.filter === k), onclick: () => { A.filter = k; draw(); } }, t + ' (' + counts[k] + ')'))));
  const items = list.map((q) => { const [label, cls] = OUTCOME[q.outcome];
    return h('article', { class: 'as-q', 'data-o': cls, id: 'as-q' + q.n },
      h('p', { class: 'as-meta' }, h('b', {}, 'Q' + q.n), ' · ' + q.subjectName + ' · ' + (q.selection === 'multiple' ? 'more than one answer may be correct' : 'one answer'),
        h('span', { class: 'as-badge', 'data-o': cls }, label + ' ' + signed(q.earned))),
      q.delivery === 'scan' ? h('div', { class: 'as-scan' }, (A.scans || {})[q.n] ? null : h('p', { class: 'as-wait set-meta' }, A.scanFail ? 'The picture could not load. Open the answer sheet again to retry.' : 'Loading the printed question…'),
        h('img', { id: 'as-img-' + q.n, alt: 'Question ' + q.n + ' as printed', src: (A.scans || {})[q.n] || '', hidden: !(A.scans || {})[q.n] })) : h('p', { class: 'ex-stem' }, rich(q.en)),
      q.delivery !== 'scan' && bi && q.bn ? h('p', { class: 'ex-stem bn', lang: 'bn' }, rich(q.bn)) : null,
      q.delivery !== 'scan' && picQ(q) ? h('div', { class: 'as-scan' }, (A.scans || {})[q.n] ? null : h('p', { class: 'as-wait set-meta' }, A.scanFail ? 'The diagram could not load. Open the answer sheet again to retry.' : 'Loading the diagram…'),
        h('img', { id: 'as-img-' + q.n, alt: 'The diagram of question ' + q.n + ' as printed', src: (A.scans || {})[q.n] || '', hidden: !(A.scans || {})[q.n] })) : null,
      q.figure && q.figure.type !== 'scan' ? h('div', { class: 'ex-fig' }, figure(q.figure, false)) : null,
      h('ul', { class: 'as-opts' }, q.options.map((o) => { const right = q.correct.includes(o.id); const mine = q.yours.includes(o.id); const open = q.authority === 'withdrawn' || q.authority === 'unresolved';
        return h('li', { 'data-right': String(right), 'data-mine': String(mine && !open) }, h('span', { class: 'as-tag' }, right ? '✓' : mine && !open ? '✗' : ''),
          h('span', {}, h('b', {}, o.id + '. '), rich(o.en), bi && o.bn && o.bn !== o.en ? h('span', { class: 'bn', lang: 'bn' }, rich(o.bn)) : null),
          h('span', { class: 'as-note' }, [right ? (q.authority === 'editorial' ? 'Provisional answer' : q.authority === 'aziz' ? 'AZIZ answer' : 'Correct answer') : '', mine ? 'Your answer' : ''].filter(Boolean).join(' · '))); })),
      h('p', { class: 'as-line' }, 'Your answer: ', h('b', {}, q.yours.length ? q.yours.join(', ') : 'not answered'), q.authority ? ' · ' + keyLine(q) : ' · Correct answer: ', q.authority ? null : h('b', {}, q.correct.join(', ') || '—')),
      q.outcome === 'held' && q.provisional ? h('p', { class: 'ks', 'data-k': 'prov' }, 'By the provisional answer you would be: ' + (OUTCOME[q.provisional.outcome] || [''])[0].toLowerCase() + ' (' + signed(q.provisional.earned) + '). Not an official mark.') : null,
      q.explanationEn || q.explanationBn ? h('div', { class: 'as-exp' }, h('b', {}, q.authority ? 'AZIZ teaching note' : 'Explanation'), q.explanationEn ? h('p', {}, q.explanationEn) : null, q.explanationBn ? h('p', { class: 'bn', lang: 'bn' }, q.explanationBn) : null,
        q.source && q.authority && q.authority !== 'editorial' && q.authority !== 'aziz' ? h('p', { class: 'set-meta' }, 'WBJEEB decision: ', h('a', { href: q.source, target: '_blank', rel: 'noopener' }, 'final answer key notice')) : null) : null); });
  return h('div', { class: 'as' }, head, items.length ? items : h('p', { class: 'empty' }, 'No question in this group.'));
}
addEventListener('keydown', (e) => { const E = S.ex; if (!E || !E.qs || E.summary || !e.altKey || parseRoute(location.hash).view !== 'attempt') return; const k = e.key.toLowerCase(); const q = E.qs[E.cur];
  if (k === 'n') { e.preventDefault(); go(E.cur + 1); } else if (k === 'p') { e.preventDefault(); go(E.cur - 1); } else if (k === 'm' && !E.locked) { e.preventDefault(); setAnswer(q, undefined, !(E.resp[q.id] || {}).m); draw(); } else if (k === 'c' && !E.locked) { e.preventDefault(); setAnswer(q, []); draw(); } });
addEventListener('beforeunload', (e) => { if (S.ex && S.ex.pending && unsynced(S.ex) && S.ex.storeFail) { e.preventDefault(); e.returnValue = ''; } }); // answers kept on the device need no warning

function vResults() {
  const rs = S.d.results;
  return h('section', { class: 'card' }, h('h2', {}, 'My Results'), rs.length ? h('ul', { class: 'list' }, rs.map((a) => h('li', {}, h('span', { class: 't' }, h('b', {}, (a.title || MODE_NAME[a.mode] || 'Test') + (a.retry ? ' · Reattempt ' + Math.max(1, (a.attemptNo || 2) - 1) : '')),
    h('small', {}, a.pendingUntilMs ? 'Result released ' + when(a.pendingUntilMs) : 'Score ' + score(a.score) + (a.maxScore ? '/' + a.maxScore : '') + ' · ' + a.fullyCorrect + ' of ' + a.attempted + ' fully correct')),
    h('span', { class: 'rt' }, h('small', {}, when(a.atMs)), a.pendingUntilMs ? null : h('a', { class: 'btn', href: '#/answers?id=' + encodeURIComponent(a.id) }, 'Answer sheet')))))
    : h('p', { class: 'empty' }, 'No results yet. Each submitted test, with its receipt, will be listed here.'));
}

function vPerformance() {
  const d = S.d;
  return h('section', { class: 'card' }, h('h2', {}, 'Performance analysis'), h('p', { class: 'note' }, 'Compared only within the same exam version and score scale (' + (d.blueprint ? d.blueprint.maxScore : 115) + ' marks).'),
    h('table', { class: 'data' }, h('caption', { class: 'sr' }, 'Accuracy by subject'), h('tr', {}, h('th', {}, 'Subject'), h('th', {}, 'Accuracy'), h('th', {}, 'Answers')),
      d.subjects.map((s) => h('tr', {}, h('th', {}, s.name), h('td', {}, pct(s.value)), h('td', {}, String(s.attempted))))),
    h('p', { style: 'margin-top:1rem' }, 'Overall accuracy: ', h('b', {}, pct(d.accuracy)), ' · Best full mock: ', h('b', {}, d.bestScore === null ? dash : score(d.bestScore) + '/' + d.maxScore)), pyqPerformance());
}
// Previous year papers compared only within the same year, shift and version (each has its own scale and key status).
function pyqPerformance() { const o = modeOpts(); if (!o || o.error) return null; const list = (o.previous || []).filter((x) => x.attempts);
  if (!list.length) return h('p', { class: 'set-meta', style: 'margin-top:1rem' }, 'Previous year papers: attempt one to see it here.');
  return h('div', { style: 'margin-top:1.2rem' }, h('h3', {}, 'Previous year papers'), h('p', { class: 'note' }, 'Each paper is compared only with itself: the same year, shift and version. Practice runs are not included.'),
    h('table', { class: 'data' }, h('tr', {}, h('th', {}, 'Paper'), h('th', {}, 'First attempt'), h('th', {}, 'Best'), h('th', {}, 'Attempts')),
      list.map((x) => { const f = (a) => (x.keyStatus === 'provisional' ? 'provisional' : score(a.score) + '/' + (a.held ? x.maxScore - a.held : x.maxScore));
        return h('tr', {}, h('th', {}, x.year + (x.shift ? ' · Shift ' + x.shift : '') + ' (v' + x.version + ')'), h('td', {}, f(x.first)), h('td', {}, f(x.best)), h('td', {}, String(x.attempts))); })));
}

function vLeaderboard() {
  return h('section', { class: 'card' }, h('h2', {}, 'Rank & Leaderboard'), h('p', {}, 'Your rank: ', h('b', {}, S.d.rank ? '#' + S.d.rank.position : dash)), h('p', { class: 'empty' }, S.d.rankNote));
}

function filterChips() {
  return h('div', { class: 'tabs', role: 'group', 'aria-label': 'Filter' }, [['all', 'All'], ['wrong', 'Wrong'], ['partial', 'Partly right']].map(([k, t]) =>
    h('a', { href: 'javascript:void 0', role: 'button', 'aria-pressed': String(S.wrongFilter === k), ...(S.wrongFilter === k ? { 'aria-current': 'page' } : {}), onclick: (e) => { e.preventDefault(); S.wrongFilter = k; draw(); } }, t)));
}
function vBookmarks() {
  if (!S.bms) { if (!S.bmsBusy) { S.bmsBusy = true; hub('bookmarks', {}).then((x) => { S.bms = x.items; }).catch(() => { S.bms = 'error'; }).finally(() => { S.bmsBusy = false; draw(); }); }
    return h('section', { class: 'card' }, h('h2', {}, 'Bookmarked Questions'), h('div', { class: 'skel', role: 'status', 'aria-label': 'Loading bookmarks' })); }
  if (S.bms === 'error') return h('section', { class: 'card' }, h('h2', {}, 'Bookmarked Questions'), h('p', { class: 'empty' }, 'Could not load your bookmarks. Refresh to try again.'));
  return h('section', { class: 'card' }, h('h2', {}, 'Bookmarked Questions'), S.bms.length ? h('ul', { class: 'list' }, S.bms.map((b) => h('li', {}, h('span', { class: 't' }, h('b', {}, b.paperTitle + ' · Question ' + b.number), h('small', {}, 'Bookmarked ' + when(b.atMs))),
    h('span', { class: 'rt' }, b.attemptId ? h('a', { class: 'btn', href: '#/answers?id=' + encodeURIComponent(b.attemptId) }, 'Answer sheet') : null,
      h('button', { class: 'btn', type: 'button', onclick: async () => { await hub('bookmark', { attemptId: b.attemptId, n: b.number, on: false }).catch(() => {}); S.bms = null; draw(); } }, 'Remove')))))
    : h('p', { class: 'empty' }, 'No bookmarks yet. During a test, press ☆ Bookmark on a question to find it here.'));
}
function vRevision(r) {
  if (r.tab === 'wrong') { if (!S.nb) { if (!S.nbBusy) { S.nbBusy = true; hub('notebook', {}).then((x) => { S.nb = x.items; }).catch(() => { S.nb = []; }).finally(() => { S.nbBusy = false; draw(); }); }
      return h('section', { class: 'card' }, h('h2', {}, 'Wrong Answer Notebook'), h('div', { class: 'skel', role: 'status', 'aria-label': 'Loading' })); }
    const list = S.nb.filter((x) => S.wrongFilter === 'all' || x.reason === S.wrongFilter);
    return h('section', { class: 'card' }, h('h2', {}, 'Wrong Answer Notebook'), filterChips(), list.length ? h('ul', { class: 'list' }, list.map((x) => h('li', {}, h('span', { class: 't' }, h('b', {}, x.paperTitle + ' · Question ' + x.number),
      h('small', {}, (x.reason === 'partial' ? 'Partly right' : 'Wrong') + ' · ' + when(x.atMs) + (x.mastered ? ' · mastered' : ''))), x.attemptId ? h('a', { class: 'btn', href: '#/answers?id=' + encodeURIComponent(x.attemptId) }, 'Answer sheet') : null)))
      : h('p', { class: 'empty' }, 'Nothing here yet. Questions you get wrong or partly right collect here. Withdrawn and not-scored questions never do.')); }
  if (S.d.active && !S.d.active.expired && !S.ins) return runningPanel(S.d.active);
  return [setupPanel('weakness', 'Weakness test', 'Targets the topics where your own answers show the most mistakes.'), setupPanel('revision', 'Revision test', 'Retry your wrong, partly right and bookmarked questions.')];
}

function vProfile(r) {
  const p = S.d.profile;
  if (r.tab === 'payments') return h('section', { class: 'card' }, h('h2', {}, 'Subscription & Payments'), h('p', {}, 'Plan: ', h('b', {}, p.plan)), h('p', { class: 'note' }, 'Basic access is free. No paid plan is on sale yet, so nothing can be bought here. Prices will be shown before anything is sold.'));
  if (r.tab === 'notifications') {
    if (!S.notes) { if (!S.notesBusy) { S.notesBusy = true; hub('notifications').then((x) => { S.notes = Array.isArray(x && x.items) ? x.items : []; }).catch(() => { S.notes = []; }).finally(() => { S.notesBusy = false; draw(); }); }
      return h('div', { class: 'skel', role: 'status', 'aria-label': 'Loading notifications' }); }
    const unread = S.notes.filter((n) => !n.read).map((n) => n.id);
    return h('section', { class: 'card' }, h('div', { class: 'panel-head' }, h('h2', {}, 'Notifications'),
      unread.length ? h('button', { class: 'btn', type: 'button', onclick: async () => { await hub('notificationsRead', { ids: unread }).catch(() => {}); S.notes = null; load(); } }, 'Mark all as read') : null),
      S.notes.length ? h('ul', { class: 'list' }, S.notes.map((n) => h('li', {}, h('span', { class: 't' }, h('b', {}, (n.read ? '' : '● ') + n.title), h('small', {}, n.body)), h('small', {}, when(n.atMs))))) : h('p', { class: 'empty' }, 'No notifications yet.'));
  }
  const e = S.edit || (S.edit = { displayName: p.displayName, targetExam: p.activeExam, examYear: String(p.examYear), language: p.language, district: p.district, mobile: String(p.mobile || '').replace(/^\+91/, ''), alertFirstPaper: p.alertFirstPaper });
  const errs = S.saveErrs || {}; const y = new Date(Date.now() + 19800000).getUTCFullYear();
  const fld = (k, label, input, req = true) => { input.id = 'pf-' + k; input.name = k; return h('label', { for: input.id }, label, req ? ' *' : ' (optional)', input, h('p', { class: 'err' }, errs[k] || '')); };
  const txt = (k, extra = {}) => h('input', { type: 'text', value: e[k] || '', oninput: (ev) => { e[k] = ev.target.value; }, ...extra });
  return h('section', { class: 'card form', style: 'max-width:760px' }, h('h2', {}, 'Profile & Settings'),
    h('div', { class: 'grid split2' }, h('label', {}, 'Aspirant ID', h('input', { class: 'ro', value: p.aspirantId, readonly: true })), h('label', {}, 'Email', h('input', { class: 'ro', value: (S.user && S.user.email) || '', readonly: true })),
      h('label', {}, 'Role', h('input', { class: 'ro', value: p.role, readonly: true })), h('label', {}, 'Account type and plan', h('input', { class: 'ro', value: (p.origin === 'tuition' ? 'Added to your tuition login' : 'Exam Hub only') + ' · ' + p.plan, readonly: true }))),
    h('form', { novalidate: true, onsubmit: async (ev) => { ev.preventDefault(); S.saving = true; S.saveErr = ''; S.saveErrs = {}; draw();
      try { const out = await hub('profileSave', { ...e, language: 'en', examYear: Number(e.examYear), mobile: e.mobile ? '+91' + String(e.mobile).replace(/\s/g, '') : '' }); S.d.profile = out.profile; S.edit = null; S.saveErr = 'Saved.'; }
      catch (err) { S.saveErrs = (err.details && err.details.errors) || {}; S.saveErr = err.message || 'Could not save. Try again.'; }
      S.saving = false; draw(); } },
    fld('displayName', 'Your name', txt('displayName', { maxlength: 60, autocomplete: 'name' })),
    fld('targetExam', 'Target exam', h('select', { onchange: (ev) => { e.targetExam = ev.target.value; } }, S.d.exams.map((x) => h('option', { value: x.id, selected: e.targetExam === x.id }, x.name)))),
    fld('examYear', 'Exam year', h('select', { onchange: (ev) => { e.examYear = ev.target.value; } }, [y, y + 1, y + 2].map((v) => h('option', { value: String(v), selected: e.examYear === String(v) }, String(v))))),
    fld('district', 'District', txt('district', { maxlength: 40 }), false),
    fld('mobile', 'Mobile number', txt('mobile', { inputmode: 'numeric', maxlength: 10, placeholder: '10 digits' }), false),
    h('label', { class: 'tick' }, h('input', { type: 'checkbox', checked: !!e.alertFirstPaper, onchange: (ev) => { e.alertFirstPaper = ev.target.checked; } }), 'Email me when the first practice paper is published'),
    S.saveErr ? h('p', { class: S.saveErr === 'Saved.' ? 'note' : 'alert', role: 'status' }, S.saveErr) : null,
    h('div', { style: 'display:flex;gap:.7rem;flex-wrap:wrap;margin-top:1rem' }, h('button', { class: 'btn primary', type: 'submit', disabled: S.saving }, S.saving ? 'Saving…' : S.saveErr && S.saveErr !== 'Saved.' ? 'Retry' : 'Save changes'),
      h('button', { class: 'btn', type: 'button', onclick: () => { S.edit = null; S.saveErr = ''; S.saveErrs = {}; draw(); } }, 'Cancel'))));
}

function vHelp() {
  return h('section', { class: 'card' }, h('h2', {}, 'Help & Support'),
    h('ul', {}, h('li', {}, 'Email: ', h('a', { href: 'mailto:support@azizschoolmanagementsystem.com?subject=Exam%20Hub%20help' }, 'support@azizschoolmanagementsystem.com')),
      h('li', {}, h('a', { href: '/contact?topic=exam-hub' }, 'Send a message from the contact page')), h('li', {}, 'Phone: ', h('a', { href: 'tel:+919242298694' }, '+91 9242298694'), ' (Monday to Saturday, 10 AM to 6 PM)')),
    h('p', { class: 'note' }, 'Your Aspirant ID is ' + S.d.profile.aspirantId + '. Share this ID with support, never your password.'));
}

// ---- signed out / no profile ----
function drawSignIn() {
  const f = { email: '', pw: '' };
  root.append(h('main', { class: 'center', id: 'page' }, h('div', { class: 'card form' },
    h('h1', { style: 'margin-top:0;font-size:1.6rem' }, 'Sign in to Exam Hub'),
    h('form', { onsubmit: async (e) => { e.preventDefault(); const err = root.querySelector('#si-err'); err.textContent = '';
      // This page signs in Exam Hub logins only. A school, tuition or coaching login is signed straight out again and gets the same
      // answer as a wrong password, so the page never opens another dashboard and never says which other accounts an email has.
      const btn = root.querySelector('#si-go'); btn.disabled = true; checking = true; S.siErr = '';
      try {
        const cred = await signInWithEmailAndPassword(auth, f.email.trim(), f.pw);
        let me = null; try { me = await hub('me'); } catch { me = null; }
        if (!me || !me.profile) { S.siErr = 'Incorrect email or password.'; await signOut(auth).catch(() => {}); checking = false; err.textContent = S.siErr; btn.disabled = false; return; }
        checking = false; S = fresh(); S.user = cred.user; load();
      } catch (x) { checking = false; btn.disabled = false; err.textContent = /invalid|wrong|not-found/.test(String(x.code)) ? 'Incorrect email or password.' : /too-many/.test(String(x.code)) ? 'Too many tries. Wait a few minutes.' : 'Could not sign in. Check the internet and try again.'; } } },
      h('label', { for: 'si-email' }, 'Email', h('input', { id: 'si-email', type: 'email', autocomplete: 'email', required: true, oninput: (e) => { f.email = e.target.value; } })),
      h('label', { for: 'si-pw' }, 'Password', h('input', { id: 'si-pw', type: 'password', autocomplete: 'current-password', required: true, oninput: (e) => { f.pw = e.target.value; } })),
      h('p', { class: 'err', id: 'si-err', role: 'alert' }, S.siErr || ''),
      h('button', { class: 'btn primary', type: 'submit', id: 'si-go', style: 'width:100%' }, 'Sign in')),
    h('p', {}, h('button', { class: 'btn', type: 'button', style: 'width:100%', onclick: async () => { const m = root.querySelector('#si-err'); if (!f.email.trim()) { m.textContent = 'Type your email first.'; return; } try { await sendPasswordResetEmail(auth, f.email.trim()); } catch { /* same answer either way */ } m.textContent = 'If this email has an AZIZ login, a reset link is on its way.'; } }, 'Forgot password?')),
    h('p', {}, 'New here? ', h('a', { href: '/register' }, 'Create a free Exam Hub profile'), '. School, tuition or coaching login? ', h('a', { href: '/login' }, 'Sign in here'), '.'))));
}
function drawNoProfile() {
  root.append(h('main', { class: 'center', id: 'page' }, h('div', { class: 'card' }, h('h1', { style: 'margin-top:0;font-size:1.5rem' }, 'No Exam Hub profile on this login'),
    h('p', {}, 'This login has no Exam Hub profile. School, tuition and coaching logins open their own dashboard.'),
    h('div', { style: 'display:flex;gap:.6rem;flex-wrap:wrap' }, h('a', { class: 'btn primary', href: '/app' }, 'Open my dashboard'), h('a', { class: 'btn', href: '/register' }, 'Exam Hub registration'), h('button', { class: 'btn', type: 'button', onclick: doSignOut }, 'Sign out')))));
}

async function doSignOut() {
  const uid = S.user && S.user.uid; const left = uid ? await IDB.all('ops', uid + '|').then((x) => x.filter((o) => o.v !== undefined && !o.acked).length).catch(() => 0) : 0;
  if (left && !confirm(left + ' answer' + (left > 1 ? 's' : '') + ' on this device have not reached AZIZ yet. If you sign out now they will be lost.\n\nSign out anyway?')) return;
  if (uid) { for (const st of ['ops', 'papers', 'scans']) await IDB.clear(st, uid + '|').catch(() => {}); } // W065: this device keeps no private test data after sign-out
  S = fresh(); draw(); forgetWorkspace(); await signOut(auth).catch(() => {}); }

// Switching or signing out clears everything that belonged to the previous login (no name, score or answer survives).
onAuthStateChanged(auth, (user) => {
  ready = true;
  if (checking) return; // the sign-in form decides first
  if (!user) { const keep = S.siErr; S = fresh(); S.siErr = keep; draw(); return; }
  if (!S.user || S.user.uid !== user.uid) { S = fresh(); S.user = user; load(); }
});
addEventListener('hashchange', () => { S.menuOpen = false; S.wsOpen = false; S.drawer = false; if (parseRoute(location.hash).tab !== 'notifications') S.notes = null; if (S.user && !S.error) { draw(); document.getElementById('page')?.focus({ preventScroll: true }); } });
document.addEventListener('click', (e) => { if ((S.menuOpen || S.wsOpen) && !e.target.closest('.who')) { S.menuOpen = false; S.wsOpen = false; draw(); } });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.drawer) setDrawer(false); });
draw();
