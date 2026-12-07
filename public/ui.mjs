// App shell: turns each dashboard into a launcher of module tiles. Only the chosen module is shown, so
// every role gets a clean home screen instead of one very long page. The modules keep working as before.
import { oxfordOn } from './oxford-royal.mjs?v=or-1';
const $ = (s, r = document) => r.querySelector(s);
const ICONS = [[/activity log|audit log/, '📜'], [/member/, '👥'], [/attention/, '⚠️'], [/activit|club/, '🎭'], [/hostel/, '🛏️'], [/canteen|meal/, '🍽️'], [/pickup/, '🚸'], [/reminder|notification/, '🔔'], [/question|online test/, '🧠'], [/risk|benchmark/, '📊'], [/reservation/, '📚'], [/approval rule/, '⚙️'], [/qr/, '🔳'], [/shift|hours/, '⏰'], [/check-in|check in/, '📍'], [/fee|payment|defaulter|concession|sales|scholarship|ledger/, '💳'], [/attend/, '🗓️'], [/exam|mark|assess|result/, '📝'], [/report|card|certificate/, '📄'],
  [/student|roster|profile|alumni|family/, '🎓'], [/library|book/, '📚'], [/timetable|cover|workload/, '⏱️'], [/homework|lesson|syllabus|diary|submit/, '📒'],
  [/calendar|event|ptm|meeting/, '📅'], [/notice|inbox|message|enquir|complaint|consent/, '📣'], [/payroll|expense|finance|vendor/, '💰'], [/website|public/, '🌐'],
  [/staff|teacher|training|leave|class|assign|appraisal|my pay/, '🧑‍🏫'], [/route|rider|transport|activit/, '🚌'], [/health|behaviour|visitor|lost|achieve/, '🛡️'],
  [/inventory|asset|stock/, '📦'], [/backup|audit|log|import|export/, '💾'], [/plan|billing|support|ticket/, '💎'], [/platform|school/, '🏛️'],
  [/grading|setup|academic|promotion|summary|insight|attention|checklist/, '⚙️'], [/member|people/, '👥']];
const iconFor = (text) => (ICONS.find(([re]) => re.test(text.toLowerCase())) ?? [0, '✦'])[1];

// Categories for the module home screen. Each list is in the order the modules should appear; a module that is not listed
// goes to the last group, so a new module is never lost. Keys are section ids, or a lowercase title for loose headings.
const OWNER_CATS = [
  ['Daily work', ['attention', 'approvals', 'summary', 'checklist', 'attendance-review', 'student-leave', 'notices', 'inbox', 'calendar', 'timetable', 'substitutions', 'visitors', 'pickupgate', 'attendance-report']],
  ['Students and admissions', ['qrcards', 'student-roster', 'roster', 'profile360', 'family-access', 'enquiries', 'bulk-import', 'promotion', 'cards', 'certificates', 'health', 'behaviour', 'achievements', 'alumni', 'hostelrooms', 'hostelstays', 'canteenmenu', 'canteenplans', 'pickuppeople']],
  ['Classes and exams', ['ebooks', 'academic-setup', 'class-teachers', 'exam-setup', 'marks-review', 'report-card', 'grading', 'homework-owner', 'lessons-owner', 'syllabus', 'onlinetests', 'questionbank', 'riskboard', 'library', 'bookreservations', 'diary']],
  ['Fees and accounts', ['fees', 'defaulters', 'feereminders', 'concessions', 'scholarships', 'scholarshipapps', 'expenses', 'ledger', 'finance', 'sales', 'workflowrules', 'reports']],
  ['Staff', ['people', 'staffdir', 'staffdocs', 'staff-profiles', 'teacher assignment', 'staff directory', 'staff-attendance', 'checkins', 'qr-screen', 'disputes', 'hours', 'leave-review', 'payroll', 'bulk-cards', 'payslip', 'appraisals', 'trainings', 'workload']],
  ['Transport and campus', ['routes', 'riders', 'vehicles', 'activities', 'members', 'inventory', 'assets', 'tickets', 'vendors', 'lostfound', 'storage']],
  ['Parents and website', ['website', 'siteextras', 'ptm', 'eventregs', 'consents', 'complaints', 'minutes']],
  ['Settings and data', ['school profile', 'prefs', 'principal-access', 'backup', 'audit-log', 'plan-section', 'invite-accept']],
];
const TEACHER_CATS = [
  ['Teaching', ['attendance-mark', 'exam-marks', 'teacher-homework', 'teacher-assessments', 'teacher-submissions', 'teacher-lessons', 'teacher-materials', 'teacher-studentleave']],
  ['My work', ['checkin', 'dispute', 'my-attendance', 'leave-request', 'teacher-requests', 'my-pay']],
  ['School', ['teacher-timetable', 'teacher-cover', 'teacher-calendar', 'teacher-notices']],
];
const PORTAL_CATS = [
  ['Study', ['portal-results', 'portal-attendance', 'portal-homework', 'portal-submit', 'portal-assessments', 'portal-tests', 'portal-materials', 'portal-ebooks', 'portal-timetable']],
  ['Fees and safety', ['portal-fees', 'portal-reminders', 'portal-push', 'portal-pickup', 'portal-idcard', 'portal-life']],
  ['School and messages', ['portal-notices', 'portal-calendar', 'portal-ptm', 'portal-events', 'portal-consents', 'portal-messages', 'portal-leave', 'portal-profile']],
];
const REST_NAME = 'More';
const COLLAPSE_KEY = 'aziz-collapsed-groups';
const readCollapsed = () => { try { return JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '{}'); } catch { return {}; } };
const saveCollapsed = (value) => { try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify(value)); } catch { /* storage may be blocked */ } };

const owner = $('#owner-dashboard');
const teacher = $('#teacher-dashboard');
const portal = $('#portal-dashboard');
const platformSection = $('#platform-section');
if (owner && $('#plan-section')) owner.append($('#plan-section'));
if (owner && $('#people')) owner.append($('#people'));
let platform = null;
if (platformSection) {
  platform = document.createElement('section');
  platform.id = 'platform-dashboard';
  platformSection.before(platform);
  platform.append(platformSection);
}
const dashes = [owner, teacher, portal, platform].filter(Boolean);

// The open module is kept in the web address (#m=<id>), so a refresh or the Back button returns to the same screen.
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const keyOf = (section) => section.id || 'h-' + slug((section.querySelector('h1,h2,h3')?.textContent ?? '').trim());
const hashKey = () => { const m = /(?:^|[#&])m=([^&]+)/.exec(location.hash); return m ? decodeURIComponent(m[1]) : ''; };
let wanted = hashKey();

function prepare(dash, label) {
  dash.classList.add('dash');
  // Loose headings with their forms become modules of their own.
  if (dash !== portal) {
    const kids = [...dash.children];
    let group = null;
    for (const node of kids) {
      if (node.tagName === 'H3') {
        group = document.createElement('section');
        group.className = 'wrapped';
        node.before(group);
        group.append(node);
      } else if (node.tagName === 'SECTION' && node !== group) {
        group = null;
      } else if (group) {
        group.append(node);
      }
    }
  }
  for (const node of dash.children) {
    if (node.tagName === 'SECTION') node.classList.add('mod');
    else node.classList.add('hd', ...(dash === portal ? ['keep'] : []));
  }
  const launcher = document.createElement('div');
  launcher.className = 'launcher';
  launcher.innerHTML = '<div class="launch-head"><h3></h3><input type="search" placeholder="Search modules" aria-label="Search modules" autocomplete="off"></div><div class="cats"></div>';
  launcher.querySelector('h3').textContent = label;
  const bar = document.createElement('div');
  bar.className = 'launcher-bar';
  bar.innerHTML = '<button type="button">← All modules</button><strong></strong>';
  const first = dash.querySelector(':scope > .mod');
  (first ?? dash).before(bar, launcher);
  const search = launcher.querySelector('input');
  const tiles = launcher.querySelector('.cats');
  const catList = dash === owner ? OWNER_CATS : dash === teacher ? TEACHER_CATS : dash === portal ? PORTAL_CATS : null;
  const groupOf = (section) => {
    if (!catList) return '';
    const keys = [section.id, titleOf(section).toLowerCase()];
    const found = catList.find(([, ids]) => keys.some((k) => ids.includes(k)));
    return found ? found[0] : REST_NAME;
  };
  const orderIn = (section) => {
    const keys = [section.id, titleOf(section).toLowerCase()];
    for (const [, ids] of catList) { const at = ids.findIndex((id) => keys.includes(id)); if (at >= 0) return at; }
    return 999;
  };
  const titleOf = (section) => (section.querySelector('h1,h2,h3')?.textContent ?? '').trim();
  const close = (fromHash) => { if (!fromHash && hashKey()) history.pushState(null, '', location.pathname + location.search); dash.removeAttribute('data-open'); for (const m of dash.querySelectorAll(':scope > .mod-open')) m.classList.remove('mod-open'); scrollTo({ top: 0 }); };
  bar.querySelector('button').addEventListener('click', () => close());
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && dash.dataset.open && !dash.hidden && !e.target.closest('input,select,textarea')) close(); });
  addEventListener('popstate', () => {
    const key = hashKey();
    if (!key) { if (dash.dataset.open) close(true); return; }
    const target = [...dash.querySelectorAll(':scope > .mod')].find((m) => !m.hidden && keyOf(m) === key);
    if (target) open(target, true);
  });
  const open = (section, fromHash) => {
    wanted = '';
    if (!fromHash && hashKey() !== keyOf(section)) history.pushState(null, '', '#m=' + encodeURIComponent(keyOf(section)));
    for (const m of dash.querySelectorAll(':scope > .mod-open')) m.classList.remove('mod-open');
    section.classList.add('mod-open');
    dash.dataset.open = '1';
    bar.querySelector('strong').textContent = titleOf(section);
    section.dispatchEvent(new CustomEvent('mod-open', { bubbles: true }));
    scrollTo({ top: 0 });
  };
  let queued = false;
  let lastSig = '';
  const rebuild = () => {
    queued = false;
    const modules = [...dash.querySelectorAll(':scope > .mod')].filter((m) => !m.hidden && !m.hasAttribute('data-off') && titleOf(m));
    const openNow = dash.querySelector(':scope > .mod-open');
    if (openNow && openNow.hidden) close();
    const words = search.value.trim().toLowerCase();
    if (wanted && !dash.dataset.open) {
      const target = modules.find((m) => keyOf(m) === wanted);
      if (target) { wanted = ''; open(target, true); return; }
    }
    const savedTab = readCollapsed()[dash.id] || 'All';
    const sig = modules.map((m) => keyOf(m) + titleOf(m)).join('|') + '#' + words + '#' + savedTab + '#' + (tiles.children.length ? 1 : 0);
    if (sig === lastSig) { refreshShell(); return; }
    lastSig = sig;
    tiles.replaceChildren();
    const made = new Map();
    const makeTile = (section) => {
      const title = titleOf(section);
      const tile = document.createElement('button');
      tile.type = 'button';
      tile.className = 'tile';
      const icon = document.createElement('span'); icon.className = 'ti'; icon.textContent = iconFor(section.id + ' ' + title);
      const name = document.createElement('span'); name.className = 'tt'; name.textContent = title;
      tile.append(icon, name);
      tile.addEventListener('click', () => open(section));
      return tile;
    };
    const az = (a, b) => titleOf(a).localeCompare(titleOf(b), undefined, { sensitivity: 'base' });
    const shown = modules.filter((section) => !words || titleOf(section).toLowerCase().includes(words)).sort(az);
    if (!catList || modules.length <= 8) {
      const grid = document.createElement('div'); grid.className = 'tiles';
      for (const section of shown) grid.append(makeTile(section));
      if (grid.children.length) tiles.append(grid);
    } else {
      const saved = readCollapsed();
      const names = [...catList.map(([name]) => name), REST_NAME];
      for (const section of shown) {
        const name = groupOf(section);
        if (!made.has(name)) made.set(name, []);
        made.get(name).push(section);
      }
      for (const list of made.values()) list.sort(az);
      const tabNames = names.filter((name) => made.get(name)?.length);
      // The first tab is All. While searching, All is used so every match is visible.
      const wanted = words ? 'All' : (saved[dash.id] || 'All');
      const active = wanted === 'All' || tabNames.includes(wanted) ? wanted : 'All';
      const strip = document.createElement('div'); strip.className = 'cat-tabs'; strip.setAttribute('role', 'tablist');
      for (const name of ['All', ...tabNames]) {
        const tab = document.createElement('button'); tab.type = 'button'; tab.className = 'cat-tab' + (name === active ? ' on' : '');
        tab.setAttribute('role', 'tab'); tab.setAttribute('aria-selected', String(name === active));
        const label = document.createElement('span'); label.textContent = name;
        const count = document.createElement('span'); count.className = 'cat-count'; count.textContent = String(name === 'All' ? shown.length : made.get(name).length);
        tab.append(label, count);
        tab.addEventListener('click', () => { if (words) search.value = ''; const next = readCollapsed(); next[dash.id] = name; saveCollapsed(next); rebuild(); });
        strip.append(tab);
      }
      tiles.append(strip);
      const grid = document.createElement('div'); grid.className = 'tiles';
      const list = active === 'All' ? shown : made.get(active);
      for (const section of list) grid.append(makeTile(section));
      if (grid.children.length) tiles.append(grid);
    }
    if (!tiles.children.length) { const none = document.createElement('p'); none.textContent = words ? 'No module matches.' : 'Loading your modules.'; none.style.color = 'var(--mut)'; tiles.append(none); }
    refreshShell();
  };
  const schedule = () => { if (!queued) { queued = true; setTimeout(rebuild, 60); } };
  let typing;
  const SEARCH_KEY = 'aziz-search-' + dash.id;
  try { search.value = sessionStorage.getItem(SEARCH_KEY) || ''; } catch { /* storage may be blocked */ }
  search.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { try { sessionStorage.setItem(SEARCH_KEY, search.value); } catch { /* ignore */ } rebuild(); }, 120); });
  new MutationObserver(schedule).observe(dash, { attributes: true, attributeFilter: ['hidden', 'data-off'], subtree: true });
  schedule();
  dash.addEventListener('ui-open', (e) => { const target = dash.querySelector(':scope > #' + e.detail); if (target) open(target); });
}

const LABELS = new Map([[owner, 'Your school'], [teacher, 'Your classroom'], [portal, 'Your family portal'], [platform, 'Super Admin Panel']]);
for (const dash of dashes) prepare(dash, LABELS.get(dash));

// A shortcut for a platform administrator: the Platform panel sits below the school's own modules.
if (platform && owner) {
  const jump = document.createElement('button');
  jump.type = 'button';
  jump.textContent = 'Platform administration ↓';
  jump.hidden = true;
  (owner.querySelector('.launch-head') ?? owner).append(jump);
  const sync = () => { jump.hidden = platform.hidden; };
  new MutationObserver(sync).observe(platform, { attributes: true, attributeFilter: ['hidden'] });
  sync();
  jump.addEventListener('click', () => platform.scrollIntoView({ behavior: 'smooth' }));
}

function refreshShell() {
  const active = dashes.some((d) => !d.hidden);
  const signedIn = active || !$('#sign-out').hidden;
  document.body.classList.toggle('signed-in', signedIn);
  oxfordOn(signedIn, 'school'); // off unless switched on; removed again on sign-out
  if (active) window.__bootDone?.();
}
const shell = new MutationObserver(refreshShell);
for (const el of [...dashes, $('#sign-out'), platformSection].filter(Boolean)) shell.observe(el, { attributes: true, attributeFilter: ['hidden'] });
if (platformSection) new MutationObserver(() => { platform.hidden = platformSection.hidden; }).observe(platformSection, { attributes: true, attributeFilter: ['hidden'] });
if (platform) platform.hidden = platformSection.hidden;
refreshShell();

// Live clock beside the Sign out button: day, date and time with seconds, on every panel.
const clock = $('#clock');
if (clock) {
  const longDate = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const shortDate = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  const timeText = new Intl.DateTimeFormat('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });
  const parts = { long: $('.d-long', clock), short: $('.d-short', clock), time: $('.clock-time', clock) };
  const tick = () => {
    if (document.hidden || !document.body.classList.contains('signed-in')) return;
    const now = new Date();
    parts.long.textContent = longDate.format(now);
    parts.short.textContent = shortDate.format(now);
    parts.time.textContent = timeText.format(now).toUpperCase();
  };
  tick();
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', tick);
}

// Shortcut buttons inside a module (data-find="module name"): go back to the launcher and search for that module.
document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-find]');
  if (!button || !owner) return;
  owner.querySelector('.launcher-bar button')?.click();
  const box = owner.querySelector('.launcher input');
  if (box) { box.value = button.dataset.find; box.dispatchEvent(new Event('input', { bubbles: true })); box.focus(); }
});
